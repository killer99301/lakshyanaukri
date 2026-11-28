#!/usr/bin/env node
// M3: upgrades the discovery preparations table so long official notices can be read across runs (owner decision,
// 28 Nov 2026). See src/lib/cms/discovery/preparations-m3.sql.
//
// RUN ONLY WITH THE OWNER'S EXPLICIT APPROVAL, and only after a Neon recovery point has been recorded. Rehearsed on
// the local test stack (tests/local-stack/r4-s3-long-notices.test.ts), never here.
//
// One transaction: either every change is made or none. Only an exactly-M2 table is upgraded; an M3 table is left
// alone (safe to re-run); any other shape is refused and nothing changes.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/cms-upgrade-discovery-preparations-m3.ts [--check | --rollback]
//
// --check     reports only: exit 0 when the table is exactly the M3 shape, 1 otherwise.
// --rollback  back to M2, refused (exit 1) while any row is READING, has NEEDS_REVIEW, references a reading job, or has
//             used more than 8 requests.
import { m3Problems, preparationsSchemaShape, rollbackM3, upgradeToM3 } from "@/lib/cms/discovery/preparations-migration";

async function main() {
  const check = process.argv.includes("--check");
  const rollback = process.argv.includes("--rollback");
  const shape = await preparationsSchemaShape();
  console.log(`Before: ${shape.shape ? `the table is exactly the ${shape.shape} shape.` : `neither M2 nor M3; ${shape.problems.length} difference(s) from M3:\n  - ${shape.problems.join("\n  - ")}`}`);
  // Exit codes are set and the process ends on its own (process.exit() while the driver's connections close aborts
  // Node on Windows, hiding the real result).
  if (check) { process.exitCode = shape.shape === "M3" ? 0 : 1; return; }
  if (rollback) {
    const r = await rollbackM3();
    if (r.refused) { console.error(`❌ Rollback refused: ${r.refused}.`); process.exitCode = 1; return; }
    console.log(`Ran ${r.ran} statements in one transaction.`);
    if (r.problems.length) { console.error(`❌ After: ${r.problems.length} difference(s) from M2:\n  - ${r.problems.join("\n  - ")}`); process.exitCode = 1; return; }
    console.log("✅ After: the table is exactly the M2 shape again. Long official notices are not read automatically.");
    process.exitCode = 0;
    return;
  }
  const r = await upgradeToM3();
  if (r.refused) { console.error(`❌ Refused: ${r.refused}.`); process.exitCode = 1; return; }
  if (r.already) { console.log("✅ Already the M3 shape: nothing to do."); process.exitCode = 0; return; }
  console.log(`Ran ${r.ran} statements in one transaction.`);
  const after = r.problems.length ? r.problems : await m3Problems();
  if (after.length) { console.error(`❌ After: ${after.length} difference(s) from M3:\n  - ${after.join("\n  - ")}\nLook at the table before preparing anything.`); process.exitCode = 1; return; }
  console.log("✅ After: the table is exactly the M3 shape. Long official notices can be read once preparation is on.");
  process.exitCode = 0;
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
