// ═══════════════════════════════════════════════════════════
// "Check your age": printed upper ages that could each govern
// ═══════════════════════════════════════════════════════════
//
// Pure — no DB, no HTTP. Owner-authorised category-maximum fix (6 Dec 2026): where the record prints upper ages that
// conflict and does not say which one governs for this visitor, the answer is definite only when it is the same under
// every one of them; otherwise "cannot be determined automatically". The lower figure is never chosen silently, figures
// and relaxations are never added together, and no wording in a label is read as a binding override.
//
//  CM01  P1  SC 42 + a disability row naming no category, 40: the owner's example, every age band
//  CM02  P2  a disability row naming the category itself is used as printed
//  CM03  P3/P4  override wording in a label is not read as an override
//  CM04  P5/P6  a disability figure equal to or above the category's own stays definite
//  CM05  P7/P7b  disability rows that disagree: the whole range, never the general limit
//  CM06  P8/P9  no disability row; another category's row
//  CM07  rows for the same category that disagree, without PwBD
//  CM08  numeric and unknown relaxations meeting a printed disability figure
//  CM09  post by post
//  CM10  the job finder
//  CM11  the amber wording names the figures and no verdict
//  CM12  RU06 correction: a printed figure plus an applicable relaxation without years
//
//   npx tsx --tsconfig tsconfig.json tests/cms/age-category-max.test.ts
// ═══════════════════════════════════════════════════════════

import { suite, test, assert } from "../intelligence/suite";
import type { AgeLimit, CategoryMaxAge } from "@/types";
import { checkAge, findCategoryMax, categoryMaxOptions, type CasteCategory } from "@/lib/eligibility";
import { ageFor } from "@/lib/eligibility-finder";
import { unknownRelaxationText } from "@/components/jobs/EligibilityChecker";
import { readFileSync } from "node:fs";

// Ages are completed years on 1 July 2026: born 15 January of (2026 - age).
const born = (age: number) => `${2026 - age}-01-15`;
const limitWith = (categoryMax: CategoryMaxAge[], extra: Partial<AgeLimit> = {}): AgeLimit =>
  ({ min: 18, max: 35, asOf: "2026-07-01", categoryMax, ...extra });
const verdict = (l: AgeLimit, age: number, c: CasteCategory, pwbd: boolean) => checkAge(l, born(age), c, pwbd).verdict;
const maxes = (rows?: CategoryMaxAge[]) => rows?.map((r) => r.max);

const P1 = limitWith([{ category: "SC", max: 42 }, { category: "PwBD", max: 40 }]);

suite("Printed upper ages that could each govern");

test("CM01 P1 SC 42 + PwBD 40: definite only where both figures agree", () => {
  // Without the tick: SC's own 42, as before.
  assert.equal(verdict(P1, 41, "SC", false), "WITHIN_RELAXED");
  assert.equal(checkAge(P1, born(41), "SC", false).effectiveMax, 42);
  // Ticked: 40 or 42 could govern. Under 40 is inside both.
  const under = checkAge(P1, born(39), "SC", true);
  assert.equal(under.verdict, "WITHIN_RELAXED");
  assert.deepEqual([under.effectiveMax, under.categoryMax?.max, maxes(under.maxOptions)], [40, 40, [40, 42]]);
  // Between the figures, and on either edge, it depends on which governs.
  for (const age of [40, 41, 42]) {
    const c = checkAge(P1, born(age), "SC", true);
    assert.equal(c.verdict, "RELAXATION_UNKNOWN", `age ${age}`);
    assert.deepEqual(maxes(c.maxOptions), [40, 42]);
    assert.equal(c.effectiveMax, undefined, "no figure is chosen");
  }
  // Past both: over under every reading.
  const over = checkAge(P1, born(43), "SC", true);
  assert.equal(over.verdict, "TOO_OLD");
  assert.deepEqual([over.effectiveMax, maxes(over.maxOptions)], [42, [40, 42]]);
  // No row for General, ST or OBC: the disability row is the only figure for them, as printed.
  assert.equal(verdict(P1, 38, "GEN", true), "WITHIN_RELAXED");
  assert.equal(verdict(P1, 38, "GEN", false), "TOO_OLD", "General's standard 35 without the tick");
  assert.equal(verdict(P1, 41, "ST", true), "TOO_OLD", "ST has no figure of its own here");
  assert.equal(verdict(P1, 40, "OBC", true), "CHECK_NOTICE", "one figure: the boundary caution is kept");
  assert.equal(checkAge(P1, born(41), "ST", true).maxOptions, undefined);
  // "SC / ST 42": ST gets the same treatment as SC.
  const scst = limitWith([{ category: "SC / ST", max: 42 }, { category: "PwBD", max: 40 }]);
  assert.equal(verdict(scst, 41, "ST", true), "RELAXATION_UNKNOWN");
  assert.equal(findCategoryMax(P1.categoryMax, "SC", true), undefined, "no single printed figure");
  assert.equal(findCategoryMax(P1.categoryMax, "SC", false)?.max, 42);
});

