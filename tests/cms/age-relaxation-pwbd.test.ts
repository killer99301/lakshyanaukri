// ═══════════════════════════════════════════════════════════
// "Check your age": the disability box never takes a category's relaxation away
// ═══════════════════════════════════════════════════════════
//
// Pure — no DB, no HTTP, synthetic limits only. Owner-authorised fix (6 Dec 2026): ticking PwBD used to drop the
// visitor's own category relaxation whenever the record had no disability row for them, so an SC candidate got a
// harsher answer for ticking the box. Relaxations are still never added together, and when the answer depends on
// whether two of them may be combined, it is left open rather than "eligible" or "not eligible".
//
//  PW01  SC/ST + PwBD with a category relaxation printed without years
//  PW02  SC + PwBD with a numeric category relaxation and no disability row
//  PW03  General + PwBD: only a disability row can help, and only when ticked
//  PW04  a disability row naming the category is that group's own figure (never added to the category's)
//  PW05  a disability row naming no category plus the category row: each on its own, then "may combine"
//  PW06  a numeric and an unknown row for the same visitor: no priority assumed
//  PW07  rows that deny a relaxation ("Not admissible", "छूट अनुमन्य नहीं") grant nothing
//  PW08  inside the standard limits nothing changes, ticked or not
//  PW09  an upper age printed for the category survives the tick
//  PW10  date-of-birth windows follow the same rules
//  PW11  the job finder says "check" for these visitors
//  PW12  the "may combine" wording names the printed rows and adds nothing up
//
//   npx tsx --tsconfig tsconfig.json tests/cms/age-relaxation-pwbd.test.ts
// ═══════════════════════════════════════════════════════════

import { suite, test, assert } from "../intelligence/suite";
import type { AgeLimit } from "@/types";
import { checkAge, findRelaxation, relaxationsFor } from "@/lib/eligibility";
import { ageFor } from "@/lib/eligibility-finder";
import { unknownRelaxationText } from "@/components/jobs/EligibilityChecker";

// Shaped like a UP notice: 18–40 on 1 July 2026, SC/ST relaxation printed without years, no disability row.
const SC_ST_UNKNOWN = { category: "SC, ST and other categories notified by the State Government", text: "— years not printed in the notice" };
const UP_LIKE: AgeLimit = {
  min: 18, max: 40, asOf: "2026-07-01",
  relaxation: [SC_ST_UNKNOWN, { category: "Employees serving under the State Government", years: 5 }],
};
// 18–40 on 1 July 2026 with a numeric SC/ST row and no disability row.
const SC_ONLY: AgeLimit = { min: 18, max: 40, asOf: "2026-07-01", relaxation: [{ category: "SC/ST", years: 5 }] };
// SSC style: disability rows that name their categories.
const SSC_LIKE: AgeLimit = {
  min: 18, max: 27, asOf: "2026-08-01",
  relaxation: [
    { category: "SC/ST", years: 5 }, { category: "OBC", years: 3 }, { category: "PwBD", years: 10 },
    { category: "PwBD (OBC)", years: 13 }, { category: "PwBD (SC/ST)", years: 15 }, { category: "Ex-Servicemen (ESM)", years: 3 },
  ],
};
// A disability row naming no category, plus a category row.
const GENERIC: AgeLimit = { min: 18, max: 27, asOf: "2026-08-01", relaxation: [{ category: "SC/ST", years: 5 }, { category: "PwBD", years: 10 }] };

suite("The disability box and category relaxations");

