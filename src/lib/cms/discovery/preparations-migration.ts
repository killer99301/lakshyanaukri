// ═══════════════════════════════════════════════════════════
// Discovery D3: install and check the preparations table
// ═══════════════════════════════════════════════════════════
//
// Server only. Used by scripts/cms-add-discovery-preparations.ts and by the
// app, which runs preparations only when the whole schema matches the
// manifest. The install runs as ONE transaction (all or nothing) and is safe
// to re-run. It never drops or changes anything: rolling back is switching
// DISCOVERY_PREPARE off.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "@/lib/db";
import { splitSqlStatements } from "@/lib/cms/importer/sql-split";
import { M3_MANIFEST, preparationsProblems, preparationsShape, type SchemaSnapshot } from "@/lib/cms/discovery/preparations-manifest";

export async function inspectPreparations(): Promise<SchemaSnapshot> {
  const columns = await sql`
    SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'discovery_lead_preparations'`;
  const constraints = await sql`
    SELECT conname AS name, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = to_regclass('public.discovery_lead_preparations')`;
  const indexes = await sql`SELECT indexname AS name, indexdef AS def FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'discovery_lead_preparations'`;
  return {
    columns: columns.map((c) => ({ name: String(c.column_name), type: String(c.data_type), nullable: c.is_nullable === "YES", default: c.column_default == null ? null : String(c.column_default) })),
    constraints: constraints.map((c) => ({ name: String(c.name), def: String(c.def) })),
    indexes: indexes.map((i) => ({ name: String(i.name), def: String(i.def) })),
  };
}

/** Differences from the approved shapes: none when the table is exactly M2 or exactly M3 (M3 only adds to M2). */
export async function preparationsSchemaProblems(): Promise<string[]> {
  const shape = preparationsShape(await inspectPreparations());
  return shape.shape ? [] : preparationsProblems(await inspectPreparations());
}

/** The table's approved shape: "M3" (long official notices can be read), "M2", or null with every difference from M3. */
export async function preparationsSchemaShape(): Promise<ReturnType<typeof preparationsShape>> {
  return preparationsShape(await inspectPreparations());
}

/** Every difference from the M3 shape; empty when M3 is exactly in place. */
export async function m3Problems(): Promise<string[]> {
  return preparationsProblems(await inspectPreparations(), M3_MANIFEST);
}

const statementsOf = (file: string) => splitSqlStatements(readFileSync(join(process.cwd(), "src/lib/cms/discovery", file), "utf8"));

/**
 * M3 (owner decision 28 Nov 2026): upgrades an exactly-M2 table in one transaction; an M3 table is left alone; any
 * other shape is refused, changing nothing.
 */
export async function upgradeToM3(): Promise<{ ran: number; already: boolean; refused?: string; problems: string[] }> {
  const shape = await preparationsSchemaShape();
  if (shape.shape === "M3") return { ran: 0, already: true, problems: [] };
  if (shape.shape !== "M2") return { ran: 0, already: false, refused: "the table is neither the M2 nor the M3 shape, so nothing was changed", problems: await m3Problems() };
  const statements = statementsOf("preparations-m3.sql");
  await sql.transaction(statements.map((st) => sql.query(st)));
  return { ran: statements.length, already: false, problems: await m3Problems() };
}

/** Back to M2 in one transaction, refused while any row needs M3 (reading, needs review, a reading job, over 8 requests). */
export async function rollbackM3(): Promise<{ ran: number; refused?: string; problems: string[] }> {
  if ((await preparationsSchemaShape()).shape !== "M3") return { ran: 0, refused: "the table is not the M3 shape, so nothing was changed", problems: [] };
  const busy = await sql`SELECT count(*)::int AS n FROM discovery_lead_preparations
    WHERE state = 'READING' OR reason_code = 'NEEDS_REVIEW' OR import_job_id IS NOT NULL OR ai_requests > 8 OR ai_request_limit <> 8`;
  if (Number(busy[0].n) > 0) return { ran: 0, refused: `${busy[0].n} preparation(s) use what M3 adds; finish or clear them first`, problems: [] };
  const statements = statementsOf("preparations-m3-rollback.sql");
  await sql.transaction(statements.map((st) => sql.query(st)));
  return { ran: statements.length, problems: preparationsProblems(await inspectPreparations()) };
}

/** Installs the table in one transaction, then checks the result in full. */
export async function installPreparations(): Promise<{ statements: number; problems: string[] }> {
  const statements = splitSqlStatements(readFileSync(join(process.cwd(), "src/lib/cms/discovery/preparations-schema.sql"), "utf8"));
  await sql.transaction(statements.map((s) => sql.query(s)));
  return { statements: statements.length, problems: await preparationsSchemaProblems() };
}