test("CM02 P2 a disability row naming the category itself is used as printed", () => {
  const l = limitWith([{ category: "SC", max: 42 }, { category: "PwBD (SC)", max: 40 }]);
  const c = checkAge(l, born(41), "SC", true);
  assert.deepEqual([c.verdict, c.categoryMax?.category, c.maxOptions], ["TOO_OLD", "PwBD (SC)", undefined]);
  assert.equal(verdict(l, 39, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(l, 40, "SC", true), "CHECK_NOTICE");
  assert.equal(verdict(l, 41, "SC", false), "WITHIN_RELAXED", "without the tick SC's 42");
  // Two rows for SC + PwBD that disagree (a data error): the range, not a guess.
  const twice = limitWith([{ category: "PwBD (SC)", max: 40 }, { category: "Divyang SC", max: 44 }]);
  assert.equal(verdict(twice, 42, "SC", true), "RELAXATION_UNKNOWN");
  assert.equal(verdict(twice, 45, "SC", true), "TOO_OLD");
});

test("CM03 P3/P4 override wording in a label is not read as an override", () => {
  for (const label of ["PwBD (irrespective of category)", "Divyang (all categories) in place of category limits"]) {
    const l = limitWith([{ category: "SC", max: 42 }, { category: label, max: 40 }]);
    const c = checkAge(l, born(41), "SC", true);
    assert.equal(c.verdict, "RELAXATION_UNKNOWN", label);
    assert.deepEqual(maxes(c.maxOptions), [40, 42]);
    assert.equal(verdict(l, 43, "SC", true), "TOO_OLD", "past every figure stays definite");
  }
});

test("CM04 P5/P6 a disability figure equal to or above the category's own stays definite", () => {
  const equal = limitWith([{ category: "SC", max: 42 }, { category: "PwBD", max: 42 }]);
  assert.equal(verdict(equal, 41, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(equal, 42, "SC", true), "CHECK_NOTICE");
  assert.equal(verdict(equal, 43, "SC", true), "TOO_OLD");
  const higher = limitWith([{ category: "SC", max: 42 }, { category: "PwBD", max: 47 }]);
  const c = checkAge(higher, born(45), "SC", true);
  assert.deepEqual([c.verdict, c.effectiveMax, c.maxOptions], ["WITHIN_RELAXED", 47, undefined]);
  assert.equal(verdict(higher, 47, "SC", true), "CHECK_NOTICE");
  assert.equal(verdict(higher, 48, "SC", true), "TOO_OLD");
  assert.equal(verdict(higher, 45, "SC", false), "TOO_OLD", "past SC's 42 without the tick");
});

test("CM05 P7/P7b disability rows that disagree: the whole range, never the general limit", () => {
  const rows = [{ category: "SC", max: 42 }, { category: "PwBD", max: 40 }, { category: "Divyang", max: 45 }];
  for (const l of [limitWith(rows), limitWith(rows, { max: undefined })]) {
    const c = checkAge(l, born(41), "SC", true);
    assert.equal(c.verdict, "RELAXATION_UNKNOWN", "P7b used to fall to the general 35 and say TOO_OLD");
    assert.deepEqual(maxes(c.maxOptions), [40, 42, 45]);
    assert.equal(verdict(l, 44, "SC", true), "RELAXATION_UNKNOWN", "past SC's 42, inside the 45");
    assert.equal(verdict(l, 46, "SC", true), "TOO_OLD");
    assert.equal(verdict(l, 41, "SC", false), l.max ? "WITHIN_RELAXED" : "WITHIN", "SC's 42 without the tick");
  }
  // A general candidate with only the two disability rows: 40 or 45.
  const gen = limitWith([{ category: "PwBD", max: 40 }, { category: "Divyang", max: 45 }]);
  assert.equal(verdict(gen, 39, "GEN", true), "WITHIN_RELAXED");
  assert.equal(verdict(gen, 42, "GEN", true), "RELAXATION_UNKNOWN");
  assert.equal(verdict(gen, 46, "GEN", true), "TOO_OLD");
  // Both disability figures above SC's own: the disability range alone.
  const above = limitWith([{ category: "SC", max: 42 }, { category: "PwBD", max: 45 }, { category: "Divyang", max: 50 }]);
  assert.deepEqual(maxes(categoryMaxOptions(above.categoryMax, "SC", true).rows), [45, 50]);
  assert.equal(verdict(above, 44, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(above, 47, "SC", true), "RELAXATION_UNKNOWN");
});

test("CM06 P8/P9 no disability row keeps the category's own; another category's row is not used", () => {
  const p8 = limitWith([{ category: "SC", max: 42 }]);
  assert.equal(verdict(p8, 41, "SC", true), "WITHIN_RELAXED");
  assert.equal(checkAge(p8, born(41), "SC", true).effectiveMax, 42);
  const p9 = limitWith([{ category: "OBC", max: 38 }, { category: "SC", max: 42 }, { category: "PwBD", max: 45 }]);
  assert.equal(verdict(p9, 40, "OBC", true), "WITHIN_RELAXED", "PwBD 45 is above OBC's 38: definite");
  assert.equal(verdict(p9, 40, "OBC", false), "TOO_OLD", "OBC's 38 without the tick");
  assert.equal(verdict(p9, 44, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(p9, 46, "ST", true), "TOO_OLD", "ST has no row; PwBD's 45");
});

test("CM07 rows for the same category that disagree, without PwBD: the range, not the general limit", () => {
  const l = limitWith([{ category: "OBC (NCL)", max: 33 }, { category: "OBC", max: 35 }], { max: 30 });
  assert.equal(verdict(l, 32, "OBC", false), "WITHIN_RELAXED");
  assert.equal(verdict(l, 34, "OBC", false), "RELAXATION_UNKNOWN", "used to be TOO_OLD against the general 30");
  assert.equal(verdict(l, 36, "OBC", false), "TOO_OLD");
  assert.equal(findCategoryMax(l.categoryMax, "OBC", false), undefined, "still no single figure");
  assert.equal(verdict(l, 31, "GEN", false), "TOO_OLD", "General: standard 30, no row");
});

test("CM08 numeric and unknown relaxations meeting a printed disability figure", () => {
  // Only "PwBD 40" is printed; SC has a 10-year relaxation over the standard 35, so 45 is SC's own reading.
  const ten = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "SC/ST", years: 10 }] });
  const c = checkAge(ten, born(42), "SC", true);
  assert.equal(c.verdict, "RELAXATION_UNKNOWN");
  assert.deepEqual(maxes(c.maxOptions), [40, 45]);
  assert.match(c.maxOptions![1].category, /SC\/ST relaxation \(35 \+ 10 years\)/);
  assert.equal(verdict(ten, 39, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(ten, 46, "SC", true), "TOO_OLD");
  assert.equal(verdict(ten, 42, "GEN", true), "TOO_OLD", "General has no relaxation of its own: PwBD's 40");
  assert.equal(verdict(ten, 42, "SC", false), "WITHIN_RELAXED", "without the tick: 35 + 10, as before");
  // A relaxation that gives less than the disability figure changes nothing.
  const three = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "SC/ST", years: 3 }] });
  assert.equal(verdict(three, 41, "SC", true), "TOO_OLD");
  // SC's relaxation printed without years: past 40 it could still apply, by an amount not on record.
  const unknown = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "SC, ST", text: "as per Government rules" }] });
  const u = checkAge(unknown, born(42), "SC", true);
  assert.deepEqual([u.verdict, u.unquantified?.category, maxes(u.maxOptions)], ["RELAXATION_UNKNOWN", "SC, ST", [40]]);
  assert.equal(verdict(unknown, 50, "SC", true), "RELAXATION_UNKNOWN", "however old: the years are unknown");
  assert.equal(verdict(unknown, 39, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(unknown, 42, "OBC", true), "TOO_OLD", "the row names SC and ST only");
  // Rows for other grounds and denials are not the category's own relaxation.
  const other = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "Ex-servicemen (SC)", years: 10 }, { category: "SC", text: "Nil" }] });
  assert.equal(verdict(other, 42, "SC", true), "TOO_OLD");
  // A disability relaxation in years is not added to a printed disability figure.
  const both = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "PwBD", years: 10 }] });
  assert.equal(verdict(both, 42, "GEN", true), "TOO_OLD");
  // An upper age printed for the category itself, with a relaxation without years: past it, left open (CM12).
  const printed = limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [{ category: "SC, ST", text: "as per rules" }] });
  assert.equal(verdict(printed, 47, "SC", false), "RELAXATION_UNKNOWN");
  assert.equal(verdict(printed, 47, "SC", true), "RELAXATION_UNKNOWN");
});

