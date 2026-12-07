// ═══════════════════════════════════════════════════════════
// "Check your age": a post recorded as not open to PwBD candidates
// ═══════════════════════════════════════════════════════════
//
// Pure — no DB, no HTTP. Owner-authorised F1 fix (7 Dec 2026). A green age result must not be presented as overall
// eligibility when the chosen post's own rows record that persons with benchmark disabilities are not eligible. The
// restriction is read from that post's own rows only (or the recruitment's, where ages are not set post by post), is
// shown beside the age result as an amber warning, never as a new rejection, and is never applied to other posts or
// other recruitments. The age engine itself is unchanged.
//
// The fixture has the shape of a real post-wise state recruitment (four posts closed to PwBD, two open with their own
// PwBD upper ages, a recruitment-level row naming the four) but synthetic post names: no CMS data.
//
//  PB01  detection: the post's own rows only, never the recruitment row naming some posts
//  PB02  the age engine is unchanged: the restriction is not an age rule
//  PB03  how the age result is shown beside a restriction
//  PB04  every restricted post, PwBD on and off, every category, ages 18-65 (page check)
//  PB05  the job finder: a recruitment of restricted posts only
//  PB06  the job finder: restricted and open posts together
//  PB07  recruitments with no restriction are unchanged
//  PB08  interactions with the unknown-relaxation and category-maximum fixes
//  PB09  a recruitment that does not set ages post by post
//  PB10  the wording and the page source
//  PB11  denial of a benefit is not denial of permission to apply (owner's final guard)
//
//   npx tsx --tsconfig tsconfig.json tests/cms/age-pwbd-restriction.test.ts
// ═══════════════════════════════════════════════════════════

import { suite, test, assert } from "../intelligence/suite";
import type { AgeLimit, AgeRelaxation, PostAgeRange } from "@/types";
import { checkAge, limitForPost, pwbdExclusion, type AgeVerdict, type CasteCategory } from "@/lib/eligibility";
import { ageFor, NOT_OPEN_NOTE, type FinderInput, type PartVerdict } from "@/lib/eligibility-finder";
import { ageResultTone } from "@/components/jobs/EligibilityChecker";
import { readFileSync } from "node:fs";

// Ages are completed years on 1 July 2026: born 15 January of (2026 - age).
const born = (age: number) => `${2026 - age}-01-15`;
const CATS: CasteCategory[] = ["GEN", "EWS", "OBC", "SC", "ST"];
const AGES = Array.from({ length: 48 }, (_, i) => 18 + i);

const EXCLUDED: AgeRelaxation = { category: "Persons with benchmark disability", text: "not eligible for this post" };
const COMMON_MAX = [
  { category: "Others (General/EWS)", max: 35 },
  { category: "SC/SC(A)/ST/MBC/DC/BC(OBCM)/BCM — no maximum age, must not have completed", max: 60 },
  { category: "Ex-Servicemen (Others)", max: 48 },
  { category: "Destitute widows (Others) — no maximum age, must not have completed", max: 60 },
];
const restrictedPost = (post: string): PostAgeRange => ({ post, min: 21, categoryMax: COMMON_MAX, relaxations: [EXCLUDED] });
const openPost = (post: string): PostAgeRange => ({
  post, min: 21,
  categoryMax: [
    ...COMMON_MAX,
    { category: "PwBD Others (General/EWS)", max: 45 },
    { category: "PwBD SC/SC(A)/ST/MBC/DC/BC(OBCM)/BCM — no maximum age, must not have completed", max: 60 },
  ],
});
const RESTRICTED = ["Post R1 (9001)", "Post R2 (9002)", "Post R3 (9003)", "Post R4 (9004)"];
const RECRUITMENT_ROWS: AgeRelaxation[] = [
  { category: "No maximum age limit", text: "means the candidate must not have completed 60 years" },
  { category: "PwBD not eligible", text: `for ${RESTRICTED.join(", ")} (para 4.1)` },
];
const MIXED: AgeLimit = {
  min: 21, asOf: "2026-07-01", relaxation: RECRUITMENT_ROWS,
  postWise: [...RESTRICTED.map(restrictedPost), openPost("Post O1 (9101)"), openPost("Post O2 (9102)")],
};
const ONLY_RESTRICTED: AgeLimit = { ...MIXED, postWise: RESTRICTED.map(restrictedPost) };
/** The same record without any restriction row: what the age alone says. */
const strip = (l: AgeLimit): AgeLimit => ({
  ...l,
  relaxation: l.relaxation?.filter((r) => !/not eligible/i.test(`${r.category} ${r.text}`)),
  postWise: l.postWise?.map((p) => ({ ...p, relaxations: p.relaxations?.filter((r) => r !== EXCLUDED) })),
});
const input = (age: number, category: CasteCategory, pwbd: boolean): FinderInput =>
  ({ dobIso: born(age), category, pwbd, qualification: "Graduate" });
