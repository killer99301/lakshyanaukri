#!/usr/bin/env node
// Adds the discovery lead links table (D2, owner-approved design revision 2, 21 Nov 2026).
//
// RUN ONLY WITH THE OWNER'S EXPLICIT APPROVAL, and only after a Neon recovery
// point has been recorded. Local rehearsal runs on the PGlite test stack
// (tests/local-stack/d2-links-migration.test.ts), never here.
//
// Additive only: one new table, three indexes. No existing table, row or
// index is changed. The whole file runs as ONE transaction: either every
// object is created or none is. Safe to re-run. Linkage stays off until
// DISCOVERY_LINKS=on is set separately, after --check passes.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/cms-add-discovery-links.ts
//
// --check only reports, changing nothing: every column (type, nullability,
// default), constraint and index is compared with links-manifest.ts. Exit code
// 0 when the table is exactly as expected, 1 otherwise.
import { installLinks, linksSchemaProblems } from "@/lib/cms/discovery/links-migration";

async function main() {
  const checkOnly = process.argv.includes("--check");
  const before = await linksSchemaProblems();
  console.log(before.length === 0 ? "Before: the lead links table is exactly as expected." : `Before: ${before.length} difference(s):\n  - ${before.join("\n  - ")}`);
  // Exit codes are set and the process ends on its own: calling process.exit() while the driver's HTTP
  // connections are still closing aborts Node on Windows (UV_HANDLE_CLOSING, exit 127), hiding the real result.
  if (checkOnly) { process.exitCode = before.length === 0 ? 0 : 1; return; }
  const { statements, problems } = await installLinks();
  console.log(`Ran ${statements} statements in one transaction.`);
  if (problems.length > 0) {
    console.error(`❌ After: ${problems.length} difference(s):\n  - ${problems.join("\n  - ")}\nLeave DISCOVERY_LINKS off; look at the table first.`);
    process.exitCode = 1;
    return;
  }
  console.log("✅ After: the lead links table is exactly as expected. Linkage is still off until DISCOVERY_LINKS=on.");
  process.exitCode = 0;
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
