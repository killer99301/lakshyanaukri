// ═══════════════════════════════════════════════════════════
// Discovery D3: reading preparations, and recovering stuck or stale ones
// ═══════════════════════════════════════════════════════════
//
// Server only; SQL only (the lead repository imports this). Recovery makes sure no lead stays PROCESSING and no
// preparation claims a preview that is gone:
//   • a run whose lease ran out (a crash, a closed tab, a timeout) becomes FAILED (INTERRUPTED), and its lead gets
//     back the status it had before;
//   • a READY preparation whose preview was saved, discarded or has expired follows it (USED, DISCARDED, EXPIRED),
//     also when the save or discard happened while preparation was switched off.
// Each is one statement, so a lead's status and its preparation never disagree.

import { sql } from "@/lib/db";
import type { PreparationLite, PreparationState } from "@/lib/cms/discovery/prepare-rules";
import { PREPARE_LIMITS } from "@/lib/cms/discovery/prepare-rules";

export interface PreparationView extends PreparationLite {
  id: string; leadId: string; importId: string | null; mode: "NEW" | "EXISTING"; recruitmentId: string | null;
  reason: string | null; aiRequests: number; sources: Array<Record<string, unknown>>; createdAt: string; updatedAt: string;
  /** D4: made by the scheduled daily run (under the owner's admin), not by anyone pressing Prepare. */
  scheduled: boolean;
  /** M3: the Smart intake reading job a long official notice is read in, and the lead's own AI request allowance. */
  importJobId: string | null; aiRequestLimit: number; createdBy: string;
}
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

export function rowToPreparation(r: Record<string, unknown>): PreparationView {
  return {
    id: String(r.id), leadId: String(r.lead_id), importId: (r.import_id as string | null) ?? null, mode: r.mode as "NEW" | "EXISTING",
    recruitmentId: (r.recruitment_id as string | null) ?? null, state: r.state as PreparationState, reasonCode: (r.reason_code as string | null) ?? null,
    reason: (r.reason as string | null) ?? null, aiRequests: Number(r.ai_requests), sources: parse(r.sources ?? "[]"),
    day: iso(r.day).slice(0, 10), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
    scheduled: (parse<Array<{ origin?: string }>>(r.history ?? "[]")[0]?.origin) === "SCHEDULE",
    importJobId: (r.import_job_id as string | null | undefined) ?? null, aiRequestLimit: r.ai_request_limit == null ? PREPARE_LIMITS.requestsPerLead : Number(r.ai_request_limit),
    createdBy: String(r.created_by),
  };
}

export async function preparationsForLeads(leadIds: string[]): Promise<PreparationView[]> {
  if (!leadIds.length) return [];
  const rows = await sql`SELECT * FROM discovery_lead_preparations WHERE lead_id = ANY(${leadIds}::uuid[]) ORDER BY created_at, id`;
  return rows.map(rowToPreparation);
}

const ev = (to: string, reason: string) => JSON.stringify({ at: new Date().toISOString(), by: null, to, reason });

/** Frees interrupted runs and follows previews that were saved, discarded or have expired. Returns what it changed. */
export async function recoverPreparations(): Promise<{ interrupted: number; used: number; discarded: number; expired: number }> {
  // M3: a long notice's reading whose step was interrupted goes back to READING (its finished parts are kept in its
  // reading job); read through to_jsonb so this runs unchanged on the M2 shape, where no row has a reading job.
  await sql`
    UPDATE discovery_lead_preparations p SET state = 'READING', lease_until = NULL, updated_at = now(),
      history = p.history || jsonb_build_array(${ev("READING", "a reading step was interrupted: its lease ran out; the reading carries on later")}::jsonb)
    WHERE p.state = 'PREPARING' AND p.lease_until < now() AND (to_jsonb(p.*) ->> 'import_job_id') IS NOT NULL`;
  const interrupted = await sql`
    WITH f AS (
      UPDATE discovery_lead_preparations SET state = 'FAILED', reason_code = 'INTERRUPTED', lease_until = NULL, updated_at = now(),
        reason = 'The preparation was interrupted (closed, timed out or crashed) before it finished. Nothing was kept.',
        history = history || jsonb_build_array(${ev("FAILED", "interrupted: its lease ran out")}::jsonb)
      WHERE state = 'PREPARING' AND lease_until < now()
      RETURNING lead_id, prev_status),
    l AS (UPDATE discovery_leads d SET status = f.prev_status, status_changed_at = now() FROM f WHERE d.id = f.lead_id AND d.status = 'PROCESSING' RETURNING d.id)
    SELECT (SELECT count(*) FROM f) AS n`;
  const follow = await sql`
    WITH u AS (
      UPDATE discovery_lead_preparations p SET updated_at = now(),
        state = CASE WHEN i.status = 'APPLIED' THEN 'USED' WHEN i.status = 'DISCARDED' THEN 'DISCARDED' ELSE 'EXPIRED' END,
        history = p.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', NULL, 'to',
          CASE WHEN i.status = 'APPLIED' THEN 'USED' WHEN i.status = 'DISCARDED' THEN 'DISCARDED' ELSE 'EXPIRED' END, 'reason', 'its preview was ' || lower(i.status)))
      FROM recruitment_imports i
      WHERE p.state = 'READY' AND i.import_id = p.import_id
        AND (i.status IN ('APPLIED', 'DISCARDED', 'EXPIRED') OR i.created_at < now() - make_interval(days => ${PREPARE_LIMITS.previewDays}))
      RETURNING p.state)
    SELECT count(*) FILTER (WHERE state = 'USED') AS used, count(*) FILTER (WHERE state = 'DISCARDED') AS discarded, count(*) FILTER (WHERE state = 'EXPIRED') AS expired FROM u`;
  return { interrupted: Number(interrupted[0].n), used: Number(follow[0].used), discarded: Number(follow[0].discarded), expired: Number(follow[0].expired) };
}
