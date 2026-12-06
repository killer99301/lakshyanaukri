// ═══════════════════════════════════════════════════════════
// "Check your age": a category relaxation printed without its number of years
// ═══════════════════════════════════════════════════════════
//
// Pure — no DB, no HTTP. Owner-authorised fix (6 Dec 2026): when a visitor is
// over the standard limit and the only relaxation printed for their category
// has no number of years, the answer is "cannot be determined automatically",
// never a definite "over the limit", and no number of years is ever assumed.
//
//  RU01  UPSSSC Inter Level style (18–40 on 1 Jul 2026; SC/ST relaxation without years)
//  RU02  numeric relaxations and normal limits are unchanged
//  RU03  disability rows without years follow the same disability rule
//  RU04  rows that say there is none, give 0 years, or are for other grounds stay definite
//  RU05  date-of-birth windows: the same rule on the earliest date
//  RU06  an upper age printed for the category, with a relaxation without years: not a definite "over" (RU06 correction)
//  RU07  the "Which jobs can I apply for?" finder says "check", not "not eligible"
//  RU08  the wording names no number and points to the rules
//
//   npx tsx --tsconfig tsconfig.json tests/cms/age-relaxation-unknown.test.ts
// ═══════════════════════════════════════════════════════════

import { suite, test, assert } from "../intelligence/suite";
import type { AgeLimit } from "@/types";
import { checkAge, findRelaxation, findUnquantifiedRelaxation, limitForPost } from "@/lib/eligibility";
import { ageFor } from "@/lib/eligibility-finder";
import { unknownRelaxationText } from "@/components/jobs/EligibilityChecker";
import { readFileSync } from "node:fs";

// Shaped like the public UPSSSC notice (Advt 26-Exam/2026): 18–40 on 1 July 2026, Farm Clerk 21–30, a relaxation
// for SC, ST and other notified categories whose years the notice does not print, and rows for other grounds.
const SC_ST_UNKNOWN = { category: "SC, ST and other categories notified by the UP Government", text: "— upper age limit raised by the years the UP Government sets (the notice does not print the years)" };
const UPSSSC: AgeLimit = {
  min: 18,
  max: 40,
  asOf: "2026-07-01",
  relaxation: [
    SC_ST_UNKNOWN,
    { category: "Employees serving under the UP Government", years: 5 },
    { category: "Chief Minister Fellowship researchers", text: "— relaxation as per the UP rules of 2026 (years not printed in the notice)" },
  ],
  postWise: [
    { post: "Sales Agent", min: 18, max: 40 },
    { post: "Farm Clerk", min: 21, max: 30 },
    { post: "Cooperative Agriculture Supervisor", min: 18, max: 40, relaxations: [{ category: "Already in government service or UP Cooperative Union service", years: 5 }] },
  ],
};
const post = (name: string) => limitForPost(UPSSSC, UPSSSC.postWise!.find((p) => p.post === name)!);

// DSSSB-style limit with numbers for every category it names.
const NUMERIC: AgeLimit = {
  min: 18,
  max: 27,
  asOf: "2026-06-01",
  relaxation: [
    { category: "SC/ST", years: 5 },
    { category: "OBC (Non-Creamy Layer)", years: 3 },
    { category: "PwBD + UR/EWS", years: 10 },
    { category: "Ex-servicemen", years: 10 },
  ],
};

suite("A relaxation printed without its number of years");

