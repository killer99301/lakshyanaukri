// ═══════════════════════════════════════════════════════════
// Discovery D3: which leads are prepared, in what order, at what cost
// ═══════════════════════════════════════════════════════════
//
// Pure (no database, no network). Owner-approved D3 design §3–§5 (22 Nov 2026).
// A lead is prepared only when everything needed is already known and nothing
// would be guessed: a real CMS or registry organisation ID, no other job it
// already is, a recruitment (D1), and its last date not passed.

import type { Lead } from "@/lib/cms/discovery/repository";
import { leadDeadline, nonRecruitment } from "@/lib/cms/discovery/lead-facts";

/** The owner's limits (D3 decision 2). */
export const PREPARE_LIMITS = {
  leadsPerDay: 15,
  requestsPerDay: 120,
  requestsPerLead: 8,
  /** Requests of the site's daily cap never used by preparation (kept for normal CMS use). */
  headroom: 30,
  /** Sources one preparation reads: at about four AI requests a source, two fit the per-lead limit. */
  sourcesPerLead: 2,
  /** A PDF longer than this is left for the admin (D3 decision 4): never read in part automatically. */
  maxPdfPages: 20,
  /** "Prepare the next N": at most this many per click. */
  batch: 5,
  /** How long a preparation run may hold its lead before another may recover it. */
  leaseSeconds: 180,
  /** A stored preview can be saved for 7 days (applyImportFlow); a prepared one older than that has expired. */
  previewDays: 7,
  /**
   * M3 (owner decision 28 Nov 2026): a long official notice (over maxPdfPages) is read in Smart intake's reading job,
   * across runs, with its own allowance: its reading estimate plus a small margin for resends, never above this
   * (never simply this), and never below the ordinary requestsPerLead. A notice needing more is left for the admin.
   */
  longNoticeMaxRequests: 20,
  longNoticeResendMargin: 2,
  /** How long one Prepare (or one daily step) may keep reading a long notice before it waits for the next. */
  readingStepMs: 80_000,
} as const;

/** The allowance for a long official notice from its reading estimate, or null when it needs more than the maximum. */
export function longNoticeAllowance(estimate: number): number | null {
  const want = Math.max(PREPARE_LIMITS.requestsPerLead, estimate + PREPARE_LIMITS.longNoticeResendMargin);
  return want > PREPARE_LIMITS.longNoticeMaxRequests ? null : want;
}

export type PreparationState = "PREPARING" | "READY" | "FAILED" | "USED" | "DISCARDED" | "EXPIRED" | "READING";
export interface PreparationLite { state: PreparationState; day: string; reasonCode: string | null }

export type NotEligible =
  | "NOT_NEW" | "STATUS" | "NOT_A_RECRUITMENT" | "LAST_DATE_PASSED" | "NEEDS_ORGANISATION" | "ALREADY_A_JOB"
  | "OUTCOME_CONFIRMED" | "ACTIVE" | "FAILED_TODAY" | "DISCARDED" | "NO_CONFIRMED_JOB" | "NO_SOURCES"
  | "NO_FETCHABLE_SOURCE" | "NOT_CURRENT";
export const NOT_ELIGIBLE_LABEL: Record<NotEligible, string> = {
  NOT_NEW: "Not prepared: only new jobs and confirmed updates are prepared",
  STATUS: "Not prepared: the lead is dismissed or a duplicate",
  NOT_A_RECRUITMENT: "Not prepared: not a recruitment",
  LAST_DATE_PASSED: "Not prepared: the last date shown has passed",
  NEEDS_ORGANISATION: "Choose the organisation to prepare it (it is never guessed)",
  ALREADY_A_JOB: "Not prepared: it matches a job already in the CMS",
  OUTCOME_CONFIRMED: "Not prepared: its outcome is already confirmed",
  ACTIVE: "A prepared import is already being made or waiting for you",
  FAILED_TODAY: "Preparation failed today: it is tried again tomorrow, or open it in Smart intake",
  DISCARDED: "You discarded its prepared import: prepare it again only by hand",
  NO_CONFIRMED_JOB: "An update is prepared only into the job its confirmed link names",
  NO_SOURCES: "Not prepared: the lead has no web address to read",
  NO_FETCHABLE_SOURCE: "Not prepared automatically: its only addresses are portal pages, which are not read automatically (their published terms do not permit it). Open it in Smart intake with the official notice",
  NOT_CURRENT: "Not prepared automatically: no portal listed it at the latest check",
};

export type Eligibility =
  | { ok: true; mode: "NEW" } | { ok: true; mode: "EXISTING"; recruitmentId: string }
  | { ok: false; code: NotEligible; why: string };

const no = (code: NotEligible): Eligibility => ({ ok: false, code, why: NOT_ELIGIBLE_LABEL[code] });

