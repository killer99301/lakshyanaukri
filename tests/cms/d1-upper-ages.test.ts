// Fast import D1 (owner's GO, 4 Dec 2026): post-wise age limits that print only the upper age.
// The NTPC package ("1. Senior Manager (Finance) 45 years") was skipped whole and the review said "0 left to decide".
// Now: the upper age is read and kept, no minimum is invented, the date the age is counted on is kept or its absence
// (or ambiguity) is said, ranges read as before, and an age the text gives but code cannot read is always said.
// Pure: no database, no AI.
//
//   npx tsx --tsconfig tsconfig.json tests/cms/d1-upper-ages.test.ts

import { suite, test, assert } from "../intelligence/suite";
import { readPostAgeTable, ageAtEnd, ageSectionLine, AGE_NOT_READ } from "@/lib/cms/importer/post-age-table";
import { combineReading, skippedSection } from "@/lib/cms/importer/extract";
import type { AgeCriteria } from "@/types/recruitment-record";

const HEAD = "Post-wise age limit\nName of Post | Age Limit\n";
const POSTS = ["Senior Manager (Finance)", "Manager (Finance)", "Deputy Manager (HR)"];
const table = (ages: string[], head = HEAD) => `${head}${POSTS.map((p, i) => `${i + 1}. ${p} ${ages[i]}`).join("\n")}\n\nEligibility\n`;
const rowsOf = (t: ReturnType<typeof readPostAgeTable>) => t?.rows.map((r) => [r.post, r.min ?? null, r.max]);

function read(text: string) {
  return combineReading({
    content: text, kind: "text" as never, url: "https://example.test/package", organizationId: "ntpc",
    ai: skippedSection("ai", "test"), details: skippedSection("details", "test"),
    pattern: { examPattern: { status: "not_stated" }, syllabus: { status: "not_stated" } } as never,
    article: { values: [], refused: [] }, labelledLines: true,
  });
}
const ageOf = (r: ReturnType<typeof read>) => r.values.find((v) => v.fieldPath === "age");

suite("D1: the table of posts' ages, upper age only");

for (const [id, form] of [["UA01", "45 years"], ["UA02", "Maximum 45 years"], ["UA03", "up to 45 years"], ["UA04", "Max. 45 years"], ["UA05", "Upto 45 yrs"], ["UA06", "Maximum: 45 years"]] as const) {
  test(`${id} "${form}": each post's maximum, no minimum`, () => {
    const ages = [form, form.replace("45", "42"), form.replace("45", "40")];
    const t = readPostAgeTable(table(ages));
    assert.deepEqual(rowsOf(t), [[POSTS[0], null, 45], [POSTS[1], null, 42], [POSTS[2], null, 40]]);
    assert.ok(t!.rows.every((r) => !("min" in r)), "no minimum key at all");
    assert.equal(t!.unread.length, 0);
  });
}

test("UA07 ranges read exactly as before (27-37, 26-36, 24-32)", () => {
  assert.deepEqual(rowsOf(readPostAgeTable(table(["27-37 years", "26-36 years", "24-32 years"]))), [[POSTS[0], 27, 37], [POSTS[1], 26, 36], [POSTS[2], 24, 32]]);
});
test("UA08 a table mixing ranges and upper ages keeps each row as printed", () => {
  assert.deepEqual(rowsOf(readPostAgeTable(table(["21-45 years", "Maximum 42 years", "40 years"]))), [[POSTS[0], 21, 45], [POSTS[1], null, 42], [POSTS[2], null, 40]]);
});
test("UA09 a row that prints only a minimum is not read, and not given a maximum", () => {
  const t = readPostAgeTable(table(["45 years", "42 years", "Minimum 21 years"]))!;
  assert.deepEqual(rowsOf(t), [[POSTS[0], null, 45], [POSTS[1], null, 42]]);
  assert.deepEqual(t.unread.map((u) => u.serial), ["3"]);
});
test("UA10 the age on its own line under the post's name is that post's age, not a new row", () => {
  const t = readPostAgeTable(`${HEAD}1. Senior Manager (Finance)\n45 years\n2. Manager (Finance)\nMaximum 42 years\n3. Deputy Manager (HR)\n18-40 years\n\nEligibility\n`);
  assert.deepEqual(rowsOf(t), [[POSTS[0], null, 45], [POSTS[1], null, 42], [POSTS[2], 18, 40]]);
});
test("UA11 two posts under a post-wise heading are read; under a heading that is no table of posts, fewer than three rows are not", () => {
  assert.deepEqual(rowsOf(readPostAgeTable(`${HEAD}1. Manager (Finance) 42 years\n2. Deputy Manager (HR) 40 years\n\nEligibility\n`)), [[POSTS[1], null, 42], [POSTS[2], null, 40]]);
  assert.equal(readPostAgeTable("Posts: Clerk\nAge Limit\n1. The candidate must have completed 21 years\n\nEligibility\n"), null);
});
test("UA12 implausible upper ages (an experience figure) are not read as ages", () => {
  const t = readPostAgeTable(table(["12 years", "45 years", "42 years"]));
  assert.deepEqual(t?.unread.map((u) => u.serial), ["1"]);
});
test("UA13 ageAtEnd: a range first, then one figure; a minimum alone is said apart", () => {
  assert.deepEqual(ageAtEnd("1. Clerk 18-27 years"), { min: 18, max: 27, at: 9 });
  assert.equal(ageAtEnd("1. Clerk 45 years")?.max, 45);
  assert.equal(ageAtEnd("1. Clerk 45 years")?.min, undefined);
  assert.equal(ageAtEnd("1. Clerk Minimum 21 years")?.minOnly, true);
  assert.equal(ageAtEnd("1. Clerk (see the notice)"), null);
});