test("RU01 UPSSSC: an SC or ST visitor over 40 is not told they are over the limit", () => {
  const sc42 = checkAge(post("Sales Agent"), "1984-01-15", "SC", false);
  assert.equal(sc42.verdict, "RELAXATION_UNKNOWN");
  assert.equal(sc42.unquantified?.category, SC_ST_UNKNOWN.category);
  assert.equal(sc42.age?.years, 42);
  assert.equal(sc42.effectiveMax, undefined, "no upper limit is worked out from an unknown relaxation");
  assert.equal(sc42.relaxation, undefined, "the row is never reported as a relaxation used");
  assert.equal(checkAge(post("Sales Agent"), "1960-01-15", "ST", false).verdict, "RELAXATION_UNKNOWN", "however old: the years are unknown");
  // Has completed 40 but not 41: the unknown relaxation could still apply, so this is not the "at the limit" case.
  assert.equal(checkAge(post("Sales Agent"), "1986-01-15", "SC", false).verdict, "RELAXATION_UNKNOWN");
  assert.equal(checkAge(post("Farm Clerk"), "1994-01-15", "SC", false).verdict, "RELAXATION_UNKNOWN", "Farm Clerk's own 30 applies");
  assert.equal(checkAge(post("Farm Clerk"), "2007-01-15", "SC", false).verdict, "TOO_YOUNG", "the minimum age is not touched");
  assert.equal(checkAge(post("Sales Agent"), "2000-01-15", "SC", false).verdict, "WITHIN", "inside the limit stays WITHIN");
  // Categories the row does not name keep a definite answer; so do the rows for other grounds.
  assert.equal(checkAge(post("Sales Agent"), "1984-01-15", "GEN", false).verdict, "TOO_OLD");
  assert.equal(checkAge(post("Sales Agent"), "1984-01-15", "EWS", false).verdict, "TOO_OLD");
  assert.equal(checkAge(post("Sales Agent"), "1984-01-15", "OBC", false).verdict, "TOO_OLD", "the row names SC and ST, not OBC");
  assert.equal(checkAge(post("Sales Agent"), "1986-01-15", "GEN", false).verdict, "CHECK_NOTICE", "the at-the-limit case is unchanged");
  assert.equal(checkAge(post("Cooperative Agriculture Supervisor"), "1984-01-15", "GEN", false).verdict, "TOO_OLD", "a service row is never applied");
});

test("RU02 numeric relaxations and normal limits are unchanged", () => {
  assert.equal(checkAge(NUMERIC, "2000-01-01", "GEN", false).verdict, "WITHIN");
  const sc = checkAge(NUMERIC, "1995-01-01", "SC", false);
  assert.equal(sc.verdict, "WITHIN_RELAXED");
  assert.equal(sc.effectiveMax, 32);
  assert.equal(checkAge(NUMERIC, "1990-01-01", "SC", false).verdict, "TOO_OLD", "past the printed 5 years");
  assert.equal(checkAge(NUMERIC, "1990-01-01", "EWS", false).verdict, "TOO_OLD");
  assert.equal(checkAge(NUMERIC, "1998-01-01", "OBC", false).verdict, "WITHIN_RELAXED");
  // A printed number and a row without one, both for SC: inside the 5 years the number settles it; past them the other
  // row could still apply and neither is assumed to take priority, so the answer is left open (PwBD fix, 6 Dec 2026).
  const both: AgeLimit = { ...NUMERIC, relaxation: [{ category: "SC", years: 5 }, { category: "SC (other notified)", text: "as per rules" }] };
  assert.equal(checkAge(both, "1996-01-01", "SC", false).verdict, "WITHIN_RELAXED");
  assert.equal(checkAge(both, "1990-01-01", "SC", false).verdict, "RELAXATION_UNKNOWN");
  assert.equal(findRelaxation(UPSSSC.relaxation, "SC", false), undefined, "findRelaxation still uses only rows with years");
});

test("RU03 disability rows without years follow the same disability rule", () => {
  const limit: AgeLimit = { min: 18, max: 30, asOf: "2026-01-01", relaxation: [{ category: "PwBD", text: "as per Government rules" }] };
  assert.equal(checkAge(limit, "1990-01-01", "GEN", true).verdict, "RELAXATION_UNKNOWN", "ticked: the PwBD row may apply");
  assert.equal(checkAge(limit, "1990-01-01", "GEN", false).verdict, "TOO_OLD", "not ticked: no row for this visitor");
  // Ticking PwBD never takes the category's own row away (PwBD fix, 6 Dec 2026; see age-relaxation-pwbd.test.ts).
  assert.equal(findUnquantifiedRelaxation(UPSSSC.relaxation, "SC", true)?.category, SC_ST_UNKNOWN.category);
});

