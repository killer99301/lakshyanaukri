// ═══════════════════════════════════════════════════════════
// Discovery D3: whether automatic preparation may run, and its save/discard statements
// ═══════════════════════════════════════════════════════════
//
// Server only, and free of the importer's service (the service imports this, so it must not import back).
// Preparation runs only when DISCOVERY_PREPARE=on, its table matches the manifest in full, AND D2 lead linkage is
// ready (owner safeguard 5): a prepared import is always lead-originated, so a save must never silently lose its
// provenance.

import { sql } from "@/lib/db";
import { linkage } from "@/lib/cms/discovery/links";
import { preparationsSchemaShape } from "@/lib/cms/discovery/preparations-migration";

export const prepareSwitchedOn = (env: NodeJS.ProcessEnv = process.env) => env.DISCOVERY_PREPARE === "on";
let checked: { at: number; problems: string[]; longReading: boolean } | null = null;
const RECHECK_MS = 5 * 60_000;
export const resetPrepareCheck = () => { checked = null; };

/**
 * `longReading` (M3, owner decision 28 Nov 2026): the table has the M3 shape, so a long official notice can be read
 * across runs in a Smart intake reading job. On the M2 shape preparation runs as before and long notices are left for
 * the admin.
 */
export async function prepareState(env: NodeJS.ProcessEnv = process.env): Promise<{ state: "OFF" } | { state: "READY"; longReading: boolean } | { state: "UNAVAILABLE"; problems: string[] }> {
  if (!prepareSwitchedOn(env)) return { state: "OFF" };
  if (!checked || Date.now() - checked.at > RECHECK_MS) {
    let problems: string[];
    let longReading = false;
    try {
      const shape = await preparationsSchemaShape();
      problems = shape.shape ? [] : shape.problems;
      longReading = shape.shape === "M3";
    } catch (e) { problems = [`the schema could not be read: ${e instanceof Error ? e.message : String(e)}`]; }
    checked = { at: Date.now(), problems, longReading };
  }
  const own = checked.problems;
  const d2 = await linkage(env);
  const problems = [...own, ...(d2.state === "READY" ? [] : [d2.state === "OFF" ? "D2 lead linkage is switched off (DISCOVERY_LINKS)" : "D2 lead linkage is unavailable (its table is not as expected)"])];
  return problems.length ? { state: "UNAVAILABLE", problems } : { state: "READY", longReading: checked.longReading };
}

const event = (o: { by: string | null; to: string; reason: string; importId?: string }) =>
  JSON.stringify({ at: new Date().toISOString(), by: o.by, to: o.to, reason: o.reason, ...(o.importId ? { importId: o.importId } : {}) });

/** In the save's own transaction: the prepared import was saved by the admin. */
export function preparationUsedStatement(importId: string, adminId: string) {
  return sql`UPDATE discovery_lead_preparations SET state = 'USED', updated_at = now(),
      history = history || jsonb_build_array(${event({ by: adminId, to: "USED", reason: "saved in Smart intake", importId })}::jsonb)
    WHERE import_id = ${importId}::uuid AND state = 'READY'`;
}
/** In the discard's own transaction: the admin discarded the prepared import. */
export function preparationDiscardedStatement(importId: string) {
  return sql`UPDATE discovery_lead_preparations SET state = 'DISCARDED', updated_at = now(),
      history = history || jsonb_build_array(${event({ by: null, to: "DISCARDED", reason: "discarded in Smart intake", importId })}::jsonb)
    WHERE import_id = ${importId}::uuid AND state = 'READY'`;
}