test("PW01 SC/ST + PwBD, category relaxation without years: left open, never a definite no", () => {
  const sc = checkAge(UP_LIKE, "1984-01-15", "SC", true); // 42
  assert.equal(sc.verdict, "RELAXATION_UNKNOWN");
  assert.equal(sc.unquantified?.category, SC_ST_UNKNOWN.category);
  assert.equal(sc.effectiveMax, undefined, "no upper limit is worked out");
  assert.equal(checkAge(UP_LIKE, "1984-01-15", "ST", true).verdict, "RELAXATION_UNKNOWN");
  // The same answer as without the tick: the box changes nothing here.
  assert.equal(checkAge(UP_LIKE, "1984-01-15", "SC", false).verdict, "RELAXATION_UNKNOWN");
  // Categories the row does not name get nothing from it, ticked or not; the service row is never applied.
  assert.equal(checkAge(UP_LIKE, "1984-01-15", "GEN", true).verdict, "TOO_OLD");
  assert.equal(checkAge(UP_LIKE, "1984-01-15", "OBC", true).verdict, "TOO_OLD");
  assert.equal(checkAge(UP_LIKE, "1984-01-15", "EWS", true).verdict, "TOO_OLD");
});

test("PW02 SC + PwBD, numeric category relaxation and no disability row: the 5 years still apply", () => {
  const in5 = checkAge(SC_ONLY, "1983-01-15", "SC", true); // 43
  assert.equal(in5.verdict, "WITHIN_RELAXED");
  assert.equal(in5.relaxation?.category, "SC/ST");
  assert.equal(in5.effectiveMax, 45);
  assert.equal(checkAge(SC_ONLY, "1981-01-15", "SC", true).verdict, "CHECK_NOTICE", "completed 45: the at-the-limit case");
  assert.equal(checkAge(SC_ONLY, "1980-01-15", "SC", true).verdict, "TOO_OLD", "46: past the printed 5 years");
  // Exactly what an SC visitor gets without the tick.
  assert.equal(checkAge(SC_ONLY, "1983-01-15", "SC", false).verdict, "WITHIN_RELAXED");
  assert.equal(checkAge(SC_ONLY, "1983-01-15", "GEN", true).verdict, "TOO_OLD", "General gets nothing from an SC/ST row");
});

test("PW03 General + PwBD: only a disability row helps, and only when the box is ticked", () => {
  const disabled: AgeLimit = { min: 18, max: 40, asOf: "2026-07-01", relaxation: [{ category: "SC/ST", years: 5 }, { category: "PwBD", years: 10 }] };
  const gen = checkAge(disabled, "1978-01-15", "GEN", true); // 48
  assert.equal(gen.verdict, "WITHIN_RELAXED");
  assert.equal(gen.relaxation?.category, "PwBD");
  assert.equal(gen.effectiveMax, 50);
  assert.equal(checkAge(disabled, "1975-01-15", "GEN", true).verdict, "TOO_OLD", "51: past 50, and General has no second ground");
  assert.equal(checkAge(disabled, "1978-01-15", "GEN", false).verdict, "TOO_OLD", "not ticked");
  assert.equal(relaxationsFor(disabled.relaxation, "GEN", true).combinable, undefined, "nothing to combine for General");
});

test("PW04 a disability row naming the category is the group's own figure, never added to the category row", () => {
  const sc41 = checkAge(SSC_LIKE, "1985-01-15", "SC", true); // 41
  assert.equal(sc41.verdict, "WITHIN_RELAXED");
  assert.equal(sc41.relaxation?.category, "PwBD (SC/ST)");
  assert.equal(sc41.effectiveMax, 42);
  assert.equal(checkAge(SSC_LIKE, "1983-01-15", "SC", true).verdict, "TOO_OLD", "43: past 27 + 15, and 15 + 5 is not added up");
  assert.equal(checkAge(SSC_LIKE, "1985-01-15", "OBC", true).verdict, "TOO_OLD", "OBC + PwBD: 27 + 13 = 40");
  assert.equal(relaxationsFor(SSC_LIKE.relaxation, "SC", true).combinable, undefined);
  assert.equal(findRelaxation(SSC_LIKE.relaxation, "SC", true)?.years, 15);
});

