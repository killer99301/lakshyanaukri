// ═══════════════════════════════════════════════════════════
// Eligibility Engine 2.0, Phase P1: how eligibility results are worded
// ═══════════════════════════════════════════════════════════
//
// Owner-authorised P1 (7 Dec 2026): presentation only. Passing the age check, or the age and basic qualification
// checks, is never presented as full eligibility to apply. The verdicts themselves come unchanged from
// eligibility.ts and eligibility-finder.ts. Pure: no browser, no network, no CMS data (synthetic fixtures only).
//
//  P101  every age verdict and finder part maps to one of three states, and the mapping follows the verdict
//  P102  no public wording claims that a visitor can apply
//  P103  the finder's groups: partial checks are named as partial
//  P104  a finder card names each check in words, and lists other requirements as not assessed
//  P105  a qualification not on record is never shown as checked
//  P106  a recorded PwBD restriction stays visible on the card and on the job page
//  P107  an unstated or ambiguous relaxation keeps its uncertainty wording
//  P108  posts keep their own age requirements on the card
//  P109  the job page: an age inside the limit is followed by "overall eligibility not yet confirmed"
//  P110  the "other requirements" list: possible conditions only, nothing claimed as checked
//  P111  screen readers: labels are text, icons are hidden, results are announced
//  P112  the first finder group is accurate where a job states no age limit
//  P113  PwBD: not assessed in full, while a recorded post restriction is flagged separately
//
//   npx tsx --tsconfig tsconfig.json tests/cms/ee2-p1-wording.test.tsx
// ═══════════════════════════════════════════════════════════

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { suite, test, assert } from "../intelligence/suite";
import type { AgeLimit, AgeRelaxation, PostAgeRange, Qualification } from "@/types";
import type { AgeVerdict } from "@/lib/eligibility";
import {
  NOT_OPEN_NOTE, ageFor, assessJob, qualificationFor,
  type FinderInput, type FinderJob, type FinderPart, type FinderResult, type PartVerdict,
} from "@/lib/eligibility-finder";
import {
  AGE_STATUS_LABEL, FINDER_GROUP_TEXT, OTHER_REQUIREMENTS, OTHER_REQUIREMENTS_CARD, OVERALL_NOT_CONFIRMED,
  PWBD_ITEM, QUALIFICATION_STATUS_LABEL, ageStatusOf, partStatusOf,
} from "@/lib/eligibility-wording";
import { ResultCard } from "@/app/(main)/eligibility/EligibilityFinderClient";
import { EligibilityChecker } from "@/components/jobs/EligibilityChecker";
import { OtherRequirementsNotAssessed } from "@/components/jobs/OtherRequirementsNotAssessed";

const TODAY = "2026-12-07";
const me = (over: Partial<FinderInput> = {}): FinderInput => ({ dobIso: "2000-06-15", category: "GEN", pwbd: false, qualification: "Graduate", ...over });
const job = (over: Partial<FinderJob> = {}): FinderJob => ({
  kind: "government", slug: "test-job", title: "Test Recruitment 2026", organizationName: "Test Board",
  qualification: "Graduate", ageLimit: { min: 18, max: 32, asOf: "2026-08-01" }, closeDate: "2026-12-31", openDate: "2026-11-01", ...over,
});
const card = (r: FinderResult) => renderToStaticMarkup(<ResultCard result={r} today={TODAY} />);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");

const AGE_VERDICTS: AgeVerdict[] = ["WITHIN", "WITHIN_RELAXED", "CHECK_NOTICE", "TOO_YOUNG", "TOO_OLD", "RELAXATION_UNKNOWN", "UNKNOWN"];
const CLAIM = /likely apply|you can apply|can i apply|i can apply|you are eligible(?! depends)|you qualify|eligible to apply/i;

suite("Eligibility Engine 2.0 — P1 wording");

test("P101 three states, following the verdicts", () => {
  const expected: Record<AgeVerdict, string> = {
    WITHIN: "MEETS", WITHIN_RELAXED: "MEETS", TOO_YOUNG: "DOES_NOT_MEET", TOO_OLD: "DOES_NOT_MEET",
    CHECK_NOTICE: "CANNOT_DETERMINE", RELAXATION_UNKNOWN: "CANNOT_DETERMINE", UNKNOWN: "CANNOT_DETERMINE",
  };
  for (const v of AGE_VERDICTS) assert.equal(ageStatusOf(v), expected[v], v);
  const parts: Record<PartVerdict, string> = { OK: "MEETS", NO: "DOES_NOT_MEET", CHECK: "CANNOT_DETERMINE" };
  for (const v of Object.keys(parts) as PartVerdict[]) assert.equal(partStatusOf(v), parts[v], v);
  assert.equal(AGE_STATUS_LABEL.MEETS, "Meets the age requirement");
  assert.equal(AGE_STATUS_LABEL.DOES_NOT_MEET, "Does not meet the age requirement");
  assert.equal(AGE_STATUS_LABEL.CANNOT_DETERMINE, "Cannot determine automatically");
  assert.equal(QUALIFICATION_STATUS_LABEL.MEETS, "Appears to meet the minimum level on record");
});

