// The owner's rule (25 Dec 2026) for text pasted into Smart intake: every
// meaningful line is read into its field, kept for review, or named as left
// out. Nothing goes without a word, and no value is guessed to avoid it.
// Pure: combineReading with the AI off; no database, no network.
//
//   npx tsx --tsconfig tsconfig.json tests/cms/no-silent-loss.test.tsx

import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import { ReviewPanel } from "@/app/admin/cms/import/ReviewPanel";
import { combineReading, skippedSection, type SourceReading } from "@/lib/cms/importer/extract";
import { readFeeLines } from "@/lib/cms/importer/fee-table";
import { LINES_NOT_READ, topicOf } from "@/lib/cms/importer/unread-lines";
import { AI_NOT_USED } from "@/lib/cms/ai-assist";
import type { AgeCriteria, FeeRow } from "@/types/recruitment-record";

const read = (content: string, labelledLines = true) => combineReading({ content, kind: "html", url: "", organizationId: "x", labelledLines,
  ai: skippedSection("ai", AI_NOT_USED), details: skippedSection("details", AI_NOT_USED), pattern: skippedSection("pattern", AI_NOT_USED),
  article: { values: [], refused: [], links: [] } as never });
const val = (r: SourceReading, f: string) => r.values.find((v) => v.fieldPath === f);
const table = (r: SourceReading) => (val(r, "financial.feeTable")?.value ?? []) as FeeRow[];
const why = (r: SourceReading, f?: string) => r.refused.filter((x) => !f || x.fieldPath === f).map((x) => x.reason).join(" | ");
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Said somewhere the admin sees: in a value, its quote or notes, or a reason. Checked here on its own, not with the reader's code. */
const isSaid = (r: SourceReading, words: string) => squash(JSON.stringify([r.values, r.refused])).includes(squash(words));

const FEES = "Application Fee: General/OBC Rs 600, SC/ST/PwBD Rs 100";

suite("No silent loss A: fee exemptions");

