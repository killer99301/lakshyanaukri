// ═══════════════════════════════════════════════════════════
// Discovery D2: install and check the lead links table
// ═══════════════════════════════════════════════════════════
//
// Server only. Used by scripts/cms-add-discovery-links.ts and by the app, which
// enables linkage only when the whole schema matches the manifest. The install
// runs as ONE transaction (all or nothing) and is safe to re-run. It never
// drops or changes anything: rolling back is switching linkage off.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "@/lib/db";
import { splitSqlStatements } from "@/lib/cms/importer/sql-split";
import { linksProblems, type LinksSchemaSnapshot } from "@/lib/cms/discovery/links-manifest";

/** What the database holds for the links table: columns, constraints and indexes. */
export async function inspectLinks(): Promise<LinksSchemaSnapshot> {
  const columns = await sql`
    SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'discovery_lead_links'`;
  const constraints = await sql`
    SELECT conname AS name, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = to_regclass('public.discovery_lead_links')`;
  const indexes = await sql`SELECT indexname AS name, indexdef AS def FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'discovery_lead_links'`;
  return {
    columns: columns.map((c) => ({ name: String(c.column_name), type: String(c.data_type), nullable: c.is_nullable === "YES", default: c.column_default == null ? null : String(c.column_default) })),
    constraints: constraints.map((c) => ({ name: String(c.name), def: String(c.def) })),
    indexes: indexes.map((i) => ({ name: String(i.name), def: String(i.def) })),
  };
}

export async function linksSchemaProblems(): Promise<string[]> {
  return linksProblems(await inspectLinks());
}

/** Installs the table in one transaction, then checks the result in full. */
export async function installLinks(): Promise<{ statements: number; problems: string[] }> {
  const statements = splitSqlStatements(readFileSync(join(process.cwd(), "src/lib/cms/discovery/links-schema.sql"), "utf8"));
  await sql.transaction(statements.map((s) => sql.query(s)));
  return { statements: statements.length, problems: await linksSchemaProblems() };
}