test("CM09 post by post: each post's own printed figures", () => {
  const l: AgeLimit = { min: 18, max: 35, asOf: "2026-07-01", postWise: [
    { post: "Clerk", min: 18, max: 35, categoryMax: [{ category: "SC", max: 42 }, { category: "PwBD", max: 40 }] },
    { post: "Guard", min: 18, max: 30 },
  ] };
  const input = { dobIso: born(41), category: "SC" as const, pwbd: true, qualification: "Graduate" as const };
  assert.equal(ageFor(l, input).verdict, "CHECK", "Clerk depends on the figure; Guard is over");
  assert.equal(ageFor(l, { ...input, dobIso: born(39) }).verdict, "OK");
  assert.equal(ageFor(l, { ...input, dobIso: born(43) }).verdict, "NO");
});

test("CM10 the job finder: CHECK where the figure decides, never OK or NO", () => {
  const input = { dobIso: born(41), category: "SC" as const, pwbd: true, qualification: "Graduate" as const };
  const one = ageFor(P1, input);
  assert.equal(one.verdict, "CHECK");
  assert.match(one.note, /which one governs is not stated/);
  assert.equal(ageFor(P1, { ...input, pwbd: false }).verdict, "OK");
  assert.equal(ageFor(P1, { ...input, dobIso: born(39) }).verdict, "OK");
  assert.match(ageFor(P1, { ...input, dobIso: born(39) }).note, /every upper age printed that could apply/);
  const over = ageFor(P1, { ...input, dobIso: born(43) });
  assert.deepEqual([over.verdict, over.note], ["NO", "You are above every upper age printed that could apply to you."]);
  const unknown = limitWith([{ category: "PwBD", max: 40 }], { relaxation: [{ category: "SC, ST", text: "as per rules" }] });
  assert.equal(ageFor(unknown, { ...input, dobIso: born(42) }).verdict, "CHECK");
  assert.match(ageFor(unknown, { ...input, dobIso: born(42) }).note, /years are not stated/);
});