const GROUPS: Array<[string, string]> = [
  ["Women", "women"], ["Female", "women"], ["Ex-servicemen", "esm"], ["Ex-Serviceman", "esm"], ["Transgender", "transgender"],
  ["Departmental", "other"], ["Minority", "other"], ["BPL", "other"],
];
const WORDINGS: Array<(g: string) => string> = [
  (g) => `${g} candidates are exempted from payment of fee.`,
  (g) => `${g} candidates are exempt from the application fee`,
  (g) => `No fee for ${g} candidates`,
  (g) => `${g} candidates need not pay any fee.`,
  (g) => `${g} candidates are not required to pay the examination fee.`,
  (g) => `${g} candidates do not have to pay the application fee.`,
  (g) => `- ${g}: Nil`,
  (g) => `- ${g} candidates: Exempted`,
];
test("A1 one group in eight wordings, right under the fee line: its own row in the fee table, with no fee", () => {
  for (const [name, group] of GROUPS) for (const w of WORDINGS) {
    const r = read(`${FEES}\n${w(name)}`);
    const row = table(r).find((x) => x.groups.includes(group as never));
    assert.ok(row && row.amount === 0 && row.exempt === true, `${w(name)}: ${JSON.stringify(table(r))} ${why(r)}`);
    assert.equal(row!.category.replace(/\s+/g, " "), name, `the category as written: ${w(name)}`);
    assert.deepEqual([val(r, "financial.feeGeneral")?.value, val(r, "financial.feeSCST")?.value], [600, 100], w(name));
  }
});
test("A2 the same sentences far from the fee line, or with no fee line at all: read or named, never dropped", () => {
  for (const [name] of GROUPS) for (const w of WORDINGS.slice(0, 6)) {
    for (const text of [`${FEES}\n\nSelection: Interview\n${w(name)}`, `Selection: Interview\n${w(name)}`]) {
      const r = read(text);
      assert.ok(table(r).some((x) => x.category === name && x.exempt) || isSaid({ ...r, values: [] }, w(name)), `${text}: ${JSON.stringify(r.refused)}`);
    }
  }
});
test("A3 the reported line beside fees that make no clean table is named under the fees", () => {
  const r = read("Fee: General Rs 600, OBC Rs 400, SC/ST Rs 100, PwBD exempted\nApplication fee: Rs 250\nWomen candidates are exempted from payment of fee.");
  assert.equal(val(r, "financial.feeTable"), undefined, "“Rs 250” for nobody makes no table");
  assert.match(why(r, "financial.feeSCST"), /“Women candidates are exempted from payment of fee\.”: a fee for a group the job's fee fields do not hold/);
});
test("A4 SC, ST, PwBD, EWS and OBC exemptions as sentences: a fee of 0 where nothing disagrees, else both are named", () => {
  assert.equal(val(read("SC/ST/PwBD candidates are exempted from payment of fee."), "financial.feeSCST")?.value, 0);
  assert.equal(val(read("Candidates belonging to Scheduled Castes, Scheduled Tribes and Persons with Benchmark Disabilities are exempted from payment of fee."), "financial.feeSCST")?.value, 0);
  const clash = read(`${FEES}\nSC/ST candidates are exempted from payment of fee.`);
  assert.equal(val(clash, "financial.feeSCST"), undefined);
  assert.match(why(clash, "financial.feeSCST"), /more than one fee.*“SC\/ST\/PwBD Rs 100”.*“SC\/ST candidates are exempted/);
  for (const line of ["EWS candidates are exempted from payment of fee.", "OBC candidates are exempted from payment of fee."]) {
    const r = read(`${FEES}\n${line}`);
    assert.equal(val(r, "financial.feeGeneral"), undefined, line);
    assert.ok(isSaid({ ...r, values: [] }, line), line);
  }
});
test("A5 a group alone, whose fee neither summary field can take: named (EWS, OBC, PwBD), never widened", () => {
  for (const [line, f] of [["Application Fee: EWS exempted", "financial.feeGeneral"], ["Application Fee: OBC Rs 400", "financial.feeGeneral"], ["Application Fee: PwBD Nil", "financial.feeSCST"]] as const) {
    const r = read(line);
    assert.ok(!r.values.some((v) => v.fieldPath.startsWith("financial.")), line);
    assert.match(why(r, f), /not in the two summary fees/, line);
  }
  assert.match(val(read("Application Fee: SC Rs 100"), "financial.feeSCST")?.doubt ?? "", /ST and PwBD are not stated/);
});
test("A6 combined lines: every group is in a row or named", () => {
  const r = read("Application Fee: Rs 500 for all candidates; women, SC, ST, PwBD, ESM and transgender: Nil");
  assert.deepEqual(table(r).map((x) => [x.amount, [...x.groups].sort()]), [[500, ["all"]], [0, ["esm", "pwbd", "sc", "st", "transgender", "women"]]]);
  const mixed = read("Application Fee: General/OBC Rs 600, SC, ST and departmental candidates exempted");
  assert.ok(table(mixed).some((x) => /departmental/i.test(x.category)), JSON.stringify(table(mixed)));
  const two = read(`${FEES}\nWomen, minorities and transgender candidates are exempted from payment of fee. Bank charges are extra.`);
  assert.ok(isSaid({ ...two, values: [] }, "Women, minorities and transgender candidates are exempted from payment of fee"));
  assert.ok(isSaid(two, "Bank charges are extra"));
  const other = read(`${FEES}\nSC/ST candidates of Tripura and tea garden workers are exempted from payment of fee.`);
  assert.ok(isSaid({ ...other, values: [] }, "tea garden workers"), "a group in no list is still named");
});
test("A7 not an exemption, or not a plain one: no fee of 0 is read, and the line is named", () => {
  for (const line of ["Women candidates are not exempted from the fee.", "Women candidates get 50% concession in fee.", "Fee concession for minorities as per rules",
    "No fee will be refunded to SC/ST candidates.", "Partial fee exemption for women candidates.", "Fee exemption: Women, SC, ST", "There is no exemption of fee for women."]) {
    const r = read(`${FEES}\n${line}`);
    assert.ok(!r.values.some((v) => v.value === 0) && !table(r).some((x) => x.exempt), `${line}: ${JSON.stringify(r.values)}`);
    assert.ok(isSaid({ ...r, values: [] }, line.replace(/^Fee exemption: /, "")), `${line}: ${why(r)}`);
  }
});
test("A8 “except” and two fees in one clause are never given to the groups they name", () => {
  for (const line of ["Application Fee: All candidates except women, SC and ST Rs 500", "Application Fee: Rs 500 (except SC/ST/Women)"]) {
    const r = read(line);
    assert.deepEqual([val(r, "financial.feeGeneral"), val(r, "financial.feeSCST")], [undefined, undefined], line);
    assert.deepEqual(table(r).map((x) => [x.groups, x.amount, [...(x.exceptGroups ?? [])].sort()]), [[["all"], 500, ["sc", "st", "women"]]], line);
  }
  const both = read("Application Fee: All candidates Rs 500, except SC/ST/PwBD/Female Rs 250");
  assert.deepEqual([val(both, "financial.feeGeneral")?.value, val(both, "financial.feeSCST")?.value, table(both).map((x) => x.amount)], [500, 250, [500, 250]]);
  for (const line of ["Application Fee: All candidates except SC/ST Rs 500", "Application Fee: General Rs 600 and SC/ST exempted"]) {
    const r = read(line);
    assert.ok(!r.values.some((v) => v.fieldPath.startsWith("financial.")), `${line}: ${JSON.stringify(r.values)}`);
    assert.match(why(r), /no amount or plain exemption could be read/, line);
  }
  const cells = read("Application Fee: General Rs 600 | SC/ST Rs 100 | Women Nil");
  assert.deepEqual([val(cells, "financial.feeGeneral")?.value, val(cells, "financial.feeSCST")?.value], [600, 100], "cells of one line are clauses of their own");
});
test("A9 a condition on an exemption is named beside it", () => {
  const r = read("Application Fee: General/OBC Rs 600, SC/ST/PwBD exempted on producing a certificate");
  assert.equal(val(r, "financial.feeSCST")?.value, 0);
  assert.match(why(r, "financial.feeSCST"), /the words “on producing certificate” are not part of any fee offered/);
});
test("A10 when the table cannot hold a sentence, the table says it is incomplete and is not a clean value", () => {
  const r = read("Application Fee: General Rs 600, SC/ST Rs 100, Women Nil\n\nSelection: Interview\nEx-servicemen are exempted from payment of fee if they apply for the first time.");
  assert.ok(table(r).some((x) => x.groups.includes("women")));
  assert.match(val(r, "financial.feeTable")?.doubt ?? "", /Ex-servicemen are exempted .* not in these rows/);
  assert.ok(isSaid({ ...r, values: [] }, "Ex-servicemen are exempted from payment of fee if they apply for the first time"));
});

test("A11 a group never moves to its neighbour's fee: brackets, amounts written first, and “others”", () => {
  const rows = (t: string) => table(read(t)).map((x) => `${[...x.groups].sort().join("+")}=${x.amount}${x.post ? ` ${x.post}` : ""}`);
  assert.deepEqual(rows("Application Fee: General/OBC Rs 600 (women candidates exempted), SC/ST/PwBD Rs 100"), ["general+obc=600", "women=0", "pwbd+sc+st=100"]);
  assert.deepEqual(rows("Application Fee: Rs. 600 for UR, Rs. 100 for SC, ST; ex-servicemen exempted from fee; EWS Rs. 600"), ["general=600", "sc+st=100", "esm=0", "ews=600"]);
  assert.deepEqual(rows("Application Fee: Rs 100 for SC, ST and women; Rs 600 for General and OBC"), ["sc+st+women=100", "general+obc=600"]);
  assert.deepEqual(rows("Application Fee: SC/ST/PwBD/Women Nil, Others Rs 700"), ["pwbd+sc+st+women=0", "all=700"]);
  assert.deepEqual(rows("Application Fee (Clerk): General Rs 600, women Nil"), ["general=600 Clerk", "women=0 Clerk"]);
  assert.deepEqual(rows("Application Fee: General Rs 600, women Nil | Post: Clerk"), ["general=600 Clerk", "women=0 Clerk"]);
});
test("A13 a category keeps its own brackets, as written", () => {
  assert.deepEqual(table(read("Application Fee: General/EWS/OBC (NCL) Rs 700, SC/ST/PwBD/Women Nil")).map((x) => x.category), ["General/EWS/OBC (NCL)", "SC/ST/PwBD/Women"]);
});
test("A12 a fee line in Hindi is not read, and is named under the fees", () => {
  assert.match(why(read(`${FEES}\nसभी महिला अभ्यर्थियों के लिए शुल्क माफ है`), "financial.feeGeneral"), /सभी महिला अभ्यर्थियों के लिए शुल्क माफ है/);
});

/** The two summary fees and the table's rows as [category, amount]. */
const fees = (r: SourceReading) => ({ general: val(r, "financial.feeGeneral")?.value, scst: val(r, "financial.feeSCST")?.value, rows: table(r).map((x) => [x.category, x.amount]) });
test("A14 an amount with a thousands comma is one number (the five lines of real packages, 26 Dec 2026)", () => {
  assert.deepEqual(fees(read("Application Fee: General Rs. 1,000, SC/ST Rs. 600")), { general: 1000, scst: 600, rows: [] });
  assert.deepEqual(fees(read("Application Fee: General Rs. 1,000, OBC (NCL)/EWS/Women Rs. 800, SC/ST/PwBD Rs. 600")).rows,
    [["General", 1000], ["OBC (NCL)/EWS/Women", 800], ["SC/ST/PwBD", 600]]);
  assert.deepEqual(fees(read("Application Fee: General/EWS/OBC Rs. 1,000, SC/ST/Ex-Servicemen Rs. 0")),
    { general: 1000, scst: 0, rows: [["General/EWS/OBC", 1000], ["SC/ST/Ex-Servicemen", 0]] });
  assert.deepEqual(fees(read("Application Fee: General/BC Rs. 1,416, SC/PwD Rs. 708")), { general: 1416, scst: 708, rows: [["General/BC", 1416], ["SC/PwD", 708]] });
  assert.deepEqual(fees(read("Application Fee: Rs 1,000 for General, Rs 500 for SC/ST")), { general: 1000, scst: 500, rows: [] });
});
test("A15 every way of writing a grouped amount; digits grouped in no known way are named, never read", () => {
  for (const [amount, n] of [["Rs. 1,000", 1000], ["Rs. 1,000/-", 1000], ["1,000/-", 1000], ["₹1,000", 1000], ["Rs 10,000", 10_000], ["Rs. 1,00,000", 100_000], ["Rs. 1,00,000/-", 100_000], ["1,00,000 rupees", 100_000], ["Rs. 1000", 1000]] as const) {
    for (const text of [`Application Fee: General/OBC ${amount}, SC/ST/PwBD Rs. 600`, `Application Fee: General/OBC ${amount},SC/ST/PwBD Rs. 600`, `Application Fee: ${amount} for General/OBC, Rs. 600 for SC/ST/PwBD`]) {
      assert.deepEqual(fees(read(text)), { general: n, scst: 600, rows: [] }, text);
    }
    assert.equal(table(read(`Application Fee: General/OBC ${amount}, Women Rs. 600`))[0]?.amount, n, amount);
  }
  for (const amount of ["Rs. 10,00", "Rs 600,50", "10,00/-", "1,000", "1000", "Rs. 5,00,000"]) {
    const r = read(`Application Fee: General/OBC ${amount}, SC/ST/PwBD Rs. 600`);
    assert.equal(val(r, "financial.feeSCST")?.value, 600, amount);
    assert.deepEqual(readFeeLines([{ line: 1, text: `Application Fee: General/OBC ${amount}, SC/ST/PwBD Rs. 600` }]).rows.map((x) => [x.groups, x.amount]), [[["sc", "st", "pwbd"], 600]], `the table reader: ${amount}`);
    assert.equal(val(r, "financial.feeGeneral"), undefined, amount);
    assert.ok(isSaid({ ...r, values: [] }, `General/OBC ${amount}`), `${amount}: ${why(r)}`);
  }
});
test("A16 an amount written before its groups keeps them; where it is not certain whose a group is, it is named", () => {
  const first = read("Application Fee: Rs 1,000 for General, OBC and EWS, Rs 500 for SC, ST and PwBD");
  assert.deepEqual(fees(first), { general: 1000, scst: 500, rows: [] });
  assert.deepEqual(fees(read("Application Fee: Rs 1,000 for General, OBC, Rs 500 for SC/ST, women")).rows, [["General/OBC", 1000], ["SC/ST/women", 500]]);
  for (const line of ["Rs 500 for General, OBC, SC/ST Rs 100", "General Rs 500, OBC, Rs 100 for SC/ST"]) {
    const r = read(`Application Fee: ${line}`);
    assert.deepEqual([val(r, "financial.feeSCST"), table(r)], [undefined, []], line);
    assert.match(why(r), /OBC, .*no amount or plain exemption could be read/, line);
  }
  assert.deepEqual(fees(read("Application Fee: General, OBC, EWS Rs 500, SC, ST Rs 100")), { general: 500, scst: 100, rows: [] }, "groups first: as before");
});
test("A17 a tax on top or a bracket that adds up to the amount is no second fee; another price in a bracket is", () => {
  const rbi = read("Application Fee: General/OBC/EWS Rs. 850 + 18% GST, SC/ST/PwBD Rs. 100 + 18% GST, RBI Staff Nil");
  assert.deepEqual(fees(rbi), { general: 850, scst: 100, rows: [] });
  assert.match(JSON.stringify(val(rbi, "financial.feeGeneral")), /before the tax the line mentions/);
  assert.ok(isSaid({ ...rbi, values: [] }, "RBI Staff Nil"));
  assert.deepEqual(fees(read("Application Fee: UR/EWS/OBC Rs. 1,072 (Rs. 600 + Rs. 400 + 18% GST), SC/ST/PwD/ESM Rs. 472 (Rs. 400 + 18% GST)")),
    { general: 1072, scst: 472, rows: [["UR/EWS/OBC (Rs. 600 + Rs. 400 + 18% GST)", 1072], ["SC/ST/PwD/ESM (Rs. 400 + 18% GST)", 472]] });
  const nhpc = read("Application Fee: General/EWS/OBC Rs. 708 (Rs. 600 plus GST), SC/ST/PwBD Rs. 0");
  assert.equal(val(nhpc, "financial.feeGeneral")?.value, 708);
  assert.doesNotMatch(JSON.stringify(val(nhpc, "financial.feeGeneral")?.notes), /before the tax/, "708 already has the tax in it");
  assert.deepEqual(table(read("Application Fee: General/EWS/OBC Rs. 1,350 (Rs. 850 fee plus Rs. 500 intimation charges), SC/ST/PwBD/Women Rs. 500 (intimation charges only)")).map((x) => x.amount), [1350, 500]);
  // The parts do not come to the amount, the bracket is another price, or the percentage is a cut: not read, and named.
  for (const line of ["UR Rs. 300 for one post (Rs. 600 for both), Women Nil", "General Rs. 900 (Rs. 600 + Rs. 100), Women Nil", "Women Rs. 500 (50% concession), General Rs. 1,000"]) {
    const r = read(`Application Fee: ${line}`);
    assert.deepEqual(table(r), [], line);
    for (const part of line.match(/\(([^)]*)\)/)!.slice(1)) assert.ok(isSaid({ ...r, values: [] }, part), `${line}: ${why(r)}`);
  }
});
test("A18 the fee-table reader itself: numbers whole, groups with their own fee, no category beginning with loose digits", () => {
  const rows = (text: string) => readFeeLines([{ line: 1, text }]);
  assert.deepEqual(rows("Application Fee: General Rs. 1,00,000, SC/ST 1,000/-").rows.map((x) => [x.category, x.amount]), [["General", 100_000], ["SC/ST", 1000]]);
  assert.deepEqual(rows("Application Fee: Rs 500 for General, OBC and EWS, Rs 100 for SC/ST").rows.map((x) => [x.groups, x.amount]), [[["general", "obc", "ews"], 500], [["sc", "st"], 100]]);
  const unsure = rows("Application Fee: Rs 500 for General, OBC, SC/ST Rs 100");
  assert.deepEqual([unsure.rows.map((x) => x.groups), unsure.problems.length], [[["general"]], 1]);
  assert.deepEqual([rows("Application Fee: 416 SC/PwD Rs 708").rows, rows("Application Fee: 416 SC/PwD Rs 708").problems.length], [[], 1]);
  const loose = rows("Application Fee: 000, OBC/EWS Rs 800");
  assert.deepEqual([loose.rows.map((x) => x.category), loose.problems.length], [["OBC/EWS"], 1], "the loose digits are said, not put in a category");
  for (const text of ["Application Fee: General Rs 600 (SC/ST exempted)", "Application Fee: Rs 1,000 for General and Rs 500 for SC/ST", "Application Fee: General Rs 750 and SC, ST Rs 500"]) {
    const r = rows(text);
    assert.ok(!r.rows.some((x) => x.groups.some((g) => g === "sc" || g === "st") && x.amount !== 500), `${text}: ${JSON.stringify(r.rows)}`);
  }
  assert.equal(rows("Application Fee: 2A/2B Rs 500").rows[0]?.category, "2A/2B", "a category's own name may begin with a digit");
});