suite("D1: in the reading — values, the date the age is counted on, and what cannot be read");

const NTPC = `TEST RECORD NTPC Recruitment 2096\n\n${table(["45 years", "42 years", "40 years"])}Qualification (All posts): CA or CMA\n`;

test("UA20 the NTPC package: age post by post, upper ages only, no overall range invented, said in the notes", () => {
  const v = ageOf(read(NTPC))!;
  const a = v.value as AgeCriteria;
  assert.deepEqual(a.postWise?.map((p) => [p.post, p.min ?? null, p.max]), [[POSTS[0], null, 45], [POSTS[1], null, 42], [POSTS[2], null, 40]]);
  assert.deepEqual([a.min, a.max], [undefined, undefined], "different maxima: no one range for every post");
  assert.ok(a.postWise!.every((p) => !(p.evidence ?? []).some((e) => e.about === "min")), "no minimum in the evidence");
  assert.ok(v.notes?.some((n) => /every post: only the upper age is printed — no minimum age is given or assumed/.test(n)), JSON.stringify(v.notes));
});
test("UA21 no date the age is counted on: said, not guessed", () => {
  const v = ageOf(read(NTPC))!;
  assert.equal((v.value as AgeCriteria).asOf, undefined);
  assert.ok(v.notes?.some((n) => /the text gives no date the age is counted on/.test(n)), JSON.stringify(v.notes));
});
test("UA22 the date printed in the post-wise heading is kept as the date the age is counted on", () => {
  const v = ageOf(read(NTPC.replace("Post-wise age limit\n", "Post-wise age limit (as on 01.01.2096)\n")))!;
  assert.equal((v.value as AgeCriteria).asOf, "2096-01-01");
  assert.ok(!v.notes?.some((n) => /date the age is counted on/.test(n)), JSON.stringify(v.notes));
});
test("UA23 two different dates in the age headings: neither is used, and the ambiguity is said", () => {
  const text = NTPC.replace("Post-wise age limit\n", "Post-wise age limit (as on 01.01.2096)\n") + "\nAge limit (as on 31.03.2096) for the reserved posts\n";
  const v = ageOf(read(text))!;
  assert.equal((v.value as AgeCriteria).asOf, undefined);
  assert.ok(v.notes?.some((n) => /more than one date near the age \(2096-01-01, 2096-03-31\)/.test(n)), JSON.stringify(v.notes));
});
test("UA24 one range for every post (all rows the same) is still the overall range", () => {
  const a = ageOf(read(`${table(["45 years", "45 years", "45 years"])}`))!.value as AgeCriteria;
  assert.deepEqual([a.min, a.max, a.postWise?.length], [undefined, 45, 3]);
  assert.ok(!("min" in a), "no minimum key");
});
test("UA25 a labelled one-line age still reads as before (SSC: 18-27 as on 1 Aug 2096)", () => {
  const a = ageOf(read("Age Limit: 18-27 years as on 1 Aug 2096\n"))!.value as AgeCriteria;
  assert.deepEqual([a.min, a.max, a.asOf], [18, 27, "2096-08-01"]);
});
test("UA26 an age table code cannot read: no age value, and the reason starts with the not-read marker", () => {
  const r = read(`${HEAD}1. Senior Manager (Finance) as per the notice\n2. Manager (Finance) as per the notice\n3. Deputy Manager (HR) as per the notice\n\nEligibility\n`);
  assert.equal(ageOf(r), undefined);
  const why = r.refused.find((x) => x.fieldPath === "age" && x.reason.startsWith(AGE_NOT_READ));
  assert.ok(why && /Post-wise age limit/.test(why.reason), JSON.stringify(r.refused));
});
test("UA27 \"Age Limit: As per rules\": not read, and said", () => {
  const r = read("Age Limit: As per rules of the organisation\n");
  assert.equal(ageOf(r), undefined);
  assert.ok(r.refused.some((x) => x.fieldPath === "age" && x.reason.startsWith(AGE_NOT_READ)), JSON.stringify(r.refused));
});
test("UA28 a text with no age at all says nothing about age (nothing to warn about)", () => {
  const r = read("Last Date to Apply: 10 Dec 2096\nApplication Fee: General Rs. 750\n");
  assert.equal(ageOf(r), undefined);
  assert.ok(!r.refused.some((x) => x.fieldPath === "age"));
  assert.equal(ageSectionLine("Age relaxation as per Government rules"), null, "a relaxation alone is no age limit");
});