test("P102 no public wording claims that a visitor can apply", () => {
  const files = [
    "src/lib/eligibility-wording.ts",
    "src/app/(main)/eligibility/EligibilityFinderClient.tsx",
    "src/app/(main)/eligibility/page.tsx",
    "src/components/jobs/EligibilityPromo.tsx",
    "src/components/jobs/OtherRequirementsNotAssessed.tsx",
    "src/app/(main)/tools/page.tsx",
    "src/lib/constants.ts",
  ];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    // Comments may describe the old wording; strings shown to visitors may not.
    const shown = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(shown, CLAIM, f);
  }
  const home = readFileSync("src/app/(main)/HomePageClient.tsx", "utf8");
  assert.ok(!home.includes("Check my eligibility"), "home: the button names what is checked");
  // The job page's age box says what it is not, never that the visitor can apply.
  const checker = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8").replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/g, "");
  for (const m of checker.match(/[^.\n]*can apply[^.\n]*/gi) ?? []) assert.match(m, /does not mean you can apply|who can apply/i, m);
  for (const group of Object.values(FINDER_GROUP_TEXT)) assert.doesNotMatch(`${group.title} ${group.blurb}`, CLAIM);
});

test("P103 the finder's groups name partial checks as partial", () => {
  assert.equal(FINDER_GROUP_TEXT.ELIGIBLE.title, "Age and basic qualification appear to meet the requirements checked");
  assert.match(FINDER_GROUP_TEXT.ELIGIBLE.blurb, /not a full eligibility check/);
  assert.match(FINDER_GROUP_TEXT.ELIGIBLE.blurb, /official notification/);
  assert.equal(FINDER_GROUP_TEXT.CHECK.title, "Cannot be determined automatically");
  assert.equal(FINDER_GROUP_TEXT.NOT_ELIGIBLE.title, "Does not meet a requirement checked");
  const src = readFileSync("src/app/(main)/eligibility/EligibilityFinderClient.tsx", "utf8");
  assert.ok(!src.includes("You can likely apply") && !src.includes("Not for you this time"), "the old headings are gone");
  assert.ok(src.includes("FINDER_GROUP_TEXT.ELIGIBLE") && src.includes("FINDER_GROUP_TEXT.CHECK") && src.includes("FINDER_GROUP_TEXT.NOT_ELIGIBLE"));
});

test("P104 a finder card names each check and leaves the rest as not assessed", () => {
  const eligible = assessJob(job(), me());
  assert.equal(eligible.verdict, "ELIGIBLE");
  const t = text(card(eligible));
  assert.match(t, /Age: Meets the age requirement\. Your age is within the limit\./);
  assert.match(t, /Basic qualification: Appears to meet the minimum level on record\. You hold the qualification asked for \(Graduate\)\./);
  assert.match(t, new RegExp(`Other requirements: ${OTHER_REQUIREMENTS_CARD.replace(/\./g, "\\.")}`));
  assert.doesNotMatch(t, CLAIM);

  const ruledOut = assessJob(job(), me({ dobIso: "1980-01-01" }));
  assert.equal(ruledOut.verdict, "NOT_ELIGIBLE");
  const r = text(card(ruledOut));
  assert.match(r, /Age: Does not meet the age requirement\. You are above the upper age limit\./);
  assert.ok(!r.includes("Other requirements:"), "a job ruled out on a check is not sent to the notice for more");

  const lowQual = assessJob(job(), me({ qualification: "12th Pass" }));
  assert.match(text(card(lowQual)), /Basic qualification: Does not meet the minimum level on record\. This job asks for a degree\./);

  const privateJob = assessJob(job({ kind: "private", ageLimit: undefined }), me());
  assert.match(text(card(privateJob)), /Age: No age limit stated\. No age limit is stated for this job\./);
});

