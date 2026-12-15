// State-wise search (owner-approved, 15 Dec 2026): a place and a qualification typed in the search box are matched
// on the job's own fields, never on the word appearing somewhere in its text. Made-up jobs; no database, no network.
//
//   npx tsx --tsconfig tsconfig.json tests/cms/state-search.test.ts

import { suite, test, assert } from "../intelligence/suite";
import {
  searchOpportunities, nationwideAlongside, closestJobs, searchSuggestion, readSearch, shownPlace, findJobs, stateCounts,
  getDefaultFilterState, jobsUrlState, jobsLinkCount,
} from "@/lib/filters";
import { ALL_INDIA_JOBS, ALL_PLACES, ALL_STATES, INDIAN_STATES, jobPlace, placeChoice, placeInSearch, stateKey } from "@/lib/places";
import type { Opportunity } from "@/types";

const NOW = new Date("2026-12-15T12:00:00");
const job = (slug: string, state: string, qualification: string, o: Record<string, unknown> = {}): Opportunity => ({
  type: "government", slug, state, qualification, title: slug, organizationName: "", organizationId: "", category: "government",
  shortDescription: "", application: { openDate: "2026-12-01", closeDate: "2099-12-31" }, ...o,
} as unknown as Opportunity);

const JOBS = [
  job("bihar-grad", "Bihar", "Graduate", { title: "Bihar Officer Recruitment 2026", organizationName: "Bihar Demo Commission", shortDescription: "Open to all Indian citizens. Age up to 37." }),
  job("bihar-12th", "Bihar", "12th Pass", { title: "Demo Teacher Recruitment 2026", organizationName: "Bihar Demo Board", shortDescription: "Bihar domicile required." }),
  job("up-constable", "Uttar Pradesh", "12th Pass", { title: "UP Police Constable Recruitment 2026", organizationName: "Uttar Pradesh Demo Police Board", category: "defence" }),
  job("up-grad", "Uttar Pradesh", "Graduate", { title: "Demo Lower Services 2026", organizationName: "Uttar Pradesh Demo Commission" }),
  job("goa-clerk", "Goa", "10th Pass", { title: "Goa Clerk Recruitment 2026", shortDescription: "Age up to 45. Graduate posts too." }),
  job("jk-bank", "Jammu and Kashmir", "Graduate", { title: "J&K Demo Bank Apprentice 2026", organizationName: "J&K Demo Bank", category: "banking" }),
  job("delhi-court", "Delhi", "10th Pass", { title: "Demo District Courts Exam 2026" }),
  job("mumbai-plant", "Maharashtra (Mumbai, Thal)", "10th Pass", { title: "Demo Plant Technician 2026" }),
  job("ssc-cgl", "All India", "Graduate", { title: "SSC CGL Combined Graduate Level Examination 2026", organizationName: "Staff Selection Commission", shortDescription: "Candidates from Bihar can apply. Age up to 32.", category: "ssc" }),
  job("rrb-ug", "All India", "12th Pass", { title: "RRB NTPC Undergraduate Level Recruitment 2026", organizationName: "Railway Recruitment Boards", shortDescription: "Not for graduate posts.", category: "railway" }),
  job("bank-mh", "All India", "Graduate", { title: "Bank of Maharashtra Officer Recruitment 2026", organizationName: "Bank of Maharashtra", category: "banking" }),
  job("sbi", "Mumbai / All India", "Post Graduate", { title: "SBI Specialist Officer 2026", organizationName: "State Bank of India", category: "banking" }),
  job("blank-bihar", "", "", { title: "Demo Food Officer 2026", organizationName: "Bihar Demo Technical Commission" }),
  job("blank-delhi", "", "Graduate", { title: "Delhi University Non-Teaching 2026", organizationName: "University of Delhi" }),
];
const NONE = getDefaultFilterState();
const list = (q: string, place = ALL_STATES, filters = NONE) => searchOpportunities(JOBS, q, place, filters, "latest", NOW).map((o) => o.slug).sort();
const apart = (q: string, place = ALL_STATES, filters = NONE) => nationwideAlongside(JOBS, q, place, filters, "latest", NOW).map((o) => o.slug).sort();
const BIHAR = ["bihar-12th", "bihar-grad"], UP = ["up-constable", "up-grad"], NATION = ["bank-mh", "rrb-ug", "sbi", "ssc-cgl"];

