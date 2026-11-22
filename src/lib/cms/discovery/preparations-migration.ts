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
import { preparationsProblems, type SchemaSnapshot } from "@/lib/cms/discovery/preparations-manifest";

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

export async function preparationsSchemaProblems(): Promise<string[]> {
  return preparationsProblems(await inspectPreparations());
}

/** Installs the table in one transaction, then checks the result in full. */
export async function installPreparations(): Promise<{ statements: number; problems: string[] }> {
  const statements = splitSqlStatements(readFileSync(join(process.cwd(), "src/lib/cms/discovery/preparations-schema.sql"), "utf8"));
  await sql.transaction(statements.map((s) => sql.query(s)));
  return { statements: statements.length, problems: await preparationsSchemaProblems() };
}