const post = (l: AgeLimit, name: string) => l.postWise!.find((p) => p.post === name)!;
const GREEN = new Set<AgeVerdict>(["WITHIN", "WITHIN_RELAXED"]);
const RED = new Set<AgeVerdict>(["TOO_YOUNG", "TOO_OLD"]);
/** The colour the job page shows: the age verdict, with a recorded restriction beside it. */
const pageColour = (l: AgeLimit, name: string, age: number, c: CasteCategory, pwbd: boolean) => {
  const p = post(l, name);
  const v = checkAge(limitForPost(l, p), born(age), c, pwbd).verdict;
  const restricted = Boolean(pwbdExclusion(l, p, c, pwbd));
  const tone = ageResultTone(v, restricted);
  return { v, restricted, colour: tone.box.includes("emerald") ? "GREEN" : tone.box.includes("red") ? "RED" : "AMBER" };
};

suite("A post recorded as not open to PwBD candidates");

test("PB01 the restriction is read from the post's own rows only", () => {
  for (const name of RESTRICTED) {
    for (const c of CATS) {
      assert.equal(pwbdExclusion(MIXED, post(MIXED, name), c, true)?.text, "not eligible for this post", `${name} ${c}`);
      assert.equal(pwbdExclusion(MIXED, post(MIXED, name), c, false), undefined, "only when PwBD is ticked");
    }
  }
  for (const name of ["Post O1 (9101)", "Post O2 (9102)"]) {
    for (const c of CATS) assert.equal(pwbdExclusion(MIXED, post(MIXED, name), c, true), undefined, `${name}: the recruitment row naming other posts is not read`);
  }
  assert.equal(pwbdExclusion(MIXED, undefined, "GEN", true), undefined, "a post-wise recruitment without a chosen post has none");
  // limitForPost still merges the recruitment row into every post: detection must not read merged rows.
  assert.ok(limitForPost(MIXED, post(MIXED, "Post O1 (9101)")).relaxation?.some((r) => r.category === "PwBD not eligible"));

  const row = (r: AgeRelaxation) => pwbdExclusion({ min: 18, max: 30, asOf: "2026-07-01", relaxation: [r] }, undefined, "SC", true);
  assert.ok(row({ category: "PwBD", text: "Not eligible" }));
  assert.ok(row({ category: "Persons with Benchmark Disabilities", text: "cannot apply for this post" }));
  assert.ok(row({ category: "दिव्यांग", text: "इस पद हेतु अपात्र" }));
  assert.ok(row({ category: "PwBD (SC)", text: "not eligible" }), "a row naming the visitor's own category");
  assert.equal(row({ category: "PwBD (General)", text: "not eligible" }), undefined, "a row naming another category");
  assert.equal(row({ category: "PwBD", text: "No relaxation" }), undefined, "no relaxation is not a restriction");
  assert.equal(row({ category: "PwBD", text: "Not applicable" }), undefined, "not applicable is not a restriction");
  assert.equal(row({ category: "PwBD", text: "Nil" }), undefined);
  assert.equal(row({ category: "PwBD", years: 10, text: "not eligible beyond 10 years" }), undefined, "a row of years is a relaxation");
  assert.equal(row({ category: "Ex-servicemen with disability", text: "not eligible" }), undefined, "other grounds are not asked about");
  assert.equal(row({ category: "SC/ST", text: "not eligible" }), undefined, "only a disability row restricts PwBD candidates");
});