suite("The owner's rules");
test("ST01 Bihar Jobs: Bihar's own jobs only, however it is asked", () => {
  for (const q of ["Bihar Jobs", "bihar", "jobs in Bihar", "BIHAR state jobs", "Bihar govt jobs", "bihar sarkari naukri", "all bihar jobs", "latest Bihar recruitment"]) assert.deepEqual(list(q), BIHAR, q);
  assert.deepEqual(list("", "Bihar"), BIHAR, "picked");
  assert.ok(!list("Bihar Jobs").includes("ssc-cgl"), "a nationwide exam is not a Bihar job because Biharis can apply");
});
test("ST02 All India Jobs: nationwide recruitments only", () => {
  for (const q of ["All India Jobs", "all india", "pan india jobs", "nationwide jobs"]) assert.deepEqual(list(q), NATION, q);
  assert.deepEqual(list("", ALL_INDIA_JOBS), NATION, "picked");
});
test("ST03 All States: every recruitment, a job with no place included", () => {
  assert.equal(list("").length, JOBS.length);
  assert.equal(list("all states jobs").length, JOBS.length);
});
test("ST04 Graduate Jobs: the qualification field, not the word", () => {
  const graduates = JOBS.filter((o) => o.qualification === "Graduate").map((o) => o.slug).sort();
  for (const q of ["Graduate Jobs", "graduate", "graduation pass jobs", "degree jobs", "graduate level jobs"]) assert.deepEqual(list(q), graduates, q);
  assert.ok(!list("Graduate Jobs").includes("goa-clerk") && !list("Graduate Jobs").includes("rrb-ug"), "both only mention the word");
  assert.deepEqual(list("post graduate jobs"), ["sbi"]);
  assert.deepEqual(list("pg jobs"), ["sbi"]);
  assert.deepEqual(list("12th pass jobs"), ["bihar-12th", "rrb-ug", "up-constable"]);
  assert.deepEqual(list("10+2 jobs"), list("12th pass jobs"));
  assert.deepEqual(list("10th pass jobs"), ["delhi-court", "goa-clerk", "mumbai-plant"]);
});
test("ST05 Bihar Graduate Jobs: both, in any order", () => {
  for (const q of ["Bihar graduate jobs", "graduate jobs in bihar", "graduate Bihar"]) assert.deepEqual(list(q), ["bihar-grad"], q);
  assert.deepEqual(list("graduate jobs", "Bihar"), ["bihar-grad"], "typed with a picked state");
  assert.deepEqual(list("", "Bihar", { ...NONE, qualifications: ["Graduate"] }), ["bihar-grad"], "both picked");
  assert.deepEqual(list("All India graduate jobs"), ["bank-mh", "ssc-cgl"]);
});
test("ST06 a job with no place is never All India, nor any state; it stays under All States and its own name", () => {
  assert.equal(jobPlace("").kind, "unknown");
  assert.equal(jobPlace(undefined).kind, "unknown");
  assert.equal(jobPlace("Mumbai").kind, "unknown", "not guessed from a city");
  assert.ok(!list("All India jobs").some((s) => s.startsWith("blank")));
  for (const place of ALL_PLACES) assert.ok(!list("", place).some((s) => s.startsWith("blank")), place);
  assert.ok(list("food officer").includes("blank-bihar"));
  assert.equal(stateCounts(JOBS).unknown, 2);
  assert.equal(stateCounts(JOBS).nationwide, 4);
});
test("ST07 who may apply does not move a job: a Bihar body open to all India is only under Bihar", () => {
  assert.ok(list("Bihar jobs").includes("bihar-grad"));
  assert.ok(!list("All India jobs").includes("bihar-grad"));
});