test("P105 a qualification not on record is never shown as checked", () => {
  const held: Qualification[] = ["10th Pass", "12th Pass", "ITI", "Diploma", "Graduate", "Post Graduate"];
  for (const q of held) {
    const part = qualificationFor("" as Qualification, q);
    assert.equal(part.verdict, "CHECK", q);
    const r = assessJob(job({ qualification: "" as Qualification }), me({ qualification: q }));
    assert.notEqual(r.verdict, "ELIGIBLE", q);
    const t = text(card(r));
    assert.match(t, /Basic qualification: Cannot determine automatically\. The qualification for this job is not on record yet\./, q);
    assert.ok(!t.includes(QUALIFICATION_STATUS_LABEL.MEETS), q);
  }
  // A job where every post asks for its own named qualification: never "appears to meet".
  const specific = assessJob(job({ qualification: "12th Pass", specific: true }), me());
  assert.equal(specific.qualification.verdict, "CHECK");
  assert.match(text(card(specific)), /Basic qualification: Cannot determine automatically\./);
});

// The F1 fixture shape (synthetic post names): four posts closed to PwBD, two open with their own PwBD upper ages.
const EXCLUDED: AgeRelaxation = { category: "Persons with benchmark disability", text: "not eligible for this post" };
const COMMON_MAX = [{ category: "Others (General/EWS)", max: 35 }, { category: "Ex-Servicemen (Others)", max: 48 }];
const restrictedPost = (post: string): PostAgeRange => ({ post, min: 21, categoryMax: COMMON_MAX, relaxations: [EXCLUDED] });
const ONLY_RESTRICTED: AgeLimit = { min: 21, asOf: "2026-07-01", postWise: ["Post R1", "Post R2"].map(restrictedPost) };

test("P106 a recorded PwBD restriction stays visible", () => {
  const input = me({ dobIso: "1996-01-15", pwbd: true });
  const age = ageFor(ONLY_RESTRICTED, input);
  assert.equal(age.verdict, "CHECK", "the finder's verdict is unchanged: never a yes, never a no");
  const r = assessJob(job({ ageLimit: ONLY_RESTRICTED }), input);
  assert.equal(r.verdict, "CHECK");
  const t = text(card(r));
  assert.match(t, /Age: Cannot determine automatically\./);
  assert.match(t, /recorded as not open to persons with benchmark disabilities/);
  assert.match(t, /verify the restriction against the official recruitment notification/);
  // The job page keeps its restriction box and its "age check only" line.
  const src = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.ok(src.includes("data-pwbd-restriction") && src.includes("data-age-only"));
  assert.ok(src.includes("NOT_OPEN_NOTE(chosen ? \"post\" : \"recruitment\")"));
  assert.ok(NOT_OPEN_NOTE("post").startsWith("This post is recorded as not open to persons with benchmark disabilities."));
});