test("A19 generated fee lines: every group gets its own fee or none, never a neighbour's", () => {
  const SETS = [[["General"], ["SC", "ST"]], [["General", "OBC", "EWS"], ["SC", "ST", "PwBD"]], [["General"], ["OBC", "EWS", "Women"], ["SC", "ST"]], [["General", "OBC"], ["Women"], ["SC", "ST", "PwBD"]]];
  const AMOUNTS = [["Rs. 1,000", 1000], ["Rs. 1,416/-", 1416], ["₹850", 850], ["Rs 12,500", 12_500], ["750/-", 750], ["Rs. 1,00,000", 100_000], ["Nil", 0], ["Rs. 10,00", null]] as const;
  const key: Record<string, string> = { General: "general", OBC: "obc", EWS: "ews", SC: "sc", ST: "st", PwBD: "pwbd", Women: "women" };
  let lines = 0, given = 0;
  for (const set of SETS) for (let a = 0; a < AMOUNTS.length; a++) for (const glue of ["/", ", ", " and "]) for (const sep of [", ", "; ", " and ", ","]) for (const order of ["groups", "fee", "mixed"]) {
    const fee = new Map<string, number | null>();
    const text = "Application Fee: " + set.map((groups, i) => {
      const [words, n] = AMOUNTS[(a + i * 3) % AMOUNTS.length];
      for (const g of groups) fee.set(key[g], n);
      return order === "fee" || (order === "mixed" && i % 2) ? `${words} for ${groups.join(glue)}` : `${groups.join(glue)} ${words}`;
    }).join(sep);
    const r = read(text);
    lines++;
    // A group that no offered fee holds is named in a reason or a doubt.
    const has = (f: string) => val(r, f) !== undefined && !val(r, f)?.doubt;
    const held = new Set([...table(r).flatMap((x) => x.groups as string[]), ...(has("financial.feeGeneral") ? ["general", "obc", "ews"] : []), ...(has("financial.feeSCST") ? ["sc", "st", "pwbd"] : [])]);
    const reasons = `${why(r)} ${r.values.map((v) => v.doubt ?? "").join(" ")}`.toUpperCase();
    for (const word of set.flat()) if (!held.has(key[word])) assert.ok(reasons.includes(word.toUpperCase()), `${text}: ${word} is not named: ${why(r)}`);
    const wrong = (g: string, n: number) => fee.has(g) && fee.get(g) !== n;
    for (const rows of [table(r), readFeeLines([{ line: 1, text }]).rows]) for (const row of rows) {
      assert.ok(!row.groups.some((g) => wrong(g, row.amount)), `${text}: ${JSON.stringify(row)}`);
      assert.doesNotMatch(row.category, /^\W*\d/, text);
      given++;
    }
    const { general, scst } = fees(r);
    // A value that says "OBC is not stated … check before ticking" does not claim OBC's fee, and starts unticked.
    const doubted = (f: string) => Boolean(val(r, f)?.doubt);
    if (general !== undefined) { given++; assert.ok(!wrong("general", general as number) && (doubted("financial.feeGeneral") || !wrong("obc", general as number)), `${text}: General / OBC ${general}`); }
    if (scst !== undefined) { given++; assert.ok(!["sc", "st", ...(doubted("financial.feeSCST") ? [] : ["pwbd"])].some((g) => wrong(g, scst as number)), `${text}: SC / ST ${scst}`); }
  }
  assert.ok(lines > 1000 && given > lines, `${given} fees from ${lines} lines`);
});