test("PB02 the age engine is unchanged: a restricted post's age result is the age result", () => {
  for (const name of RESTRICTED) {
    for (const c of CATS) {
      for (const age of AGES) {
        for (const pwbd of [false, true]) {
          const withRow = checkAge(limitForPost(MIXED, post(MIXED, name)), born(age), c, pwbd);
          const without = checkAge(limitForPost(strip(MIXED), post(strip(MIXED), name)), born(age), c, pwbd);
          assert.deepEqual(withRow, without, `${name} ${c} ${age} ${pwbd}`);
        }
      }
    }
  }
  const p = limitForPost(MIXED, post(MIXED, "Post R1 (9001)"));
  assert.equal(checkAge(p, born(30), "GEN", true).verdict, "WITHIN");
  assert.equal(checkAge(p, born(40), "GEN", true).verdict, "TOO_OLD", "35 for Others; no PwBD figure on this post");
  assert.ok(GREEN.has(checkAge(p, born(50), "SC", true).verdict), "SC under the printed 60");
  assert.equal(checkAge(p, born(61), "OBC", true).verdict, "TOO_OLD");
  assert.equal(checkAge(p, born(20), "ST", true).verdict, "TOO_YOUNG");
});

test("PB03 beside a restriction an age inside the limit is amber, labelled as the age check only", () => {
  const all: AgeVerdict[] = ["WITHIN", "WITHIN_RELAXED", "CHECK_NOTICE", "TOO_YOUNG", "TOO_OLD", "RELAXATION_UNKNOWN", "UNKNOWN"];
  for (const v of all) {
    const plain = ageResultTone(v, false);
    assert.equal(plain.ageOnly, false, v);
    assert.ok(!plain.title.startsWith("Age check:"), `${v}: unchanged without a restriction`);
    const r = ageResultTone(v, true);
    assert.ok(r.title.startsWith("Age check: "), `${v}: the age result is named as such`);
    assert.ok(!r.box.includes("emerald"), `${v}: never green beside a restriction`);
    assert.equal(r.ageOnly, GREEN.has(v), `${v}: "age check only" line`);
    if (RED.has(v)) assert.ok(r.box.includes("red"), `${v}: a red age result stays red`);
    if (!RED.has(v)) assert.ok(!r.box.includes("red"), `${v}: the restriction adds no red`);
  }
  assert.ok(ageResultTone("WITHIN", false).box.includes("emerald"), "green without a restriction");
});

test("PB04 every restricted post, PwBD on and off, every category, ages 18-65", () => {
  let greenToAmber = 0;
  for (const name of RESTRICTED) {
    for (const c of CATS) {
      for (const age of AGES) {
        const off = pageColour(MIXED, name, age, c, false);
        const offStripped = pageColour(strip(MIXED), name, age, c, false);
        assert.deepEqual(off, offStripped, `${name} ${c} ${age}: PwBD not ticked is unchanged`);
        assert.equal(off.restricted, false);

        const on = pageColour(MIXED, name, age, c, true);
        const onStripped = pageColour(strip(MIXED), name, age, c, true);
        assert.equal(on.v, onStripped.v, "same age verdict");
        assert.equal(on.restricted, true, `${name} ${c} ${age}: warning shown`);
        assert.notEqual(on.colour, "GREEN", `${name} ${c} ${age}: never green`);
        // The restriction never makes a red: red only where the age alone is red.
        assert.equal(on.colour === "RED", onStripped.colour === "RED", `${name} ${c} ${age}: no new red`);
        if (onStripped.colour === "GREEN") greenToAmber++;
      }
    }
  }
  assert.ok(greenToAmber > 0, "the cases that were green are now amber");
  // Within and outside the post's own limits, as the age says.
  assert.equal(pageColour(MIXED, RESTRICTED[0], 30, "GEN", true).colour, "AMBER");
  assert.equal(pageColour(MIXED, RESTRICTED[1], 36, "EWS", true).colour, "RED");
  assert.equal(pageColour(MIXED, RESTRICTED[2], 59, "SC", true).colour, "AMBER");
  assert.equal(pageColour(MIXED, RESTRICTED[3], 20, "ST", true).colour, "RED");
  assert.equal(pageColour(MIXED, RESTRICTED[3], 40, "OBC", false).colour, "GREEN", "without PwBD: OBC under 60");
});