suite("Every state, union territory and short form");
test("ST08 each of the 36 finds its own job, typed or picked, and nothing else", () => {
  const each = ALL_PLACES.map((p) => job(stateKey(p), p, "Graduate", { shortDescription: "age up to 40", title: "Demo post" }));
  const others = [job("nation", "All India", "Graduate"), job("blank", "", "Graduate")];
  assert.equal(ALL_PLACES.length, 36);
  assert.equal(INDIAN_STATES.length, 28);
  for (const p of ALL_PLACES) {
    for (const q of [`${p} jobs`, `jobs in ${p}`, `${p.toUpperCase()} graduate jobs`, p.replace(/&/g, "and")]) {
      assert.deepEqual(searchOpportunities([...each, ...others], q, ALL_STATES, NONE, "latest", NOW).map((o) => o.slug), [stateKey(p)], q);
    }
    assert.deepEqual(searchOpportunities([...each, ...others], "", p, NONE, "latest", NOW).map((o) => o.slug), [stateKey(p)], `picked ${p}`);
    assert.deepEqual(jobPlace(p), { kind: "states", keys: [stateKey(p)] });
  }
});
const SHORT: Record<string, string> = {
  UP: "Uttar Pradesh", MP: "Madhya Pradesh", AP: "Andhra Pradesh", HP: "Himachal Pradesh", UK: "Uttarakhand", TN: "Tamil Nadu",
  WB: "West Bengal", CG: "Chhattisgarh", JK: "Jammu & Kashmir", "J&K": "Jammu & Kashmir", "J & K": "Jammu & Kashmir", "J K": "Jammu & Kashmir",
  NCR: "Delhi NCR", Delhi: "Delhi NCR", "New Delhi": "Delhi NCR", Andhra: "Andhra Pradesh", Himachal: "Himachal Pradesh", Arunachal: "Arunachal Pradesh",
  Orissa: "Odisha", Pondicherry: "Puducherry", Uttaranchal: "Uttarakhand", Jammu: "Jammu & Kashmir", Kashmir: "Jammu & Kashmir", Andaman: "Andaman & Nicobar Islands",
};
const CODES: Record<string, string> = {
  AR: "Arunachal Pradesh", BR: "Bihar", GA: "Goa", GJ: "Gujarat", JH: "Jharkhand", KA: "Karnataka", KL: "Kerala", MH: "Maharashtra",
  MN: "Manipur", MZ: "Mizoram", NL: "Nagaland", OD: "Odisha", PB: "Punjab", RJ: "Rajasthan", SK: "Sikkim", TS: "Telangana", TG: "Telangana",
  TR: "Tripura", CH: "Chandigarh", DL: "Delhi NCR", PY: "Puducherry",
};
test("ST09 short forms and other names mean the state, alone or with other words", () => {
  for (const [short, place] of Object.entries(SHORT)) {
    assert.equal(readSearch(`${short} Jobs`, []).place, place, short);
    assert.equal(readSearch(`${short.toLowerCase()} police`, []).place, place, `${short} police`);
    assert.equal(readSearch(`${short} graduate jobs`, []).qualification, "Graduate", short);
  }
});
test("ST10 vehicle-style codes mean the state only when nothing else is asked", () => {
  for (const [code, place] of Object.entries(CODES)) {
    assert.equal(readSearch(`${code} jobs`, []).place, place, code);
    assert.equal(readSearch(`${code} 12th pass jobs`, []).place, place, code);
    assert.equal(readSearch(`${code} engineer`, []).place, null, `${code} engineer`);
  }
  for (const word of ["HR jobs", "ML jobs", "AS jobs", "AN officer"]) assert.equal(readSearch(word, []).place, null, word);
});
test("ST11 UP is Uttar Pradesh; the word up in \"age up to 45\" is not", () => {
  for (const q of ["UP Jobs", "up jobs", "Uttar Pradesh Jobs", "U.P. jobs", "U. P. jobs"]) assert.deepEqual(list(q), UP, q);
  assert.deepEqual(list("", "Uttar Pradesh"), UP);
  assert.deepEqual(list("UP police"), ["up-constable"]);
  assert.equal(placeInSearch("age up to 45"), null);
});