suite("No silent loss B: eligibility and experience");

test("B1 lines beside the one eligibility line read: each named under eligibility", () => {
  const lines = ["Candidates must know the local language.", "Experience: desirable in banking", "Women candidates with 10th pass may also apply.", "Minimum 2 years experience in a bank is required.", "Only Indian citizens are eligible."];
  const r = read(`Post: Clerk\nEligibility: Bachelor's degree\n${lines.join("\n")}`);
  assert.deepEqual(val(r, "eligibility")?.value, [{ post: "Clerk", qualification: ["Bachelor's degree"] }], "nothing is added to the value");
  for (const l of lines) assert.ok(isSaid({ ...r, values: [] }, l) && r.refused.find((x) => x.reason.includes(l))?.fieldPath === "eligibility", l);
});
test("B2 a qualification too short or too long to read is named", () => {
  assert.match(why(read("Post: Clerk\nQualification: B.A."), "eligibility"), /“Qualification: B\.A\.”/);
  const long = `Qualification: Degree ${"or an equivalent qualification of a recognised board ".repeat(14)}`;
  const r = read(`Post: Clerk\n${long}`);
  assert.equal(val(r, "eligibility"), undefined);
  assert.match(why(r, "eligibility"), /“Qualification: Degree or an equivalent/);
});
test("B3 post-wise eligibility: a line for no post, and a value too long to keep, are named", () => {
  const r = read(`Qualification (Clerk): Bachelor's degree\nExperience (Clerk): ${"two years in a bank ".repeat(35)}\nKnowledge of typing is a must.`);
  assert.match(why(r), /“Experience \(Clerk\): two years/);
  assert.ok(isSaid({ ...r, values: [] }, "Knowledge of typing is a must"));
});