test("CM11 the amber wording names the figures and gives no verdict", () => {
  const text = unknownRelaxationText({ max: 35, options: [{ category: "PwBD", max: 40 }, { category: "SC", max: 42 }] });
  assert.match(text, /^Different upper age limits could apply to you: 40 years \(PwBD\) and 42 years \(SC\)\./);
  assert.match(text, /depends on which of them governs, and that is not stated here/);
  assert.match(text, /check the official notification/);
  assert.doesNotMatch(text, /(?<!whether )you are (?:not )?eligible|within the limit|above the upper age|over the limit/i);
  const three = unknownRelaxationText({ options: [{ category: "PwBD", max: 40 }, { category: "SC", max: 42 }, { category: "Divyang", max: 45 }] });
  assert.match(three, /40 years \(PwBD\), 42 years \(SC\) and 45 years \(Divyang\)/);
  const instead = unknownRelaxationText({ max: 35, category: "SC, ST", options: [{ category: "PwBD", max: 40 }] });
  assert.match(instead, /^You are past the upper age of 40 years \(PwBD\)\. A relaxation for SC, ST may also apply, but its number of years is not stated here, nor whether the printed upper age already includes it\./);
  assert.doesNotMatch(instead, /(?<!whether )you are (?:not )?eligible|within the limit|above the upper age|over the limit/i);
  assert.doesNotMatch(instead, /\+\s?\d|\d+ years? relaxation/, "no assumed years");
  const source = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.match(source, /options: result\.maxOptions/);
  assert.match(source, /data-max-options/);
});