test("P107 an unstated or ambiguous relaxation keeps its uncertainty", () => {
  const limit: AgeLimit = { min: 18, max: 40, asOf: "2026-07-01", relaxation: [{ category: "SC/ST" }] };
  const r = assessJob(job({ ageLimit: limit }), me({ dobIso: "1983-01-01", category: "SC" }));
  assert.equal(r.age.verdict, "CHECK");
  const t = text(card(r));
  assert.match(t, /Age: Cannot determine automatically\./);
  assert.match(t, /years are not stated/);
  assert.doesNotMatch(t, /Does not meet the age requirement|Meets the age requirement/);
  const src = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.match(src, /RELAXATION_UNKNOWN: \{[\s\S]*?title: "Eligibility cannot be determined automatically"/, "the job page title is kept");
});

test("P108 posts keep their own age requirements on the card", () => {
  const posts: AgeLimit = {
    asOf: "2026-08-01",
    postWise: [
      { post: "Post A", min: 18, max: 25 },
      { post: "Post B", min: 21, max: 30 },
      { post: "Post C", min: 18, max: 40 },
    ],
  };
  const r = assessJob(job({ ageLimit: posts }), me({ dobIso: "1990-01-01" }));
  assert.equal(r.age.verdict, "OK");
  assert.match(text(card(r)), /Age: Meets the age requirement\. Your age is within the limit for 1 of 3 posts: Post C\./);
  const none = assessJob(job({ ageLimit: posts }), me({ dobIso: "1970-01-01" }));
  assert.match(text(card(none)), /Age: Does not meet the age requirement\. Your age is outside the limit for every post\./);
});

test("P109 the job page: an age inside the limit is not overall eligibility", () => {
  assert.equal(OVERALL_NOT_CONFIRMED.title, "Overall eligibility not yet confirmed");
  assert.match(OVERALL_NOT_CONFIRMED.ageOnly, /checks your age only/);
  const src = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.ok(src.includes('ageStatusOf(result.verdict) === "MEETS" && !tone.ageOnly'), "shown for every age inside the limit without a restriction");
  assert.ok(src.includes("data-overall-not-confirmed"));
  assert.ok(src.includes("Age assessment: {AGE_STATUS_LABEL[ageStatusOf(result.verdict)]}"));
  // Before any date of birth: what the box checks and what it does not.
  const html = renderToStaticMarkup(<EligibilityChecker ageLimit={{ min: 18, max: 32, asOf: "2026-08-01" }} />);
  const t = text(html);
  assert.match(t, /This checks your age only, using the limits shown above\. It does not check your qualification/);
  assert.match(t, /Other requirements not assessed/);
  assert.doesNotMatch(t, CLAIM);
});

test("P110 other requirements: possible conditions, nothing claimed as checked", () => {
  const t = text(renderToStaticMarkup(<OtherRequirementsNotAssessed />));
  assert.match(t, /These were not checked\. Not every job has them/);
  for (const item of OTHER_REQUIREMENTS.items) assert.ok(t.includes(item.replace(/&/g, "&")), item);
  for (const word of ["PwBD", "subjects", "Experience", "Physical and medical", "Gender or domicile"]) assert.ok(t.includes(word), word);
  assert.doesNotMatch(t, /\b(?:required|mandatory|you must)\b/i, "nothing is stated as a requirement of every job");
});

test("P111 screen readers: labels are text, icons are hidden, results are announced", () => {
  const html = card(assessJob(job(), me()));
  assert.ok(/<dl[\s>]/.test(html) && (html.match(/<dt/g) ?? []).length === 3 && (html.match(/<dd/g) ?? []).length === 3, "three named checks");
  for (const svg of html.match(/<svg[^>]*>/g) ?? []) assert.match(svg, /aria-hidden="true"/, "icons carry no meaning of their own");
  const finder = readFileSync("src/app/(main)/eligibility/EligibilityFinderClient.tsx", "utf8");
  assert.ok(finder.includes('aria-live="polite"'), "results are announced");
  const checker = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.ok(checker.includes('role="note" data-overall-not-confirmed'));
  const part: FinderPart = { verdict: "CHECK", note: "x" };
  assert.match(text(card({ job: job(), verdict: "CHECK", age: part, qualification: part })), /Age: Cannot determine automatically\. x Basic qualification: Cannot determine automatically\. x/);
});

test("P112 the first finder group is accurate where a job states no age limit", () => {
  const blurb = FINDER_GROUP_TEXT.ELIGIBLE.blurb;
  // Never "within the limit" alone: a job in this group may state no age limit at all.
  assert.doesNotMatch(blurb, /^Your age is within the limit and/);
  assert.match(blurb, /within the age limit on record, or the job states no age limit/);
  // The qualification half still says what is compared: the lowest level on record.
  assert.match(blurb, /at least the lowest qualification level on record/);
  assert.match(blurb, /not a full eligibility check/);
  // Such a job really does land in this group, with its age said as "No age limit stated" (the verdict is the finder's).
  for (const kind of ["private", "internship"] as const) {
    const r = assessJob(job({ kind, ageLimit: undefined }), me());
    assert.equal(r.verdict, "ELIGIBLE", kind);
    const t = text(card(r));
    assert.match(t, /Age: No age limit stated\./, kind);
    assert.doesNotMatch(t, /Meets the age requirement|within the limit/, kind);
  }
  // A government job with no age limit on record stays undetermined, as before.
  assert.equal(assessJob(job({ ageLimit: undefined }), me()).verdict, "CHECK");
});

test("P113 PwBD: not assessed in full, while a recorded post restriction is flagged separately", () => {
  assert.match(PWBD_ITEM, /^Disability \(PwBD\) conditions in full\./);
  assert.match(PWBD_ITEM, /Only a PwBD restriction already recorded for a post is flagged, and it is shown separately/);
  assert.equal(OTHER_REQUIREMENTS.items[0], PWBD_ITEM);
  const t = text(renderToStaticMarkup(<OtherRequirementsNotAssessed />));
  assert.ok(t.includes(PWBD_ITEM), "the list carries the PwBD line");
  assert.ok(!t.includes("Disability (PwBD) conditions for each post"), "the old line, which read as nothing being checked, is gone");
  // The separate flag is still there, unchanged: the finder's CHECK verdict and the job page's restriction box.
  const input = me({ dobIso: "1996-01-15", pwbd: true });
  assert.equal(assessJob(job({ ageLimit: ONLY_RESTRICTED }), input).verdict, "CHECK");
  assert.match(text(card(assessJob(job({ ageLimit: ONLY_RESTRICTED }), input))), /recorded as not open to persons with benchmark disabilities/);
  const src = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.ok(src.includes("data-pwbd-restriction"));
});