suite("No silent loss C: age and relaxation");

test("C1 relaxations written as sentences or rows: named under age, none put in the value", () => {
  for (const line of ["Upper age is relaxable by 5 years for SC/ST candidates.", "Women candidates can apply up to 40 years of age", "SC/ST: 5 years relaxation", "Ex-servicemen get age relaxation as per rules"]) {
    const r = read(`Age limit: 18-30 years\n${line}`);
    assert.deepEqual((val(r, "age")?.value as AgeCriteria).relaxations, [], line);
    assert.ok(why(r, "age").includes(line), `${line}: ${JSON.stringify(r.refused)}`);
  }
});
test("C2 what the age line says besides the range read is named", () => {
  assert.match(why(read("Age limit: 18-30 years; SC/ST up to 35 years"), "age"), /it also says “SC\/ST up to 35 years”/);
  assert.match(why(read("Age limit: 18-30 years (no upper age limit for departmental candidates)"), "age"), /no upper age limit for departmental candidates/);
  assert.equal(why(read("Age limit: 18-30 years as on 01.08.2097"), "age"), "", "a plain line has nothing more to say");
});
test("C3 a relaxation line read in part: the rest is named; two figures for one group are said", () => {
  const r = read("Age limit: 18-30 years\nAge relaxation: 5 years for SC/ST, 3 years for OBC, ex-servicemen as per rules");
  assert.deepEqual((val(r, "age")?.value as AgeCriteria).relaxations, [{ category: "SC/ST", years: 5 }, { category: "OBC", years: 3 }]);
  assert.match(why(r, "age"), /“ex-servicemen as per rules” is not/);
  const two = read("Age limit: 18-30 years\nAge relaxation: 5 years for SC/ST\nAge relaxation: 10 years for SC/ST");
  assert.match(why(two, "age"), /10 years for SC\/ST, but the text also gives 5 years/);
});

