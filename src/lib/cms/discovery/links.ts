// ═══════════════════════════════════════════════════════════
// Discovery D2: what became of a lead (owner-approved design, revision 2)
// ═══════════════════════════════════════════════════════════
//
// Server only. Links a lead to the real recruitment it became, updated or
// duplicated (discovery_lead_links, links-schema.sql). Nothing here creates,
// changes, verifies or publishes a recruitment.
//
//   • Linkage runs only when DISCOVERY_LINKS=on AND the table matches its
//     manifest in full. Off: the CMS behaves exactly as before.
//   • One row per lead and job, whatever its state: a REJECTED pair is never
//     proposed again; the system writes with ON CONFLICT … DO NOTHING, so two
//     runs at once, or a lead seen on every run, add nothing after the first.
//   • At most one CONFIRMED outcome per lead (a partial unique index); a new
//     confirmation supersedes the old in the same transaction.
//   • The system only proposes. Confirming a system proposal makes its origin
//     the admin's (ADMIN_CHOICE or IMPORT_APPLIED); the proposal stays in history.
//   • Every write is one statement or one sql.transaction batch. A failed check
//     casts a word to a number on purpose, which aborts the whole batch.

import { sql } from "@/lib/db";
import { linksSchemaProblems } from "@/lib/cms/discovery/links-migration";