suite("Nothing for a state");
test("ST12 Rajasthan: no jobs, not the nationwide ones; those are offered apart", () => {
  for (const q of ["Rajasthan Jobs", "Rajasthan police"]) assert.deepEqual(list(q), [], q);
  assert.deepEqual(list("", "Rajasthan"), []);
  assert.deepEqual(apart("", "Rajasthan"), NATION);
  assert.deepEqual(apart("Rajasthan graduate jobs"), ["bank-mh", "ssc-cgl"]);
});
test("ST13 the closest matches stay in the state asked for", () => {
  const close = (q: string) => closestJobs(JOBS, q, ALL_STATES, NONE, "latest", NOW).map((o) => o.slug);
  assert.deepEqual(close("Rajasthan police constable"), [], "never Uttar Pradesh's police");
  assert.deepEqual(close("UP police inspector"), ["up-constable"]);
});
test("ST14 All India jobs are listed apart only while one state is shown", () => {
  assert.deepEqual(apart("", "Bihar"), NATION);
  assert.deepEqual(apart("Bihar Jobs"), NATION);
  assert.deepEqual(apart("", ALL_STATES), []);
  assert.deepEqual(apart("", ALL_INDIA_JOBS), []);
  assert.deepEqual(apart("ssc cgl"), []);
});

suite("Names that contain a place");
test("ST15 a body's name is not a place, and its job is found", () => {
  assert.deepEqual(list("Bank of Maharashtra"), ["bank-mh"]);
  assert.deepEqual(list("Maharashtra jobs"), ["mumbai-plant"]);
  assert.deepEqual(list("Delhi University"), ["blank-delhi"]);
  assert.deepEqual(list("State Bank of India"), ["sbi"]);
  assert.deepEqual(list("J&K Demo Bank"), ["jk-bank"]);
  assert.equal(placeInSearch("All India Institute of Medical Sciences"), null);
});
test("ST16 searches that name no place or qualification work as before", () => {
  assert.deepEqual(list("SSC CGL"), ["ssc-cgl"]);
  assert.deepEqual(list("rrb ntcp"), ["rrb-ug"]);
  assert.deepEqual(list("constable"), ["up-constable"]);
  assert.equal(readSearch("under graduate posts", []).qualification, null);
  assert.equal(readSearch("ITI Limited", []).qualification, null);
  assert.equal(readSearch("rrb ntpc undergraduate", []).qualification, null);
});

suite("One place setting, and links");
test("ST17 the place typed is the place shown; it wins over the one picked", () => {
  assert.equal(shownPlace("Bihar Jobs", "Uttar Pradesh", JOBS), "Bihar");
  assert.deepEqual(list("Bihar Jobs", "Uttar Pradesh"), BIHAR);
  assert.equal(shownPlace("police", "Uttar Pradesh", JOBS), "Uttar Pradesh");
  assert.equal(shownPlace("", "All India", JOBS), ALL_STATES);
  assert.equal(readSearch("Bihar police", JOBS).withoutPlace, "police", "what stays when another place is picked");
});
test("ST18 older links keep working: location=Bihar, location=All India", () => {
  const at = (s: string) => jobsUrlState(new URLSearchParams(s)).location;
  assert.equal(at("location=Bihar"), "Bihar");
  assert.equal(at("location=All%20India"), ALL_STATES);
  assert.equal(at(""), ALL_STATES);
  assert.equal(at("location=Uttar%20Pradesh"), "Uttar Pradesh");
  assert.equal(at("location=Jammu%20and%20Kashmir"), "Jammu & Kashmir");
  assert.equal(at("state=Bihar"), "Bihar");
  assert.equal(at("location=All%20India%20jobs"), ALL_INDIA_JOBS);
  assert.equal(jobsLinkCount(JOBS, "/jobs?location=Bihar", NOW), 2);
  assert.equal(jobsLinkCount(JOBS, "/jobs?location=All%20India", NOW), JOBS.length);
});
test("ST19 the saved place is read as written", () => {
  assert.equal(jobPlace("New Delhi / All India").kind, "nationwide");
  assert.deepEqual(jobPlace("Maharashtra (Mumbai, Thal)"), { kind: "states", keys: ["maharashtra"] });
  assert.deepEqual(jobPlace("Delhi, Haryana"), { kind: "states", keys: ["haryana", "delhi"] });
  assert.equal(placeChoice("delhi"), "Delhi NCR");
});
test("ST20 a misspelt word beside a place is respelled; the place is kept", () => {
  assert.equal(searchSuggestion(JOBS, "UP constabel polise"), null, "one letter off is found without help");
  assert.equal(searchSuggestion(JOBS, "UP konstabl"), "Uttar Pradesh constable");
  assert.ok(findJobs(JOBS, "Uttar Pradesh constable").length === 1);
});