test("PB05 the finder: a recruitment of restricted posts only is never a yes, and never a new no", () => {
  for (const c of CATS) {
    for (const age of AGES) {
      const off = ageFor(ONLY_RESTRICTED, input(age, c, false));
      assert.deepEqual(off, ageFor(strip(ONLY_RESTRICTED), input(age, c, false)), `${c} ${age}: unchanged without PwBD`);
      const on = ageFor(ONLY_RESTRICTED, input(age, c, true));
      const before = ageFor(strip(ONLY_RESTRICTED), input(age, c, true));
      assert.notEqual(on.verdict, "OK", `${c} ${age}`);
      assert.equal(on.verdict === "NO", before.verdict === "NO", `${c} ${age}: no new no`);
      if (before.verdict === "OK") {
        assert.equal(on.verdict, "CHECK");
        assert.ok(on.note.includes("recorded as not open to persons with benchmark disabilities"), on.note);
        assert.ok(on.note.includes("verify the restriction against the official recruitment notification"), on.note);
      }
    }
  }
});

test("PB06 the finder: open posts of the same recruitment are judged on their own", () => {
  for (const c of CATS) {
    for (const age of AGES) {
      const off = ageFor(MIXED, input(age, c, false));
      assert.deepEqual(off, ageFor(strip(MIXED), input(age, c, false)), `${c} ${age}: unchanged without PwBD`);
      const on = ageFor(MIXED, input(age, c, true));
      const openOnly: AgeLimit = { ...MIXED, postWise: MIXED.postWise!.filter((p) => !RESTRICTED.includes(p.post)) };
      const open = ageFor(openOnly, input(age, c, true));
      const before = ageFor(strip(MIXED), input(age, c, true));
      // A yes only from the open posts, exactly as they say on their own.
      assert.equal(on.verdict === "OK", open.verdict === "OK", `${c} ${age}: ${on.note}`);
      assert.equal(on.verdict === "NO", before.verdict === "NO", `${c} ${age}: no new no`);
    }
  }
  // General PwBD, 40: the open posts' own PwBD upper age (45) admits them; the restricted posts are not counted.
  const gen40 = ageFor(MIXED, input(40, "GEN", true));
  assert.equal(gen40.verdict, "OK");
  assert.ok(gen40.note.includes("2 of 6 posts") && gen40.note.includes("4 posts are recorded as not open"), gen40.note);
  // General PwBD, 30: inside every post by age, but only the open two count.
  const gen30 = ageFor(MIXED, input(30, "GEN", true));
  assert.equal(gen30.verdict, "OK");
  assert.ok(gen30.note.includes("2 of 6 posts"), gen30.note);
  // Without PwBD: every post, as before.
  assert.equal(ageFor(MIXED, input(30, "GEN", false)).note, "Your age is within the limit for every post.");
  // General PwBD, 50: past every post either way.
  assert.equal(ageFor(MIXED, input(50, "GEN", true)).verdict, "NO");
});