export type LinkKind = "NEW_JOB" | "UPDATE_OF" | "DUPLICATE_OF";
export type LinkState = "PROPOSED" | "CONFIRMED" | "REJECTED" | "SUPERSEDED";
export type LinkOrigin = "ADMIN_CHOICE" | "IMPORT_APPLIED" | "SYSTEM_MATCH";
export interface LeadLink {
  id: string; leadId: string; recruitmentId: string; recruitmentTitle: string | null; kind: LinkKind; state: LinkState; origin: LinkOrigin;
  importId: string | null; reason: string | null; history: Array<Record<string, unknown>>; createdAt: string; decidedAt: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

// ── Whether linkage runs ──

export const linksSwitchedOn = (env: NodeJS.ProcessEnv = process.env) => env.DISCOVERY_LINKS === "on";
let schemaChecked: { at: number; problems: string[] } | null = null;
const RECHECK_MS = 5 * 60_000;
/** Off; on and the table exactly as expected; or on but the table missing or different (then nothing lead-linked is saved). */
export async function linkage(env: NodeJS.ProcessEnv = process.env): Promise<{ state: "OFF" } | { state: "READY" } | { state: "UNAVAILABLE"; problems: string[] }> {
  if (!linksSwitchedOn(env)) return { state: "OFF" };
  if (!schemaChecked || Date.now() - schemaChecked.at > RECHECK_MS) {
    let problems: string[];
    try { problems = await linksSchemaProblems(); } catch (e) { problems = [`the schema could not be read: ${e instanceof Error ? e.message : String(e)}`]; }
    schemaChecked = { at: Date.now(), problems };
  }
  return schemaChecked.problems.length ? { state: "UNAVAILABLE", problems: schemaChecked.problems } : { state: "READY" };
}
/** Tests: forget the cached schema check. */
export const resetLinkageCheck = () => { schemaChecked = null; };

// ── The lead an import came from: checked on the server ──

export interface LeadProvenance { id: string; key: string; title: string; kind: "NEW" | "UPDATE"; linkKind: LinkKind }
/** The outcome a lead of this kind has through an import of this mode; null when it cannot have one. */
export function linkKindFor(leadKind: "NEW" | "UPDATE", mode: "NEW" | "EXISTING"): LinkKind | null {
  if (leadKind === "NEW") return mode === "NEW" ? "NEW_JOB" : "DUPLICATE_OF";
  return mode === "EXISTING" ? "UPDATE_OF" : null;
}
/**
 * Whether a lead id sent with an import is a real lead this import can record: it exists, is not dismissed or a
 * duplicate, and its kind fits the import (an update is never a new job). Never trusts the id as sent.
 */
export async function checkLeadForImport(leadId: unknown, mode: "NEW" | "EXISTING"): Promise<{ ok: true; lead: LeadProvenance } | { ok: false; why: string }> {
  if (typeof leadId !== "string" || !UUID.test(leadId)) return { ok: false, why: "not a lead id" };
  const rows = await sql`SELECT id, lead_key, title, kind, status FROM discovery_leads WHERE id = ${leadId}::uuid`;
  if (!rows.length) return { ok: false, why: "the lead does not exist (any more)" };
  const r = rows[0];
  if (r.status === "DISMISSED" || r.status === "DUPLICATE") return { ok: false, why: `the lead is ${String(r.status).toLowerCase()}: reopen it in New jobs found first` };
  const kind = r.kind === "UPDATE" ? "UPDATE" : "NEW";
  const linkKind = linkKindFor(kind, mode);
  if (!linkKind) return { ok: false, why: "an update lead is brought into its existing job, never made a new job" };
  return { ok: true, lead: { id: String(r.id), key: String(r.lead_key), title: String(r.title).slice(0, 300), kind, linkKind } };
}

// ── Statements (for a caller's transaction batch) ──

const event = (o: { by: string | null; from: string | null; to: LinkState; origin: LinkOrigin; reason?: string | null; importId?: string | null }) =>
  JSON.stringify({ at: new Date().toISOString(), by: o.by, from: o.from, to: o.to, origin: o.origin, ...(o.reason ? { reason: o.reason } : {}), ...(o.importId ? { importId: o.importId } : {}) });
const KIND_FITS = (kind: LinkKind) => (kind === "UPDATE_OF" ? "UPDATE" : "NEW");

/**
 * The statements that record an applied import as its lead's confirmed outcome, run in the apply's own transaction
 * AFTER cms_apply_import (which sets the import's recruitment). Any other confirmed outcome of the lead is superseded;
 * an existing row for the pair (proposed, rejected, superseded) becomes this confirmation, its history kept. If the
 * import is not applied, the lead is gone, or its kind does not fit, the whole save is refused (LEAD_LINK_FAILED).
 * A new job's lead is set Ready for review.
 */
export function applyLinkStatements(o: { importId: string; leadId: string; kind: LinkKind; adminId: string }) {
  const sup = event({ by: o.adminId, from: "CONFIRMED", to: "SUPERSEDED", origin: "IMPORT_APPLIED", reason: "another outcome was confirmed by an applied import", importId: o.importId });
  const queries = [
    sql`
      UPDATE discovery_lead_links SET state = 'SUPERSEDED', decided_by = ${o.adminId}::uuid, decided_at = now(), history = history || jsonb_build_array(${sup}::jsonb)
      WHERE lead_id = ${o.leadId}::uuid AND state = 'CONFIRMED'
        AND recruitment_id IS DISTINCT FROM (SELECT recruitment_id FROM recruitment_imports WHERE import_id = ${o.importId}::uuid)`,
    sql`
      WITH imp AS (SELECT recruitment_id FROM recruitment_imports WHERE import_id = ${o.importId}::uuid AND status = 'APPLIED' AND recruitment_id IS NOT NULL),
      lead AS (SELECT id FROM discovery_leads WHERE id = ${o.leadId}::uuid AND kind = ${KIND_FITS(o.kind)}),
      up AS (
        INSERT INTO discovery_lead_links AS l (lead_id, recruitment_id, link_kind, state, origin, import_id, reason, history, created_by, decided_by, decided_at)
        SELECT lead.id, imp.recruitment_id, ${o.kind}, 'CONFIRMED', 'IMPORT_APPLIED', ${o.importId}::uuid, 'saved from this lead in Smart intake',
               jsonb_build_array(jsonb_build_object('at', now(), 'by', ${o.adminId}::text, 'from', NULL, 'to', 'CONFIRMED', 'origin', 'IMPORT_APPLIED', 'importId', ${o.importId}::text)),
               ${o.adminId}::uuid, ${o.adminId}::uuid, now()
        FROM imp, lead
        ON CONFLICT (lead_id, recruitment_id) DO UPDATE SET link_kind = EXCLUDED.link_kind, state = 'CONFIRMED', origin = 'IMPORT_APPLIED',
          import_id = EXCLUDED.import_id, reason = EXCLUDED.reason, decided_by = EXCLUDED.decided_by, decided_at = now(),
          history = l.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', ${o.adminId}::text, 'from', l.state, 'fromOrigin', l.origin, 'to', 'CONFIRMED', 'origin', 'IMPORT_APPLIED', 'importId', ${o.importId}::text))
        RETURNING l.id)
      SELECT CASE WHEN (SELECT count(*) FROM up) = 1 THEN 'ok' ELSE ('LEAD_LINK_FAILED ' || (SELECT count(*) FROM up))::int::text END AS ok`,
  ];
  if (o.kind === "NEW_JOB") {
    queries.push(sql`
      UPDATE discovery_leads SET status = 'READY_FOR_REVIEW', status_changed_at = now(), status_changed_by = ${o.adminId}::uuid,
        notes = left(concat_ws(E'\n', notes, to_char(now(), 'YYYY-MM-DD') || ': was ' || status || '; its new job was saved from Smart intake (import ' || ${o.importId} || ')'), 20000)
      WHERE id = ${o.leadId}::uuid AND status NOT IN ('DISMISSED', 'DUPLICATE', 'READY_FOR_REVIEW')`);
  }
  return queries;
}

/** The statements that confirm a lead → job outcome by the admin's own choice (a duplicate marked in the inbox). */
export function confirmByAdminStatements(o: { leadId: string; recruitmentId: string; kind: LinkKind; adminId: string; reason?: string | null }) {
  const sup = event({ by: o.adminId, from: "CONFIRMED", to: "SUPERSEDED", origin: "ADMIN_CHOICE", reason: "another outcome was confirmed" });
  return [
    sql`
      UPDATE discovery_lead_links SET state = 'SUPERSEDED', decided_by = ${o.adminId}::uuid, decided_at = now(), history = history || jsonb_build_array(${sup}::jsonb)
      WHERE lead_id = ${o.leadId}::uuid AND state = 'CONFIRMED' AND recruitment_id <> ${o.recruitmentId}::uuid`,
    sql`
      WITH lead AS (SELECT id FROM discovery_leads WHERE id = ${o.leadId}::uuid AND kind = ${KIND_FITS(o.kind)}),
      job AS (SELECT id FROM recruitments WHERE id = ${o.recruitmentId}::uuid),
      up AS (
        INSERT INTO discovery_lead_links AS l (lead_id, recruitment_id, link_kind, state, origin, reason, history, created_by, decided_by, decided_at)
        SELECT lead.id, job.id, ${o.kind}, 'CONFIRMED', 'ADMIN_CHOICE', ${o.reason ?? null},
               jsonb_build_array(jsonb_build_object('at', now(), 'by', ${o.adminId}::text, 'from', NULL, 'to', 'CONFIRMED', 'origin', 'ADMIN_CHOICE')),
               ${o.adminId}::uuid, ${o.adminId}::uuid, now()
        FROM lead, job
        ON CONFLICT (lead_id, recruitment_id) DO UPDATE SET link_kind = EXCLUDED.link_kind, state = 'CONFIRMED', origin = 'ADMIN_CHOICE',
          reason = coalesce(EXCLUDED.reason, l.reason), decided_by = EXCLUDED.decided_by, decided_at = now(),
          history = l.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', ${o.adminId}::text, 'from', l.state, 'fromOrigin', l.origin, 'to', 'CONFIRMED', 'origin', 'ADMIN_CHOICE'))
        RETURNING l.id)
      SELECT CASE WHEN (SELECT count(*) FROM up) = 1 THEN 'ok' ELSE ('LEAD_LINK_FAILED ' || (SELECT count(*) FROM up))::int::text END AS ok`,
  ];
}

// ── System proposals (collector) ──

/**
 * A run's proposal: only for a lead whose organisation is a CMS or registry ID equal to the job's AND whose notice
 * number is the job's (the matcher's DUPLICATE). Never when the pair exists in any state (a rejection stays), and
 * never when the lead already has a confirmed outcome. Returns whether a row was written.
 */
export async function proposeSystemLink(o: { leadId: string; leadKind: "NEW" | "UPDATE"; recruitmentId: string; evidence: { sameOrganisationId: boolean; sameNotice: boolean }; reason: string }): Promise<boolean> {
  if (!o.evidence.sameOrganisationId || !o.evidence.sameNotice) return false;
  const kind: LinkKind = o.leadKind === "UPDATE" ? "UPDATE_OF" : "DUPLICATE_OF";
  const ev = event({ by: null, from: null, to: "PROPOSED", origin: "SYSTEM_MATCH", reason: o.reason });
  const rows = await sql`
    INSERT INTO discovery_lead_links (lead_id, recruitment_id, link_kind, state, origin, reason, history)
    SELECT ${o.leadId}::uuid, ${o.recruitmentId}::uuid, ${kind}, 'PROPOSED', 'SYSTEM_MATCH', ${o.reason.slice(0, 500)}, jsonb_build_array(${ev}::jsonb)
    WHERE NOT EXISTS (SELECT 1 FROM discovery_lead_links WHERE lead_id = ${o.leadId}::uuid AND state = 'CONFIRMED')
    ON CONFLICT (lead_id, recruitment_id) DO NOTHING
    RETURNING id`;
  return rows.length > 0;
}

// ── The admin's decisions on a link (inbox) ──

export class LinkDecisionError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = "LinkDecisionError"; }
}
export type LinkAction = "CONFIRM_LINK" | "REJECT_LINK" | "REVIVE_LINK";
export const LINK_ACTIONS: LinkAction[] = ["CONFIRM_LINK", "REJECT_LINK", "REVIVE_LINK"];

