// Permanent redirects in next.config.ts
//   npx tsx --tsconfig tsconfig.json tests/cms/redirects.test.ts
import { suite, test, assert } from "../intelligence/suite";
import nextConfig from "../../next.config";

const OLD = "/jobs/uppsc-upsssc-inter-level-recruitment-2026";
const NEW = "/jobs/upsssc-inter-level-combined-lower-subordinate-services-2026";

suite("Redirects");

test("RD01 the shared duplicate UPSSSC address goes permanently to the corrected job, matching that address only", async () => {
  const all = await nextConfig.redirects!();
  const hits = all.filter((r) => r.source === OLD);
  assert.equal(hits.length, 1);
  const r = hits[0] as { source: string; destination: string; permanent?: boolean; has?: unknown; missing?: unknown; statusCode?: number };
  assert.equal(r.destination, NEW);
  assert.equal(r.permanent, true);
  assert.equal(r.statusCode, undefined);
  assert.equal(r.has, undefined);
  assert.equal(r.missing, undefined);
  // An exact path: no parameters, wildcards or regex characters.
  assert.equal(/[:*+?(){}]/.test(r.source), false);
});

test("RD02 the job-list redirects stay; no redirect starts from a destination (no loops)", async () => {
  const all = await nextConfig.redirects!();
  const find = (s: string) => all.find((r) => r.source === s);
  assert.equal(find("/jobs/page")?.destination, "/jobs");
  assert.equal(find("/jobs/page/1")?.destination, "/jobs");
  const sources = new Set(all.map((r) => r.source));
  for (const r of all) assert.equal(sources.has(r.destination), false, `${r.destination} is also a source`);
  assert.equal(all.length, 6);
});

test("RD03 the three shared addresses that named UPSC go permanently to the correct jobs, matching those addresses only", async () => {
  const all = await nextConfig.redirects!();
  for (const [from, to] of [
    ["/jobs/upsc-appsc-group-1-notification-2026", "/jobs/appsc-group-1-recruitment-2026"],
    ["/jobs/upsc-irel-tradesman-trainee-recruitment-2026", "/jobs/irel-tradesman-trainee-recruitment-2026"],
    ["/jobs/upsc-exim-bank-business-development-officer-recruitment-2026", "/jobs/exim-bank-business-development-officer-recruitment-2026"],
  ]) {
    const hits = all.filter((r) => r.source === from);
    assert.equal(hits.length, 1, from);
    assert.equal(hits[0].destination, to);
    assert.equal((hits[0] as { permanent?: boolean }).permanent, true);
    assert.equal(/[:*+?(){}]/.test(from), false);
  }
});