/**
 * Whether a lead may be prepared now. `manual` is the admin pressing Prepare on this lead; a batch ("Prepare the next
 * N") also skips leads whose prepared import the admin discarded, and leads no portal listed at its latest check.
 * `fetchableCount` (C1, 28 Nov 2026): how many of its addresses preparation may fetch at all (an official host, or a
 * portal whose terms permit it); a lead with none is not prepared, so it uses none of the day's budget.
 */
export function eligibility(lead: Lead, ctx: { today: string; preparations: PreparationLite[]; manual: boolean; sourceCount: number; fetchableCount?: number }): Eligibility {
  if (lead.status === "DISMISSED" || lead.status === "DUPLICATE") return no("STATUS");
  if (ctx.preparations.some((p) => p.state === "PREPARING" || p.state === "READY")) return no("ACTIVE");
  if (ctx.preparations.some((p) => p.state === "FAILED" && p.day === ctx.today)) return no("FAILED_TODAY");
  if (!ctx.manual && ctx.preparations.some((p) => p.state === "DISCARDED")) return no("DISCARDED");
  if (!ctx.manual && lead.sources.length > 0 && lead.sources.every((s) => s.current === false)) return no("NOT_CURRENT");
  const noSource = () => (ctx.sourceCount === 0 ? no("NO_SOURCES") : ctx.fetchableCount === 0 ? no("NO_FETCHABLE_SOURCE") : null);
  const confirmed = (lead.links ?? []).find((l) => l.state === "CONFIRMED");
  if (lead.kind === "UPDATE") {
    if (nonRecruitment(lead.title) === "ELIGIBILITY_EXAM") return no("NOT_A_RECRUITMENT");
    if (!confirmed || confirmed.kind !== "UPDATE_OF") return no("NO_CONFIRMED_JOB");
    const ns = noSource();
    if (ns) return ns;
    return { ok: true, mode: "EXISTING", recruitmentId: confirmed.recruitmentId };
  }
  if (lead.status !== "NEW" && lead.status !== "NEEDS_SOURCE") return no("NOT_NEW");
  if (confirmed) return no("OUTCOME_CONFIRMED");
  if (nonRecruitment(lead.title)) return no("NOT_A_RECRUITMENT");
  if (leadDeadline({ ...lead, kind: "NEW" }, ctx.today).state === "LAST_DATE_PASSED") return no("LAST_DATE_PASSED");
  if (!lead.organizationId) return no("NEEDS_ORGANISATION");
  if (lead.match.kind === "DUPLICATE" || lead.match.kind === "STRONG") return no("ALREADY_A_JOB");
  return noSource() ?? { ok: true, mode: "NEW" };
}

/** The order leads are prepared in: nearest known last date, then an official link, then more portals, then oldest. */
export function priorityOrder(leads: Lead[], today: string): Lead[] {
  const key = (l: Lead) => {
    const d = leadDeadline(l, today);
    return {
      date: d.state === "OPEN" && d.lastDate ? d.lastDate : "9999-12-31",
      official: l.sources.some((s) => s.official) ? 0 : 1,
      portals: -l.sources.length,
      first: l.firstSeenAt,
    };
  };
  return [...leads].sort((a, b) => {
    const x = key(a), y = key(b);
    return x.date.localeCompare(y.date) || x.official - y.official || x.portals - y.portals || x.first.localeCompare(y.first) || a.id.localeCompare(b.id);
  });
}

/** What a source is expected to cost, before anything is sent: four AI requests, plus page batches for long text. */
export const BATCH_CHARS = 40_000;
export function estimateRequests(sources: Array<{ kind: "pdf" | "html"; pages: number | null; chars: number }>): { requests: number; longPdf: boolean } {
  let requests = 0;
  let longPdf = false;
  for (const s of sources) {
    if (s.kind === "pdf" && (s.pages ?? 0) > PREPARE_LIMITS.maxPdfPages) longPdf = true;
    requests += 3 + Math.max(1, Math.ceil(s.chars / BATCH_CHARS));
  }
  return { requests, longPdf };
}

/**
 * The official notice a portal's page links to, if it links one: an address that physically appears on the page, on
 * an official host, PDFs first. Found there, never searched for or built; and only a place to look, never a check.
 */
export function officialNoticeLinks(links: Array<{ href: string; text: string }>, isOfficialHost: (host: string) => boolean, pageUrl: string): string[] {
  const out: Array<{ url: string; score: number }> = [];
  const seen = new Set<string>();
  for (const l of links) {
    let u: URL;
    try { u = new URL(l.href, pageUrl); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    u.hash = "";
    const url = u.toString();
    if (seen.has(url) || url === pageUrl || !isOfficialHost(u.hostname)) continue;
    seen.add(url);
    const label = `${l.text} ${u.pathname}`.toLowerCase();
    const score = (/\.pdf$/i.test(u.pathname) ? 4 : 0) + (/notif|advt|advertisement|recruit|vacanc|notice/.test(label) ? 2 : 0) + (u.pathname.split("/").filter(Boolean).length > 1 ? 1 : 0);
    if (score >= 2) out.push({ url, score });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.url);
}