/**
 * Confirm a proposal (its origin becomes the admin's; the proposal stays in history), reject a proposed or confirmed
 * link (a reason is required), or revive a rejected or superseded one as a proposal. Only on the lead it belongs to.
 */
export async function decideLink(o: { leadId: string; linkId: string; adminId: string; action: LinkAction; reason?: string | null }): Promise<LeadLink> {
  if (!UUID.test(o.linkId) || !UUID.test(o.leadId)) throw new LinkDecisionError("Link not found", 404);
  const reason = (o.reason ?? "").trim().slice(0, 500) || null;
  const rows = await sql`SELECT * FROM discovery_lead_links WHERE id = ${o.linkId}::uuid AND lead_id = ${o.leadId}::uuid`;
  if (!rows.length) throw new LinkDecisionError("Link not found", 404);
  const cur = rows[0];
  const state = String(cur.state) as LinkState;
  if (o.action === "CONFIRM_LINK") {
    if (state !== "PROPOSED") throw new LinkDecisionError("Only a proposed link can be confirmed; revive it first");
    const res = await sql.transaction(confirmByAdminStatements({ leadId: o.leadId, recruitmentId: String(cur.recruitment_id), kind: String(cur.link_kind) as LinkKind, adminId: o.adminId, reason }))
      .catch((e) => { throw linkError(e); });
    void res;
  } else if (o.action === "REJECT_LINK") {
    if (state !== "PROPOSED" && state !== "CONFIRMED") throw new LinkDecisionError("Only a proposed or confirmed link can be rejected");
    if (!reason || reason.length < 3) throw new LinkDecisionError("Say why the link is wrong");
    const ev = event({ by: o.adminId, from: state, to: "REJECTED", origin: "ADMIN_CHOICE", reason });
    await sql`UPDATE discovery_lead_links SET state = 'REJECTED', decided_by = ${o.adminId}::uuid, decided_at = now(), history = history || jsonb_build_array(${ev}::jsonb)
      WHERE id = ${o.linkId}::uuid AND state = ${state}`;
  } else if (o.action === "REVIVE_LINK") {
    if (state !== "REJECTED" && state !== "SUPERSEDED") throw new LinkDecisionError("Only a rejected or superseded link can be revived");
    const ev = event({ by: o.adminId, from: state, to: "PROPOSED", origin: "ADMIN_CHOICE", reason });
    await sql`UPDATE discovery_lead_links SET state = 'PROPOSED', origin = 'ADMIN_CHOICE', created_by = coalesce(created_by, ${o.adminId}::uuid), decided_by = ${o.adminId}::uuid, decided_at = now(),
      history = history || jsonb_build_array(${ev}::jsonb) WHERE id = ${o.linkId}::uuid AND state = ${state}`;
  } else {
    throw new LinkDecisionError("Unknown link action");
  }
  return (await linksForLeads([o.leadId])).find((l) => l.id === o.linkId)!;
}