test("PW05 a disability row naming no category and the category row: each on its own, then \"may combine\"", () => {
  const within10 = checkAge(GENERIC, "1990-01-15", "SC", true); // 36
  assert.equal(within10.verdict, "WITHIN_RELAXED");
  assert.equal(within10.relaxation?.category, "PwBD");
  assert.equal(within10.effectiveMax, 37);
  // 39: past 27 + 10 and 27 + 5, inside 27 + 10 + 5. Whether the two may be combined is not on record.
  const open = checkAge(GENERIC, "1987-01-15", "SC", true);
  assert.equal(open.verdict, "RELAXATION_UNKNOWN");
  assert.deepEqual(open.combinable?.map((r) => r.category), ["PwBD", "SC/ST"]);
  assert.equal(open.effectiveMax, undefined, "no combined limit is worked out");
  assert.equal(open.relaxation, undefined, "and none is reported as used");
  assert.equal(checkAge(GENERIC, "1984-01-15", "SC", true).verdict, "RELAXATION_UNKNOWN", "42: at 27 + 10 + 5");
  assert.equal(checkAge(GENERIC, "1983-01-15", "SC", true).verdict, "TOO_OLD", "43: past even the two together");
  // Without the tick only the SC/ST row applies.
  assert.equal(checkAge(GENERIC, "1995-01-15", "SC", false).verdict, "WITHIN_RELAXED");
  assert.equal(checkAge(GENERIC, "1993-01-15", "SC", false).verdict, "TOO_OLD");
  assert.equal(findRelaxation(GENERIC.relaxation, "SC", true)?.years, 10, "the larger single row, never 15");
});

test("PW06 a numeric and an unknown row for the same visitor: no priority is assumed", () => {
  const limit: AgeLimit = { min: 18, max: 27, asOf: "2026-06-01", relaxation: [{ category: "SC", years: 5 }, { category: "SC (other notified)", text: "as per rules" }] };
  assert.equal(checkAge(limit, "1996-01-01", "SC", false).verdict, "WITHIN_RELAXED", "30: the 5 years are enough");
  assert.equal(checkAge(limit, "1990-01-01", "SC", false).verdict, "RELAXATION_UNKNOWN", "36: the other row could still apply");
  assert.equal(checkAge(limit, "1990-01-01", "SC", true).verdict, "RELAXATION_UNKNOWN", "the same when PwBD is ticked");
});

test("PW07 rows that deny a relaxation grant nothing and are not \"unknown\"", () => {
  const denied: AgeLimit = {
    min: 18, max: 30, asOf: "2026-01-01",
    relaxation: [
      { category: "PwBD", text: "Not admissible" },
      { category: "EWS", text: "Age relaxation not admissible" },
      { category: "OBC", text: "छूट अनुमन्य नहीं" },
      { category: "SC", text: "No age relaxation" },
      { category: "ST", text: "Not allowed" },
      { category: "Persons with disability (relaxation not applicable)" },
    ],
  };
  for (const c of ["GEN", "EWS", "OBC", "SC", "ST"] as const) {
    assert.equal(checkAge(denied, "1990-01-01", c, true).verdict, "TOO_OLD", `${c} + PwBD`);
    assert.equal(checkAge(denied, "1990-01-01", c, false).verdict, "TOO_OLD", c);
  }
  // A row that does grant something, without years, is still "unknown".
  const granted: AgeLimit = { min: 18, max: 30, asOf: "2026-01-01", relaxation: [{ category: "SC", text: "as per Government rules" }] };
  assert.equal(checkAge(granted, "1990-01-01", "SC", false).verdict, "RELAXATION_UNKNOWN");
});

test("PW08 inside the standard limits nothing changes, ticked or not", () => {
  for (const limit of [UP_LIKE, SC_ONLY, SSC_LIKE, GENERIC]) {
    for (const c of ["GEN", "EWS", "OBC", "SC", "ST"] as const) {
      for (const pwbd of [false, true]) {
        assert.equal(checkAge(limit, "2003-01-15", c, pwbd).verdict, "WITHIN", `${c} ${pwbd ? "+ PwBD" : ""}`);
        assert.equal(checkAge(limit, "2010-01-15", c, pwbd).verdict, "TOO_YOUNG");
      }
    }
  }
});

