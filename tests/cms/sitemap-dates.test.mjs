// Sitemap dates are real or absent (29 Dec 2026).
//   node tests/cms/sitemap-dates.test.mjs
// Runs the real src/app/sitemap.ts; only the job query is replaced by a stand-in, so no database is read.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = fileURLToPath(new URL("../../", import.meta.url)).replace(/\\/g, "/");
const dir = mkdtempSync(join(tmpdir(), "sitemap-dates-")).replace(/\\/g, "/");
writeFileSync(dir + "/repository.mjs", "export const getAllVerifiedOpportunitiesWithCMS = async () => globalThis.__jobs;");
const jiti = createJiti(import.meta.url, { alias: { "@/lib/repository": dir + "/repository.mjs", "@": root + "src" }, fsCache: false });
const sitemap = await jiti.import(root + "src/app/sitemap.ts", { default: true });

const build = (jobs) => { globalThis.__jobs = jobs; return sitemap(); };
const job = (slug, pageUpdatedAt, lastVerifiedAt) => ({ slug, provenance: { pageUpdatedAt, lastVerifiedAt } });
const at = (list, path) => list.find((e) => new URL(e.url).pathname === path);
const iso = (d) => d?.toISOString();
const NEW = "2026-12-29T15:32:07.299Z", OLD = "2026-10-12T00:00:00.000Z";
let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log("PASS", name); } catch (e) { failed++; console.log("FAIL", name, "\n    ", e.message); } };

await test("SD01 a job carries its own publish time, or no date when none is known", async () => {
  const list = await build([job("a", NEW), job("b", undefined, OLD), job("c")]);
  assert.equal(iso(at(list, "/jobs/a").lastModified), NEW);
  assert.equal(iso(at(list, "/jobs/b").lastModified), OLD);
  assert.equal("lastModified" in at(list, "/jobs/c"), false);
});
await test("SD02 home, job list and updates carry the newest job's time", async () => {
  const list = await build([job("b", undefined, OLD), job("a", NEW), job("c")]);
  for (const p of ["/", "/jobs", "/updates"]) assert.equal(iso(at(list, p).lastModified), NEW, p);
});
await test("SD03 the other fixed pages have no date, except the two that print one", async () => {
  const list = (await build([job("a", NEW)])).filter((e) => !/\/jobs\/./.test(e.url));
  assert.equal(list.length, 16);
  assert.deepEqual(list.filter((e) => e.lastModified).map((e) => new URL(e.url).pathname).sort(), ["/", "/jobs", "/privacy", "/terms", "/updates"]);
});
await test("SD04 the privacy and terms dates match what the pages print", async () => {
  const list = await build([]);
  for (const p of ["privacy", "terms"]) {
    const printed = /Last updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(readFileSync(`${root}src/app/(main)/${p}/page.tsx`, "utf8"))[1];
    assert.equal(iso(at(list, `/${p}`).lastModified), new Date(`${printed} UTC`).toISOString(), p);
  }
});
await test("SD05 without jobs the job pages' dates are absent, and two builds are identical", async () => {
  for (const p of ["/", "/jobs", "/updates"]) assert.equal(at(await build([]), p).lastModified, undefined, p);
  assert.equal(JSON.stringify(await build([job("a", NEW)])), JSON.stringify(await build([job("a", NEW)])));
});
rmSync(dir, { recursive: true });
process.exit(failed ? 1 : 0);