test("PB07 recruitments with no restriction row are unchanged", () => {
  // The old rule, written out: any post inside → OK; any post that cannot be confirmed → CHECK; otherwise NO.
  const oldRule = (l: AgeLimit, i: FinderInput): PartVerdict => {
    const v = (l.postWise ?? []).map((p) => checkAge(limitForPost(l, p), i.dobIso, i.category, i.pwbd).verdict);
    return v.some((x) => GREEN.has(x)) ? "OK" : v.some((x) => !RED.has(x)) ? "CHECK" : "NO";
  };
  const fixtures: AgeLimit[] = [
    strip(MIXED),
    { min: 18, asOf: "2026-07-01", relaxation: [{ category: "PwBD", years: 10 }, { category: "OBC", years: 3 }],
      postWise: [{ post: "A", min: 18, max: 27 }, { post: "B", min: 21, max: 32, relaxations: [{ category: "SC/ST", years: 5 }] }] },
    { min: 18, asOf: "2026-07-01", relaxation: [{ category: "PwBD", text: "as per rules" }],
      postWise: [{ post: "A", min: 18, max: 30, categoryMax: [{ category: "SC", max: 42 }, { category: "PwBD", max: 40 }] }] },
    { min: 18, asOf: "2026-07-01", postWise: [{ post: "A", min: 18, max: 30, relaxations: [{ category: "PwBD", text: "Not applicable" }] }] },
  ];
  for (const l of fixtures) {
    for (const p of l.postWise!) for (const c of CATS) assert.equal(pwbdExclusion(l, p, c, true), undefined);
    for (const c of CATS) for (const age of AGES) for (const pwbd of [false, true]) {
      const i = input(age, c, pwbd);
      assert.equal(ageFor(l, i).verdict, oldRule(l, i), `${c} ${age} ${pwbd}`);
    }
  }
  // A whole-recruitment limit with no restriction row: the finder says what the age says.
  const flat: AgeLimit = { min: 18, max: 30, asOf: "2026-07-01", relaxation: [{ category: "PwBD", years: 10 }] };
  assert.equal(ageFor(flat, input(35, "GEN", true)).verdict, "OK");
  assert.equal(ageFor(flat, input(45, "GEN", true)).verdict, "NO");
});

test("PB08 with the unknown-relaxation and category-maximum fixes", () => {
  // A restricted post that also prints a relaxation without years: still "cannot be determined", plus the warning.
  const unknownRows: AgeLimit = { min: 18, asOf: "2026-07-01", postWise: [{ post: "X", min: 18, max: 30,
    relaxations: [EXCLUDED, { category: "SC/ST", text: "as per government rules" }] }] };
  const x = post(unknownRows, "X");
  assert.equal(checkAge(limitForPost(unknownRows, x), born(33), "SC", true).verdict, "RELAXATION_UNKNOWN");
  assert.ok(pwbdExclusion(unknownRows, x, "SC", true));
  assert.equal(ageFor(unknownRows, input(33, "SC", true)).verdict, "CHECK");
  assert.equal(ageFor(unknownRows, input(25, "SC", true)).verdict, "CHECK", "inside by age, restricted: not a yes");
  assert.equal(ageFor(unknownRows, input(25, "SC", false)).verdict, "OK");
  // A restricted post whose figures could each govern: amber stays amber, green turns amber, red stays red.
  const options: AgeLimit = { min: 18, asOf: "2026-07-01", postWise: [{ post: "Y", min: 18, max: 30,
    categoryMax: [{ category: "SC", max: 42 }, { category: "PwBD", max: 40 }], relaxations: [EXCLUDED] }] };
  const colour = (age: number) => pageColour(options, "Y", age, "SC", true).colour;
  assert.deepEqual([colour(39), colour(41), colour(43)], ["AMBER", "AMBER", "RED"]);
  assert.equal(pageColour(options, "Y", 41, "SC", false).colour, "GREEN", "without PwBD: SC's own 42");
});

test("PB09 a recruitment that does not set ages post by post reads its own rows", () => {
  const flat: AgeLimit = { min: 18, max: 30, asOf: "2026-07-01", relaxation: [{ category: "SC/ST", years: 5 }, EXCLUDED] };
  assert.ok(pwbdExclusion(flat, undefined, "GEN", true));
  const yes = ageFor(flat, input(25, "GEN", true));
  assert.equal(yes.verdict, "CHECK");
  assert.equal(yes.note, `Your age is within the limit. ${NOT_OPEN_NOTE("recruitment")}`);
  assert.equal(ageFor(flat, input(33, "SC", true)).verdict, "CHECK", "inside with the SC relaxation: not a yes");
  assert.equal(ageFor(flat, input(40, "GEN", true)).verdict, "NO", "past the limit by age: unchanged");
  assert.equal(ageFor(flat, input(25, "GEN", false)).verdict, "OK", "without PwBD: unchanged");
  assert.equal(ageFor(flat, input(40, "GEN", false)).verdict, "NO");
});