suite("No silent loss D: important dates");

test("D1 dates code does not read are named beside their own field, with no value", () => {
  const cases: Array<[string, string]> = [["Exam Date: 15 January 2097", "dates.examDate"], ["Admit card will be released on 5 January 2097.", "dates.admitCardDate"],
    ["Correction window: 12 to 14 December 2096", "dates.correctionWindowEnd"], ["Interview Date: 1 March 2097", "dates.interviewDate"], ["Result Date: to be announced", "dates.resultDate"],
    ["Prelims: February 2097", "dates.prelimsDate"], ["Mains Exam Date: June 2097", "dates.mainsDate"], ["Document Verification Date: 3 April 2097", "dates.documentVerificationDate"],
    ["Fee can be paid till 12 December 2096.", "dates.feePaymentCloseDate"]];
  const r = read(`Last Date to Apply: 10 December 2096\n${cases.map(([l]) => l).join("\n")}`);
  for (const [line, field] of cases) assert.ok(why(r, field).includes(line), `${line}: ${JSON.stringify(r.refused)}`);
  assert.deepEqual([...new Set(r.values.filter((v) => v.fieldPath.startsWith("dates.")).map((v) => `${v.fieldPath} ${v.value}`))], ["dates.applicationCloseDate 2096-12-10"]);
});
test("D2 a labelled date with no date in it is named", () => {
  assert.match(why(read("Application Start Date: 1 Dec 2096\nLast Date to Apply: to be notified soon"), "dates.applicationCloseDate"), /“Last Date to Apply: to be notified soon”/);
});
test("D3 words beside a date that limit it are said on the date; a time or weekday is not", () => {
  const notes = (t: string) => read(t).values.filter((v) => v.fieldPath === "dates.applicationCloseDate").flatMap((v) => v.notes ?? []).join(" ");
  assert.match(notes("Last Date to Apply: 20 December 2096 for candidates of Assam"), /also says “20 December 2096 for candidates of Assam”/);
  assert.ok(!/also says/.test(notes("Last Date to Apply: 20 December 2096 (Thursday) up to 11:59 PM")));
});
test("D4 a sentence giving the application dates already read is not said again; one with a condition is", () => {
  const r = read("Application Start Date: 1 December 2096\nLast Date to Apply: 10 December 2096\nThe online application is open from 1 December 2096 to 10 December 2096.\nThe last date to apply is 10 December 2096 only for women candidates.");
  assert.ok(!isSaid({ ...r, values: [] }, "The online application is open"));
  assert.ok(isSaid({ ...r, values: [] }, "only for women candidates"));
});

