// ═══════════════════════════════════════════════════════════
// Discovery leads: reading them, and the admin's review status (N1)
// ═══════════════════════════════════════════════════════════
//
// Server only. The collector writes leads and sources (collector.ts); the
// status, reason and notes here are the admin's own and no collector run
// changes them. Nothing here touches a recruitment.

import { sql } from "@/lib/db";
import { recogniseOrganisation } from "@/lib/cms/importer/discover";
import { confirmByAdminStatements, linkError, linkage, linksForLeads, type LeadLink } from "@/lib/cms/discovery/links";
import { prepareState } from "@/lib/cms/discovery/prepare-state";
import { preparationsForLeads, type PreparationView } from "@/lib/cms/discovery/preparations-read";
import { eligibility, type Eligibility } from "@/lib/cms/discovery/prepare-rules";
import { mayFetchHost } from "@/lib/cms/discovery/fetch-policy";
import { handoffUrls } from "@/app/admin/cms/discovery/lead-view";
import type { CmsJobState } from "@/lib/cms/discovery/match";

export const LEAD_STATUSES = ["NEW", "PROCESSING", "READY_FOR_REVIEW", "NEEDS_SOURCE", "NEEDS_CORRECTION", "DUPLICATE", "DISMISSED"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/**
 * A stored row date: marked ("last-date:YYYY-MM-DD", C2) is the row's own "Last Date"; anything else is an older
 * reader's nearby date, shown but never used. "last-date-none:[YYYY-MM-DD]" (28 Nov 2026): the latest scan printed no
 * date for the row; the date shown before, if any, is kept only as history ("previously shown"), never used.
 */
export function rowDateOf(stored: string | null): { nearbyDate: string | null; rowLastDate: string | null; rowDateConflict?: string[]; rowDateAmbiguous?: string[]; previousRowDate?: string } {
  const m = stored ? /^last-date:(\d{4}-\d{2}-\d{2})$/.exec(stored) : null;
  if (m) return { nearbyDate: m[1], rowLastDate: m[1] };
  const none = stored ? /^last-date-none:(\d{4}-\d{2}-\d{2})?$/.exec(stored) : null;
  if (none) return { nearbyDate: null, rowLastDate: null, ...(none[1] ? { previousRowDate: none[1] } : {}) };
  const c = stored ? /^last-date-conflict:((?:\d{4}-\d{2}-\d{2},?)+)$/.exec(stored) : null;
  if (c) return { nearbyDate: null, rowLastDate: null, rowDateConflict: c[1].split(",").filter(Boolean) };
  const a = stored ? /^last-date-ambiguous:((?:\d{4}-\d{2}-\d{2},?)*)$/.exec(stored) : null;
  if (a) return { nearbyDate: null, rowLastDate: null, rowDateAmbiguous: a[1].split(",").filter(Boolean) };
  return { nearbyDate: stored, rowLastDate: null };
}
export interface LeadSource { sourceId: string; sourceName: string; tier: number; listingUrl: string; itemUrl: string; pdfUrl: string | null; titleSeen: string; nearbyDate: string | null; /** The "Last Date" this source's own row printed (C2); null for an older, unmarked value, which may be a neighbour's. */ rowLastDate?: string | null; /** C2: this source's rows printed these different last dates; none is taken. */ rowDateConflict?: string[]; /** This link stood for several rows, not all with a date of their own: none is taken, and its first-seen title's date is not used either. */ rowDateAmbiguous?: string[]; /** The latest scan printed no date; the one shown before (history only, never used). */ previousRowDate?: string; /** Seen in its portal's latest check (false: the portal no longer lists it; its dates are not used for decisions). */ current?: boolean; official: boolean; firstSeenAt: string; lastSeenAt: string; seenRuns: number }
export interface Lead {
  id: string; key: string; kind: "NEW" | "UPDATE"; title: string;
  organizationId: string | null; organizationName: string | null; notificationNumber: string | null;
  /** C1: a lead with no organisation ID whose title fits several CMS organisations equally: all of them, none chosen. */
  organizationUnclear?: Array<{ id: string; name: string }> | null;
  status: LeadStatus; statusReason: string | null; notes: string | null;
  match: { kind: string; recruitmentId: string | null; reason: string | null; confidence: number | null;
    /** Each candidate's CMS state as it is NOW (R5), read when the inbox is shown, never the state stored with the match. */
    candidates: Array<{ id: string; title: string; kind: string; reason: string; state?: CmsJobState | "DELETED" }>;
    /** The state of the job the match names when it is not among the candidates (R5). */
    chosenState?: CmsJobState };
  relatedLeads: Array<{ leadId: string; reason: string }>;
  firstSeenAt: string; lastSeenAt: string; seenRuns: number;
  sources: LeadSource[];
  /** D2: what became of the lead (only when linkage is on and its table is as expected). */
  links?: LeadLink[];
  /** D2: whether lead links run here: off, ready, or on but unavailable (the table is not as expected). */
  linkage?: "OFF" | "READY" | "UNAVAILABLE";
  /** D3: whether automatic preparation runs here; the lead's latest preparation; whether it may be prepared now, and why not. */
  prepare?: "OFF" | "READY" | "UNAVAILABLE";
  preparation?: PreparationView | null;
  preparable?: Eligibility;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

export type LeadSort = "last_seen" | "first_seen";

export async function listLeads(filter: { status?: LeadStatus; kind?: "NEW" | "UPDATE"; id?: string; sort?: LeadSort } = {}): Promise<Lead[]> {
  const byFirst = filter.sort === "first_seen";
  const rows = await sql`
    SELECT * FROM discovery_leads
    WHERE (${filter.status ?? null}::text IS NULL OR status = ${filter.status ?? null})
      AND (${filter.kind ?? null}::text IS NULL OR kind = ${filter.kind ?? null})
      AND (${filter.id ?? null}::uuid IS NULL OR id = ${filter.id ?? null}::uuid)
    ORDER BY CASE WHEN ${byFirst} THEN first_seen_at ELSE last_seen_at END DESC, first_seen_at DESC, id`;
  if (!rows.length) return [];
  // A source is current when its portal's latest check listed it: its last sighting is that check's (each check
  // stamps every row it saw with one time; ten minutes of slack). A portal that could not be read leaves all as they were.
  const srcs = await sql`
    SELECT s.*, (s.last_seen_at >= (SELECT max(x.last_seen_at) FROM discovery_lead_sources x WHERE x.source_id = s.source_id) - interval '10 minutes') AS is_current
    FROM discovery_lead_sources s WHERE s.lead_id = ANY(${rows.map((r) => String(r.id))}) ORDER BY s.source_tier, s.first_seen_at`;
  const lk = (await linkage()).state;
  const links = lk === "READY" ? await linksForLeads(rows.map((r) => String(r.id))) : [];
  const pk = (await prepareState()).state;
  const preps = pk === "READY" ? await preparationsForLeads(rows.map((r) => String(r.id))) : [];
  const out = rows.map((r) => ({
    linkage: lk,
    ...(lk === "READY" ? { links: links.filter((l) => l.leadId === String(r.id)) } : {}),
    id: String(r.id), key: String(r.lead_key), kind: r.kind as Lead["kind"], title: String(r.title),
    organizationId: (r.organization_id as string | null) ?? null, organizationName: (r.organization_name as string | null) ?? null,
    notificationNumber: (r.notification_number as string | null) ?? null,
    status: r.status as LeadStatus, statusReason: (r.status_reason as string | null) ?? null, notes: (r.notes as string | null) ?? null,
    match: { kind: String(r.match_kind), recruitmentId: r.match_recruitment_id ? String(r.match_recruitment_id) : null, reason: (r.match_reason as string | null) ?? null,
      confidence: r.match_confidence === null ? null : Number(r.match_confidence), candidates: (r.match_candidates as Lead["match"]["candidates"]) ?? [] },
    relatedLeads: (r.related_leads as Lead["relatedLeads"]) ?? [],
    firstSeenAt: iso(r.first_seen_at), lastSeenAt: iso(r.last_seen_at), seenRuns: Number(r.seen_runs),
    sources: srcs.filter((s) => String(s.lead_id) === String(r.id)).map((s) => ({
      sourceId: String(s.source_id), sourceName: String(s.source_name), tier: Number(s.source_tier), listingUrl: String(s.listing_url),
      itemUrl: String(s.item_url), pdfUrl: (s.pdf_url as string | null) ?? null, titleSeen: String(s.title_seen),
      ...rowDateOf((s.nearby_date as string | null) ?? null), current: s.is_current !== false, official: !!s.official,
      firstSeenAt: iso(s.first_seen_at), lastSeenAt: iso(s.last_seen_at), seenRuns: Number(s.seen_runs) })),
  })) as Lead[];
  // R5: every matched job's state as it is now (published, a draft, approved, archived), so the inbox says it.
  const jobIds = [...new Set(out.flatMap((l) => [...l.match.candidates.map((c) => c.id), ...(l.match.recruitmentId ? [l.match.recruitmentId] : [])]))].filter((id) => UUID.test(id));
  if (jobIds.length) {
    const states = new Map((await sql`SELECT id, draft_state FROM recruitments WHERE id = ANY(${jobIds}::uuid[])`).map((r) => [String(r.id), String(r.draft_state) as CmsJobState]));
    for (const l of out) {
      l.match.candidates = l.match.candidates.map((c) => ({ ...c, state: states.get(c.id) ?? "DELETED" }));
      if (l.match.recruitmentId && !l.match.candidates.some((c) => c.id === l.match.recruitmentId)) {
        // A job the admin chose (a duplicate of it) that was never a candidate: its state is still said.
        const st = states.get(l.match.recruitmentId);
        if (st) l.match.chosenState = st;
      }
    }
  }
  // C1: a lead saved without an organisation ID may name a body the CMS holds under several IDs. Read against the
  // CMS's organisations as they are now: all of them are shown, and none is chosen.
  const unread = out.filter((l) => !l.organizationId);
  if (unread.length) {
    const orgs = (await sql`SELECT DISTINCT organization_id, organization_name FROM recruitments WHERE draft_state <> 'ARCHIVED'`)
      .map((o) => ({ organizationId: String(o.organization_id), organizationName: (o.organization_name as string | null) ?? null }));
    for (const l of unread) {
      const r = recogniseOrganisation(l.title, orgs);
      if (r.how === "AMBIGUOUS" && r.unclear && r.unclearIds) l.organizationUnclear = r.unclearIds.map((id, k) => ({ id, name: r.unclear![k] ?? id }));
    }
  }
  if (pk === "OFF") return out;
  // D3: each lead's latest preparation and whether it may be prepared now (said, never guessed).
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return out.map((l) => {
    const mine = preps.filter((p) => p.leadId === l.id);
    const web = l.sources.map((s) => s.pdfUrl ?? s.itemUrl).filter((u) => /^https?:\/\//i.test(u));
    const fetchable = handoffUrls(l).filter((u) => mayFetchHost(u)).length;
    return { ...l, prepare: pk, preparation: mine[mine.length - 1] ?? null,
      ...(pk === "READY" ? { preparable: eligibility(l, { today, preparations: mine, manual: true, sourceCount: web.length, fetchableCount: fetchable }) } : {}) };
  });
}

export async function getLead(id: string): Promise<Lead | null> {
  if (!UUID.test(id)) return null;
  return (await listLeads({ id }))[0] ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_REASON = 500;
export const MAX_NOTE = 2000;

/** What the admin can do to a lead in the New Jobs Found inbox (N3). */
export type LeadAction = "READY_FOR_REVIEW" | "NEEDS_SOURCE" | "NEEDS_CORRECTION" | "DUPLICATE" | "DISMISS" | "REOPEN";
export const LEAD_ACTIONS: LeadAction[] = ["READY_FOR_REVIEW", "NEEDS_SOURCE", "NEEDS_CORRECTION", "DUPLICATE", "DISMISS", "REOPEN"];

export class LeadReviewError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = "LeadReviewError"; }
}

/**
 * The admin's review of a lead (N3). Changes the lead only, never a recruitment; a collector run never
 * changes what is recorded here. The previous status and its reason are kept in the notes, with the date.
 *   DUPLICATE names the CMS job, which must be one the lead was matched to and still in the CMS.
 *   DISMISS needs a reason. REOPEN brings a dismissed or duplicate lead back to New.
 */
export async function reviewLead(opts: { id: string; adminId: string; action: LeadAction; reason?: string | null; note?: string | null; recruitmentId?: string | null }): Promise<Lead> {
  if (!LEAD_ACTIONS.includes(opts.action)) throw new LeadReviewError("Unknown action");
  const lead = await getLead(opts.id);
  if (!lead) throw new LeadReviewError("Lead not found", 404);
  const reason = (opts.reason ?? "").trim();
  const note = (opts.note ?? "").trim();
  if (reason.length > MAX_REASON) throw new LeadReviewError(`Keep the reason under ${MAX_REASON} characters`);
  if (note.length > MAX_NOTE) throw new LeadReviewError(`Keep the note under ${MAX_NOTE} characters`);

  let status: LeadStatus;
  let statusReason: string | null = reason || null;
  switch (opts.action) {
    case "DISMISS":
      if (reason.length < 3) throw new LeadReviewError("Say why the lead is dismissed");
      status = "DISMISSED";
      break;
    case "REOPEN":
      if (lead.status !== "DISMISSED" && lead.status !== "DUPLICATE") throw new LeadReviewError("Only a dismissed or duplicate lead is reopened");
      status = "NEW";
      break;
    case "DUPLICATE": {
      const job = opts.recruitmentId ?? "";
      const known = new Set([lead.match.recruitmentId, ...lead.match.candidates.map((c) => c.id)].filter(Boolean));
      if (!UUID.test(job) || !known.has(job)) throw new LeadReviewError("Choose the CMS job it duplicates from the jobs it was matched to");
      const rows = await sql`SELECT coalesce(title_text, '') AS title FROM recruitments WHERE id = ${job}::uuid AND draft_state <> 'ARCHIVED'`;
      if (!rows.length) throw new LeadReviewError("That CMS job is not in the CMS any more");
      status = "DUPLICATE";
      statusReason = `duplicate of “${String(rows[0].title)}” (${job})${reason ? ` — ${reason}` : ""}`;
      break;
    }
    default:
      status = opts.action;
  }
  // The earlier status and reason are not lost: they go into the notes, dated.
  const day = new Date().toISOString().slice(0, 10);
  const history = lead.status !== status || (lead.statusReason && lead.statusReason !== statusReason)
    ? `${day}: was ${lead.status}${lead.statusReason ? ` — ${lead.statusReason}` : ""}` : null;
  const notes = [lead.notes, history, note ? `${day}: ${note}` : null].filter(Boolean).join("\n").slice(-20_000) || null;
  const update = sql`
    UPDATE discovery_leads SET status = ${status}, status_reason = ${statusReason}, notes = ${notes},
      status_changed_at = now(), status_changed_by = ${opts.adminId}
    WHERE id = ${opts.id}::uuid`;
  // D2: a duplicate marked here is the lead's confirmed outcome too, in the same transaction (linkage on only).
  if (opts.action === "DUPLICATE" && (await linkage()).state === "READY") {
    await sql.transaction([update, ...confirmByAdminStatements({ leadId: opts.id, recruitmentId: opts.recruitmentId!, kind: lead.kind === "UPDATE" ? "UPDATE_OF" : "DUPLICATE_OF", adminId: opts.adminId, reason: reason || null })])
      .catch((e) => { const le = linkError(e); throw new LeadReviewError(le.message, le.status); });
  } else {
    await update;
  }
  return (await getLead(opts.id))!;
}

/** The admin's review of a lead. Changes only the lead: never a recruitment. */
export async function setLeadStatus(opts: { id: string; adminId: string; status: LeadStatus; reason?: string | null; notes?: string | null }): Promise<boolean> {
  if (!LEAD_STATUSES.includes(opts.status)) throw new Error("Unknown lead status");
  const rows = await sql`
    UPDATE discovery_leads SET status = ${opts.status}, status_reason = ${opts.reason ?? null},
      notes = coalesce(${opts.notes ?? null}, notes), status_changed_at = now(), status_changed_by = ${opts.adminId}
    WHERE id = ${opts.id} RETURNING id`;
  return rows.length > 0;
}