/** A failed link statement, said plainly. */
export function linkError(e: unknown): LinkDecisionError {
  const m = e instanceof Error ? e.message : String(e);
  if (/uq_lead_links_confirmed/.test(m)) return new LinkDecisionError("Another outcome of this lead was confirmed at the same time. Reload and look again.", 409);
  if (/LEAD_LINK_FAILED/.test(m)) return new LinkDecisionError("The lead, the job or the kind of link no longer fits. Nothing was changed.", 409);
  return new LinkDecisionError("The link could not be saved. Nothing was changed.", 500);
}

// ── Reading ──

function rowToLink(r: Record<string, unknown>): LeadLink {
  return {
    id: String(r.id), leadId: String(r.lead_id), recruitmentId: String(r.recruitment_id), recruitmentTitle: (r.recruitment_title as string | null) ?? null,
    kind: String(r.link_kind) as LinkKind, state: String(r.state) as LinkState, origin: String(r.origin) as LinkOrigin,
    importId: (r.import_id as string | null) ?? null, reason: (r.reason as string | null) ?? null, history: parse<Array<Record<string, unknown>>>(r.history ?? "[]"),
    createdAt: iso(r.created_at)!, decidedAt: iso(r.decided_at),
  };
}
export async function linksForLeads(leadIds: string[]): Promise<LeadLink[]> {
  const ids = leadIds.filter((id) => UUID.test(id));
  if (!ids.length) return [];
  const rows = await sql`
    SELECT l.*, coalesce(r.title_text, r.identity->'title'->>'value') AS recruitment_title
    FROM discovery_lead_links l LEFT JOIN recruitments r ON r.id = l.recruitment_id
    WHERE l.lead_id = ANY(${ids}::uuid[]) ORDER BY l.created_at, l.id`;
  return rows.map(rowToLink);
}
export async function linksForRecruitment(recruitmentId: string): Promise<LeadLink[]> {
  if (!UUID.test(recruitmentId)) return [];
  const rows = await sql`SELECT l.*, NULL AS recruitment_title FROM discovery_lead_links l WHERE l.recruitment_id = ${recruitmentId}::uuid ORDER BY l.created_at, l.id`;
  return rows.map(rowToLink);
}