test("CM12 RU06 correction: a printed figure plus an applicable relaxation without years", () => {
  const SC_ST = { category: "SC, ST and other notified categories", text: "as per Government rules (years not printed)" };
  const l = limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [SC_ST] });
  for (const pwbd of [false, true]) {
    const c = checkAge(l, born(47), "SC", pwbd);
    assert.deepEqual([c.verdict, c.unquantified?.category, maxes(c.maxOptions), c.effectiveMax], ["RELAXATION_UNKNOWN", SC_ST.category, [45], undefined], `PwBD ${pwbd}`);
    assert.equal(verdict(l, 45, "SC", pwbd), "RELAXATION_UNKNOWN", "on the printed figure: the relaxation could still apply");
    assert.equal(verdict(l, 44, "SC", pwbd), "WITHIN_RELAXED", "below the printed figure: unchanged");
  }
  assert.equal(verdict(l, 47, "OBC", false), "TOO_OLD", "the relaxation names SC and ST only; OBC has no printed row: the standard 40");
  // No applicable relaxation without years: the printed figure stays definite.
  const cases: [string, AgeLimit][] = [
    ["no relaxation", limitWith([{ category: "SC", max: 45 }], { max: 40 })],
    ["an explicit denial", limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [{ category: "SC", text: "No relaxation" }, { category: "SC", text: "छूट अनुमन्य नहीं" }] })],
    ["a row for other grounds", limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [{ category: "Ex-servicemen (SC)", text: "as per rules" }] })],
    ["a numeric row (never added to the printed figure)", limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [{ category: "SC/ST", years: 5 }] })],
    ["a disability row without the tick", limitWith([{ category: "SC", max: 45 }], { max: 40, relaxation: [{ category: "PwBD", text: "as per rules" }] })],
  ];
  for (const [name, limit] of cases) assert.equal(verdict(limit, 47, "SC", false), "TOO_OLD", name);
  // A disability relaxation without years applies once PwBD is ticked.
  assert.equal(verdict(cases[4][1], 47, "SC", true), "RELAXATION_UNKNOWN");
  // A disability figure printed for SC itself, and SC's own relaxation without years: past it, left open.
  const ownPwbd = limitWith([{ category: "SC", max: 45 }, { category: "PwBD (SC)", max: 50 }], { max: 40, relaxation: [SC_ST] });
  assert.equal(verdict(ownPwbd, 49, "SC", true), "WITHIN_RELAXED");
  assert.equal(verdict(ownPwbd, 52, "SC", true), "RELAXATION_UNKNOWN");
  // X1 with an unknown OBC relaxation: below both, within; between or past both, left open.
  const x1 = limitWith([{ category: "OBC (NCL)", max: 33 }, { category: "OBC", max: 35 }], { max: 30, relaxation: [{ category: "OBC", text: "as per rules" }] });
  assert.equal(verdict(x1, 32, "OBC", false), "WITHIN_RELAXED");
  assert.equal(verdict(x1, 34, "OBC", false), "RELAXATION_UNKNOWN");
  assert.equal(verdict(x1, 36, "OBC", false), "RELAXATION_UNKNOWN");
  // The job finder: CHECK, not NO.
  const f = ageFor(l, { dobIso: born(47), category: "SC", pwbd: false, qualification: "Graduate" });
  assert.equal(f.verdict, "CHECK");
  assert.match(f.note, /years are not stated/);
  // The wording for the page checker.
  const text = unknownRelaxationText({ max: 40, category: SC_ST.category, options: [{ category: "SC", max: 45 }] });
  assert.match(text, /^You are past the upper age of 45 years \(SC\)\. A relaxation for SC, ST and other notified categories may also apply/);
  assert.doesNotMatch(text, /\+\s?\d|\d+ years? relaxation/, "no assumed years");
});
