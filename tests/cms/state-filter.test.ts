// Choosing a state on the jobs page
//   npx tsx --tsconfig tsconfig.json tests/cms/state-filter.test.ts
import { suite, test, assert } from "../intelligence/suite";
import type { Opportunity } from "@/types";
import { applyLocationFilter, isNationwide, stateChoiceLine, stateCounts, stateKey } from "@/lib/filters";

const job = (slug: string, state: string) => ({ slug, state }) as unknown as Opportunity;
const JOBS = [job("jkssb", "Jammu and Kashmir"), job("dsssb", "Delhi"), job("bpsc", "Bihar"), job("btsc", "Bihar"), job("rrb", "All India"), job("ssc", "Pan India")];
const slugs = (loc: string) => applyLocationFilter(JOBS, loc).map((j) => j.slug).sort();

suite("State filter");

test("SF01 the picker's spelling finds the job's spelling", () => {
  assert.equal(stateKey("Jammu & Kashmir"), stateKey("Jammu and Kashmir"));
  assert.equal(stateKey("Delhi NCR"), stateKey("Delhi"));
  assert.equal(stateKey("NCT of Delhi"), stateKey("Delhi"));
  assert.notEqual(stateKey("Bihar"), stateKey("Delhi"));
});

// Changed on purpose, 15 Dec 2026 (owner): a state used to show the nationwide jobs as well.
test("SF02 a chosen state shows its own jobs only; nationwide is a choice of its own; All States shows everything", () => {
  assert.deepEqual(slugs("Jammu & Kashmir"), ["jkssb"]);
  assert.deepEqual(slugs("Delhi NCR"), ["dsssb"]);
  assert.deepEqual(slugs("Bihar"), ["bpsc", "btsc"]);
  assert.deepEqual(slugs("Kerala"), []);
  assert.deepEqual(slugs("All India jobs"), ["rrb", "ssc"]);
  assert.equal(slugs("All States").length, 6);
  assert.equal(slugs("").length, 6);
  assert.equal(slugs("All India").length, 6, "older links say All India for every state");
});

test("SF03 counts per state, nationwide jobs counted apart", () => {
  const { byState, nationwide } = stateCounts(JOBS);
  assert.equal(byState.get(stateKey("Bihar")), 2);
  assert.equal(byState.get(stateKey("Jammu & Kashmir")), 1);
  assert.equal(nationwide, 2);
  assert.equal(isNationwide("All India"), true);
  assert.equal(isNationwide("pan-india"), true);
  assert.equal(isNationwide("Bihar"), false);
});

test("SF04 a picked state explains its results: its own number, never the nationwide ones added", () => {
  assert.equal(stateChoiceLine("Bihar", 3, 21), "3 Bihar jobs. All India jobs are listed separately.");
  assert.equal(stateChoiceLine("Goa", 1, 1), "1 Goa job. All India jobs are listed separately.");
  assert.equal(stateChoiceLine("Goa", 0, 21), "No Goa jobs right now. All India jobs are listed separately.");
  assert.equal(stateChoiceLine("Bihar", 3, 0), "3 Bihar jobs.");
});