// ── Backfill at activation ──

export interface BackfillReport { examined: number; linked: number; alreadyLinked: number; skipped: Array<{ importId: string; why: string }> }
/**
 * Applied imports that recorded a validated lead (meta.leadId) while linkage was off, linked now. Only with complete
 * evidence: the import applied, its recruitment column and its saved result naming the SAME recruitment, that job
 * still there, the lead still there and of a fitting kind, and no other confirmed outcome for the lead. Anything
 * short of that is reported, never guessed. Idempotent: a pair already present in any state is left as it is.
 */
export async function backfillLinks(): Promise<BackfillReport> {
  const rows = await sql`
    SELECT i.import_id, i.mode, i.recruitment_id, i.result->>'recruitmentId' AS result_recruitment, i.applied_by,
           i.proposal->'meta'->>'leadId' AS lead_id, i.proposal->'meta'->'lead'->>'linkKind' AS link_kind,
           (SELECT kind FROM discovery_leads d WHERE d.id::text = i.proposal->'meta'->>'leadId') AS lead_kind,
           EXISTS (SELECT 1 FROM recruitments r WHERE r.id = i.recruitment_id) AS job_exists
    FROM recruitment_imports i
    WHERE i.status = 'APPLIED' AND i.proposal->'meta'->>'leadId' IS NOT NULL
      -- The admin chose to save this one without recording its lead: that choice stands.
      AND NOT EXISTS (SELECT 1 FROM recruitment_audit_events e WHERE e.event_type = 'LEAD_LINK_SKIPPED' AND e.metadata->>'importId' = i.import_id::text)
    ORDER BY i.applied_at, i.import_id`;
  const report: BackfillReport = { examined: rows.length, linked: 0, alreadyLinked: 0, skipped: [] };
  for (const r of rows) {
    const importId = String(r.import_id);
    const skip = (why: string) => { report.skipped.push({ importId, why }); };
    const leadId = String(r.lead_id ?? "");
    if (!UUID.test(leadId)) { skip("its lead id is not valid"); continue; }
    if (!r.recruitment_id) { skip("the import names no recruitment"); continue; }
    if (String(r.result_recruitment ?? "") !== String(r.recruitment_id)) { skip("the import's saved result does not name the same recruitment"); continue; }
    if (!r.job_exists) { skip("its recruitment is not in the CMS any more"); continue; }
    if (!r.lead_kind) { skip("its lead is not there any more"); continue; }
    const kind = linkKindFor(r.lead_kind === "UPDATE" ? "UPDATE" : "NEW", r.mode === "EXISTING" ? "EXISTING" : "NEW");
    if (!kind || (r.link_kind && r.link_kind !== kind)) { skip("the lead's kind does not fit the import"); continue; }
    if (!r.applied_by) { skip("the import names no admin who applied it"); continue; }
    const ev = JSON.stringify({ at: new Date().toISOString(), by: String(r.applied_by), from: null, to: "CONFIRMED", origin: "IMPORT_APPLIED", importId, reason: "backfilled at activation" });
    const out = await sql.transaction([
      sql`
        INSERT INTO discovery_lead_links (lead_id, recruitment_id, link_kind, state, origin, import_id, reason, history, created_by, decided_by, decided_at)
        SELECT ${leadId}::uuid, ${String(r.recruitment_id)}::uuid, ${kind}, 'CONFIRMED', 'IMPORT_APPLIED', ${importId}::uuid, 'saved from this lead in Smart intake (backfilled)',
               jsonb_build_array(${ev}::jsonb), ${String(r.applied_by)}::uuid, ${String(r.applied_by)}::uuid, now()
        WHERE NOT EXISTS (SELECT 1 FROM discovery_lead_links WHERE lead_id = ${leadId}::uuid AND state = 'CONFIRMED')
        ON CONFLICT (lead_id, recruitment_id) DO NOTHING
        RETURNING id`,
      sql`SELECT state, recruitment_id FROM discovery_lead_links WHERE lead_id = ${leadId}::uuid AND (recruitment_id = ${String(r.recruitment_id)}::uuid OR state = 'CONFIRMED')`,
    ]);
    const inserted = (out[0] as unknown as unknown[]).length > 0;
    if (inserted) {
      report.linked++;
      if (kind === "NEW_JOB") {
        await sql`UPDATE discovery_leads SET status = 'READY_FOR_REVIEW', status_changed_at = now(), status_changed_by = ${String(r.applied_by)}::uuid
          WHERE id = ${leadId}::uuid AND status = 'NEW'`;
      }
    } else {
      const existing = out[1] as unknown as Array<{ state: string; recruitment_id: string }>;
      const pair = existing.find((e) => String(e.recruitment_id) === String(r.recruitment_id));
      // A pair already there is never overridden: confirmed is done; a proposal waits for the admin; a rejection stays.
      if (pair?.state === "CONFIRMED") report.alreadyLinked++;
      else if (pair?.state === "PROPOSED") skip("a proposal for this lead and job already waits: confirm it in New jobs found");
      else if (pair) skip(`the admin ${pair.state === "REJECTED" ? "rejected" : "superseded"} this lead and job: left as it is`);
      else skip("the lead already has another confirmed outcome");
    }
  }
  return report;
}