test("RU04 rows that say there is none, give 0 years, or are for other grounds stay definite", () => {
  const none: AgeLimit = { min: 18, max: 30, asOf: "2026-01-01", relaxation: [{ category: "EWS", text: "Nil" }, { category: "SC", text: "No relaxation" }, { category: "OBC", years: 0 }] };
  assert.equal(checkAge(none, "1990-01-01", "EWS", false).verdict, "TOO_OLD");
  assert.equal(checkAge(none, "1990-01-01", "SC", false).verdict, "TOO_OLD");
  assert.equal(checkAge(none, "1990-01-01", "OBC", false).verdict, "TOO_OLD");
  const other: AgeLimit = { min: 18, max: 30, asOf: "2026-01-01", relaxation: [{ category: "Ex-servicemen (SC)", text: "as per rules" }, { category: "Women (OBC)", text: "as per rules" }] };
  assert.equal(checkAge(other, "1990-01-01", "SC", false).verdict, "TOO_OLD");
  assert.equal(checkAge(other, "1990-01-01", "OBC", false).verdict, "TOO_OLD");
});

test("RU05 date-of-birth windows: the same rule on the earliest date", () => {
  const window: AgeLimit = { bornFrom: "1996-07-02", bornTo: "2008-07-01", asOf: "2026-07-01", relaxation: [SC_ST_UNKNOWN] };
  assert.equal(checkAge(window, "1990-01-01", "SC", false).verdict, "RELAXATION_UNKNOWN");
  assert.equal(checkAge(window, "1990-01-01", "GEN", false).verdict, "TOO_OLD");
  assert.equal(checkAge(window, "2000-01-01", "SC", false).verdict, "WITHIN");
  assert.equal(checkAge(window, "2010-01-01", "SC", false).verdict, "TOO_YOUNG");
});

test("RU06 an upper age printed for the category, with a relaxation without years, is not a definite \"over\"", () => {
  const printed: AgeLimit = { min: 18, max: 40, asOf: "2026-07-01", categoryMax: [{ category: "SC", max: 45 }], relaxation: [SC_ST_UNKNOWN] };
  // Owner's RU06 correction (6 Dec 2026): the record does not establish that the printed 45 already includes the
  // relaxation, so 47 is left open; no years are assumed.
  assert.equal(checkAge(printed, "1979-01-01", "SC", false).verdict, "RELAXATION_UNKNOWN", "47 is past the printed 45");
  assert.equal(checkAge(printed, "1984-01-01", "SC", false).verdict, "WITHIN_RELAXED");
  // Without that relaxation the printed figure stays definite.
  assert.equal(checkAge({ ...printed, relaxation: [] }, "1979-01-01", "SC", false).verdict, "TOO_OLD");
});

test("RU07 the job finder says \"check\", not \"not eligible\"", () => {
  const input = { dobIso: "1984-01-15", category: "SC" as const, pwbd: false, qualification: "12th Pass" as const };
  const sc = ageFor(UPSSSC, input);
  assert.equal(sc.verdict, "CHECK");
  assert.equal(ageFor(UPSSSC, { ...input, category: "GEN" }).verdict, "NO");
  const flat: AgeLimit = { min: 18, max: 40, asOf: "2026-07-01", relaxation: [SC_ST_UNKNOWN] };
  const one = ageFor(flat, input);
  assert.equal(one.verdict, "CHECK");
  assert.match(one.note, /years are not stated/);
  assert.equal(ageFor(flat, { ...input, dobIso: "2000-01-15" }).verdict, "OK");
});

test("RU08 the wording names no number and points to the rules", () => {
  const text = unknownRelaxationText({ max: 40, category: SC_ST_UNKNOWN.category });
  assert.match(text, /standard upper age limit of 40 years/);
  assert.match(text, /Category-based age relaxation may apply/);
  assert.match(text, /consult the applicable government rules/);
  assert.doesNotMatch(text, /\b(?:[1-9]|1[0-5]) years? (?:relaxation|extra)|\+\d/, "no assumed years");
  assert.match(unknownRelaxationText({ bornFrom: "1996-07-02" }), /earliest date of birth allowed \(2 Jul 1996\)/);
  const source = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.match(source, /RELAXATION_UNKNOWN: \{[\s\S]*?title: "Eligibility cannot be determined automatically"/);
});