test("PB10 the owner's wording, and the page reads the chosen post only", () => {
  assert.equal(NOT_OPEN_NOTE("post"),
    "This post is recorded as not open to persons with benchmark disabilities. Please verify the restriction against the official recruitment notification before applying.");
  const src = readFileSync("src/components/jobs/EligibilityChecker.tsx", "utf8");
  assert.ok(src.includes("pwbdExclusion(ageLimit, chosen, category, pwbd)"), "the chosen post's own rows");
  assert.ok(src.includes("(posts.length === 0 || chosen)"), "no restriction before a post is chosen");
  assert.ok(src.includes("data-pwbd-restriction") && src.includes("data-age-only"));
});

test("PB11 denial of a benefit is not denial of permission to apply", () => {
  const onPost = (r: AgeRelaxation, c: CasteCategory = "GEN") => {
    const p: PostAgeRange = { post: "Z", min: 18, max: 30, relaxations: [r] };
    return pwbdExclusion({ min: 18, asOf: "2026-07-01", postWise: [p] }, p, c, true);
  };
  const onJob = (r: AgeRelaxation) => pwbdExclusion({ min: 18, max: 30, asOf: "2026-07-01", relaxation: [r] }, undefined, "GEN", true);
  // The owner's three benefit denials and "no age relaxation": none of them closes the post, on a post or a whole job.
  for (const r of [
    { category: "PwBD", text: "not eligible for additional age relaxation" },
    { category: "PwBD", text: "Not eligible for fee concession" },
    { category: "PwBD", text: "no age relaxation" },
    { category: "PwBD not eligible for additional age relaxation" },
    { category: "Persons with Benchmark Disabilities", text: "not eligible for any further relaxation" },
    { category: "PwBD", text: "not eligible for exemption from fees" },
    { category: "PwBD", text: "not eligible for reservation" },
    { category: "दिव्यांग", text: "आयु सीमा में छूट हेतु अपात्र" },
  ] as AgeRelaxation[]) {
    assert.equal(onPost(r), undefined, `post: ${r.category} ${r.text ?? ""}`);
    assert.equal(onJob(r), undefined, `job: ${r.category} ${r.text ?? ""}`);
  }
  // The post-level exclusion stays one, in each wording the record uses.
  assert.ok(onPost(EXCLUDED), "Persons with benchmark disability: not eligible for this post");
  assert.ok(onPost({ category: "PwBD not eligible", text: "for this post" }));
  assert.ok(onJob({ category: "PwBD", text: "Not eligible" }));
  for (const name of RESTRICTED) for (const c of CATS) assert.ok(pwbdExclusion(MIXED, post(MIXED, name), c, true), `${name} ${c}`);
  // A benefit row changes nothing: no warning on the page, no restriction note in the finder, a yes stays a yes.
  const benefit: AgeLimit = { min: 18, asOf: "2026-07-01", postWise: [{ post: "Z", min: 18, max: 30,
    relaxations: [{ category: "PwBD", text: "not eligible for additional age relaxation" }] }] };
  for (const c of CATS) for (const age of AGES) {
    assert.equal(pageColour(benefit, "Z", age, c, true).restricted, false, `${c} ${age}`);
    assert.ok(!ageFor(benefit, input(age, c, true)).note.includes("not open to persons"), `${c} ${age}`);
  }
  assert.equal(ageFor(benefit, input(25, "GEN", true)).verdict, "OK", "inside the limit: still a yes");
  assert.equal(pageColour(benefit, "Z", 25, "GEN", true).colour, "GREEN");
});