suite("No silent loss E: every line of a text");

test("E1 a full prepared text with awkward lines: each line is in a value, a quote or a reason", () => {
  const text = `Sample Board Recruitment 2097 for Clerk
Post Name: Clerk
Total Vacancies: 20 (backlog 4)
${FEES}
Women candidates are exempted from payment of fee.
EWS candidates shall produce a certificate.
Eligibility: Bachelor's degree in any discipline
Typing speed of 30 words per minute
Age limit: 18-30 years
Widows can apply up to 35 years
Pay Scale: as per rules
Salary: Rs 25500-81100
Selection: Written test and interview
0.25 mark is cut for each wrong answer
Application Start Date: 1 December 2096
Exam in the second week of March
Posting anywhere in the state
Helpdesk: 1800-000-000
हिंदी का ज्ञान आवश्यक है`;
  const r = read(text);
  for (const line of text.split("\n")) assert.ok(isSaid(r, line) || isSaid(r, line.replace(/^[^:]*:\s*/, "")) && /^Post Name/.test(line) || /Women/.test(line) && table(r).some((x) => x.category === "Women"), `${line} — ${JSON.stringify(r.refused)}`);
});
test("E2 headings, blank lines, rules and a web page's furniture are not lines to report", () => {
  const r = read("Important Dates\n\nEligibility Criteria:\n| --- | --- |\nHow to Apply\nSr. No.\nShow more\nSelection: Interview");
  assert.ok(!r.refused.some((x) => x.reason.startsWith(LINES_NOT_READ)), why(r));
  assert.match(why(read("Selection: Interview\nNo Application Fee")), /No Application Fee/, "a heading-like line that says something is no heading");
  assert.match(why(read("Selection: Interview\nWomen Candidates Exempted")), /Women Candidates Exempted/);
});
test("E3 vacancy tables keep their own reading: their rows are not listed again", () => {
  const r = read("Vacancy table:\n| Post | UR | SC | ST | OBC | EWS | Total |\n| Clerk | 5 | 1 | 1 | 3 | 1 | 11 |\n| Typist | 10 | 2 | 1 | 5 | 2 | 20 |\n| Total | 15 | 3 | 2 | 8 | 3 | 31 |");
  assert.ok(!r.refused.some((x) => x.reason.startsWith(LINES_NOT_READ)), why(r));
});
test("E4 the two real articles: the month-only dates and conditions once lost are named; values are unchanged in kind", () => {
  const sbi = read(readFileSync("tests/fixtures/articles/govtjobguru-sbi-am-fire-2026.txt", "utf8"));
  assert.match(why(sbi, "dates.interviewDate"), /Interview \(January \/ February 2027\)/);
  assert.match(why(sbi, "dates.resultDate"), /Declaration of Final Result \(February 2027\)/);
  assert.match(why(sbi, "dates.admitCardDate"), /Call Letters \(December 2026\)/);
  const adda = read(readFileSync("tests/fixtures/articles/adda247-south-indian-bank-jo-2026.txt", "utf8"));
  assert.match(why(adda, "eligibility"), /previously appeared for the Group Discussion/);
});
test("E5 only pasted text is checked so: any other source reads as before", () => {
  assert.ok(!read(`${FEES}\nExam Date: 15 January 2097`, false).refused.some((x) => x.reason.startsWith(LINES_NOT_READ)));
});
test("E6 a line about nothing the fields hold goes to the admin notes, and the review shows every named line on the page", () => {
  assert.equal(topicOf("Helpdesk: 1800-000-000"), "conditions");
  const r = read("Selection: Interview\nHelpdesk: 1800-000-000\nExam Date: 15 January 2097");
  const html = renderToStaticMarkup(<ReviewPanel title="T" organization="O" existing={false} items={[]} sources={[{ id: "r1", label: "Research", declaredKind: "RESEARCH", authenticity: "NOT_APPLICABLE", notFound: r.notFound, refused: r.refused }]}
    warnings={[]} replaced={[]} ticked={new Set()} onToggle={() => {}} duplicates={[]} overrideReason="" setOverrideReason={() => {}} needsVerifiedConfirm={false}
    confirmVerified={false} setConfirmVerified={() => {}} busy={false} err={null} onSave={() => {}} onBack={() => {}} />);
  for (const [field, words] of [["conditions", "Helpdesk: 1800-000-000"], ["dates.examDate", "Exam Date: 15 January 2097"]]) {
    const at = html.indexOf(`data-left-out-notes="${field}"`);
    assert.ok(at >= 0 && html.slice(at, at + 1500).includes(words), field);
  }
});