test("PW09 an upper age printed for the category survives the tick", () => {
  const printed: AgeLimit = { min: 21, max: 37, asOf: "2026-08-01", categoryMax: [{ category: "General (UR)", max: 37 }, { category: "SC", max: 42 }] };
  const sc = checkAge(printed, "1986-01-15", "SC", true); // 40
  assert.equal(sc.verdict, "WITHIN_RELAXED");
  assert.equal(sc.categoryMax?.max, 42);
  assert.equal(checkAge(printed, "1986-01-15", "GEN", true).verdict, "TOO_OLD", "General's own 37");
  // An upper age printed for disability is used when the box is ticked.
  const withPwbd: AgeLimit = { ...printed, categoryMax: [...printed.categoryMax!, { category: "PwBD", max: 47 }] };
  assert.equal(checkAge(withPwbd, "1981-01-15", "SC", true).categoryMax?.max, 47);
  assert.equal(checkAge(withPwbd, "1981-01-15", "SC", false).verdict, "TOO_OLD", "45 without the tick: past SC's 42");
});

test("PW10 date-of-birth windows follow the same rules", () => {
  const window: AgeLimit = { bornFrom: "1986-07-02", bornTo: "2008-07-01", asOf: "2026-07-01", relaxation: [{ category: "SC/ST", years: 5 }, { category: "PwBD", years: 10 }] };
  assert.equal(checkAge(window, "1978-01-01", "SC", true).verdict, "WITHIN_RELAXED", "inside the 10 years");
  const open = checkAge(window, "1974-01-01", "SC", true);
  assert.equal(open.verdict, "RELAXATION_UNKNOWN", "inside only with 10 + 5");
  assert.ok(open.combinable);
  assert.equal(checkAge(window, "1970-01-01", "SC", true).verdict, "TOO_OLD");
  assert.equal(checkAge(window, "1983-01-01", "SC", false).verdict, "WITHIN_RELAXED", "SC/ST 5 without the tick");
  assert.equal(checkAge(window, "1974-01-01", "GEN", true).verdict, "TOO_OLD", "General: PwBD 10 only");
  const unknown: AgeLimit = { ...window, relaxation: [SC_ST_UNKNOWN] };
  assert.equal(checkAge(unknown, "1980-01-01", "SC", true).verdict, "RELAXATION_UNKNOWN");
});

test("PW11 the job finder says \"check\" for these visitors", () => {
  const input = { dobIso: "1984-01-15", category: "SC" as const, pwbd: true, qualification: "12th Pass" as const };
  assert.equal(ageFor(UP_LIKE, input).verdict, "CHECK");
  assert.equal(ageFor(UP_LIKE, { ...input, category: "GEN" }).verdict, "NO");
  const combine = ageFor(GENERIC, { ...input, dobIso: "1987-01-15" });
  assert.equal(combine.verdict, "CHECK");
  assert.match(combine.note, /whether they can be combined/);
  assert.equal(ageFor(SC_ONLY, { ...input, dobIso: "1983-01-15" }).verdict, "OK");
});

test("PW12 the \"may combine\" wording names the printed rows and adds nothing up", () => {
  const text = unknownRelaxationText({ max: 27, combine: [{ category: "PwBD", years: 10 }, { category: "SC/ST", years: 5 }] });
  assert.match(text, /standard upper age limit of 27 years/);
  assert.match(text, /PwBD \(10 years\) and SC\/ST \(5 years\)/);
  assert.match(text, /whether they can be combined is not stated here/);
  assert.match(text, /consult the applicable government rules/);
  assert.doesNotMatch(text, /\b15\b|\b42\b/, "no sum and no combined limit");
});
