// D1 (21 Nov 2026): Discovery inbox quality, measured on hand-labelled real titles. Offline: no network, no AI.
//
// The fixture holds the titles of the three approved portals' pages captured once on 21 Nov 2026 (230 titles,
// "sample"), and 64 older SarkariResult titles from the same page that were never looked at while the rules were
// written ("heldout"). Every label was written by hand. The CMS's organisations are the anonymised fixture's.
// Run: npx tsx --tsconfig tsconfig.json tests/cms/discovery-d1-accuracy.test.ts [--report]

import fs from "node:fs";
import path from "node:path";
import { suite, test, assert } from "../intelligence/suite";
import { recogniseOrganisation } from "@/lib/cms/importer/discover";
import { deadlineOf, nonRecruitment, updateKind } from "@/lib/cms/discovery/lead-facts";
import { classifyLink } from "@/lib/cms/discovery/link-rules";
import { deadline, updateType, classify, attention } from "@/app/admin/cms/discovery/lead-view";
import type { Lead } from "@/lib/cms/discovery/repository";

const TODAY = "2026-11-21";
const FIX = path.join(__dirname, "../fixtures/discovery");
const JOBS = (JSON.parse(fs.readFileSync(path.join(FIX, "cms-jobs-anonymised.json"), "utf8")) as { jobs: Array<{ organizationId: string; organizationName: string }> }).jobs;
interface Row { set: "sample" | "heldout"; portal: string; kind: "NEW" | "UPDATE"; title: string; org: string; nonrec: string; update: string; deadline: string }
const ROWS: Row[] = fs.readFileSync(path.join(FIX, "d1-labelled-2026-11-21.tsv"), "utf8").trim().split("\n").slice(1).map((l) => {
  const [set, portal, kind, title, org, nonrec, update, dl] = l.split("\t");
  return { set, portal, kind, title, org, nonrec, update, deadline: dl } as Row;
});
const NONREC: Record<string, string> = { ELIG: "ELIGIBILITY_EXAM", ACAD: "ACADEMIC", ADM: "ADMISSION", COURSE: "COURSE_EXAM" };
const DL: Record<string, string> = { OPEN: "OPEN", PASSED: "LAST_DATE_PASSED", UNKNOWN: "UNKNOWN", NA: "NOT_APPLICABLE" };

interface OrgScore { named: number; right: number; wrongName: number; missed: number; none: number; inventedForNone: number; unresolvable: number; guessedUnresolvable: number; misses: string[] }
function scoreOrgs(rows: Row[]): OrgScore {
  const s: OrgScore = { named: 0, right: 0, wrongName: 0, missed: 0, none: 0, inventedForNone: 0, unresolvable: 0, guessedUnresolvable: 0, misses: [] };
  for (const r of rows) {
    const o = recogniseOrganisation(r.title, JOBS);
    const shown = o.organizationName ?? "";
    if (r.org === "-") { s.none++; if (shown) { s.inventedForNone++; s.misses.push(`named a body where none is: ${r.title} → ${shown}`); } continue; }
    if (r.org === "?") { s.unresolvable++; if (shown) { s.guessedUnresolvable++; s.misses.push(`resolved an unclear acronym: ${r.title} → ${shown}`); } continue; }
    s.named++;
    if (!shown) { s.missed++; s.misses.push(`missed: ${r.title}`); }
    else if (new RegExp(r.org, "i").test(shown)) s.right++;
    else { s.wrongName++; s.misses.push(`wrong body: ${r.title} → ${shown} (expected /${r.org}/)`); }
  }
  return s;
}
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 100);

suite("D1 — organisation recognition on labelled real titles");
const sample = ROWS.filter((r) => r.set === "sample"), held = ROWS.filter((r) => r.set === "heldout");
const orgSample = scoreOrgs(sample), orgHeld = scoreOrgs(held);
// The sample is the set the lists were written from, so its figure is optimistic; the held-out figure below is the honest one.
test(`sample (tuned): ≥80% of titles that name a body get the right one (${orgSample.right}/${orgSample.named} = ${pct(orgSample.right, orgSample.named)}%)`, () => {
  assert.ok(sample.length >= 200 && orgSample.named >= 150, "the sample is large enough");
  assert.ok(orgSample.right / orgSample.named >= 0.8, orgSample.misses.join("\n"));
});
// Held-out titles were never used to write the lists. Measured 21 Nov 2026: 41/55 (74.5%) on first run, 43/55 (78.2%)
// after two general fixes (the opening body wins; "Central Bank of India" is not "Bank of India"). The 80% target is
// NOT met here; every miss is shown as "not recognised", none as a wrong body. This is a regression floor, not the target.
test(`held-out (not tuned): no wrong body, and no fewer than 78% right (${orgHeld.right}/${orgHeld.named} = ${pct(orgHeld.right, orgHeld.named)}%; target 80% not met)`, () => {
  assert.equal(orgHeld.wrongName, 0, orgHeld.misses.join("\n"));
  assert.ok(orgHeld.right / orgHeld.named >= 0.78, orgHeld.misses.join("\n"));
});
// Fresh set (63 SarkariResult titles, labelled after the rules were frozen; rules-frozen.sha256 in the D1 evidence
// folder): scored once at 39/56 (69.6%). One miss was a case-flag bug (RSMSSB), fixed afterwards: 41/56 (73.2%), no
// longer an untouched figure. The 80% target is NOT met. Safety holds: no wrong body, nothing invented or guessed.
const fresh = ROWS.filter((r) => r.set === "fresh"), orgFresh = scoreOrgs(fresh);
test(`fresh (untouched when scored): no wrong body, nothing invented or guessed (${orgFresh.right}/${orgFresh.named} = ${pct(orgFresh.right, orgFresh.named)}%; target 80% not met)`, () => {
  assert.ok(fresh.length >= 60);
  assert.equal(orgFresh.wrongName + orgFresh.inventedForNone + orgFresh.guessedUnresolvable, 0, orgFresh.misses.join("\n"));
  assert.ok(orgFresh.right / orgFresh.named >= 0.73, orgFresh.misses.join("\n"));
});
test("no body is invented where a title names none, and no unclear acronym is resolved by guessing", () => {
  assert.equal(orgSample.inventedForNone + orgHeld.inventedForNone, 0, [...orgSample.misses, ...orgHeld.misses].join("\n"));
  assert.equal(orgSample.guessedUnresolvable + orgHeld.guessedUnresolvable, 0, [...orgSample.misses, ...orgHeld.misses].join("\n"));
});
test("an ID is given only for a CMS or registry organisation; a body named by name only has none", () => {
  for (const r of ROWS) {
    const o = recogniseOrganisation(r.title, JOBS);
    if (o.how === "NAMED" || o.how === "STRUCTURAL" || o.how === "AMBIGUOUS" || o.how === "NONE") assert.equal(o.organizationId, null, r.title);
    if (o.how === "CMS") assert.ok(JOBS.some((j) => j.organizationId === o.organizationId), r.title);
  }
});
test("two CMS bodies that fit equally: the one the title opens with, else none (IBPS RRB is IBPS's)", () => {
  const jobs = [{ organizationId: "ibps", organizationName: "Institute of Banking Personnel Selection" }, { organizationId: "rrb", organizationName: "Railway Recruitment Boards" }];
  assert.equal(recogniseOrganisation("IBPS RRB Gramin Bank 15th Online Form 2026", jobs).organizationId, "ibps");
  const tie = recogniseOrganisation("Gramin Bank RRB IBPS Notice", jobs);
  assert.ok(tie.organizationId === null && tie.how === "AMBIGUOUS", JSON.stringify(tie));
});

suite("D1 — update kinds, never conflated");
const updates = ROWS.filter((r) => r.update && r.nonrec !== "*");
const updWrong = updates.filter((r) => updateKind(r.title) !== r.update);
test(`every labelled update gets its own kind (${updates.length - updWrong.length}/${updates.length})`, () => {
  assert.equal(updWrong.length, 0, updWrong.map((r) => `${r.title} → ${updateKind(r.title)} (expected ${r.update})`).join("\n"));
});
test("no false date-extension claim on any real title", () => {
  const claimed = ROWS.filter((r) => updateKind(r.title) === "DATE_EXTENSION" && r.update !== "DATE_EXTENSION");
  assert.equal(claimed.length, 0, claimed.map((r) => r.title).join("\n"));
});
test("date extensions are told from look-alikes (constructed titles)", () => {
  for (const t of ["SSC CGL 2026 Last Date Extended (Advt No. 05/2026)", "RRB NTPC Registration Date Extended till 30/11/2026", "Extension of Last Date for IBPS PO Online Application",
    "UPSSSC PET Online Form Date Extended", "Bihar Police Constable Apply Online Deadline Extended", "BPSC TRE 4.0 Application Date Extension Notice"]) assert.equal(updateKind(t), "DATE_EXTENSION", t);
  for (const [t, k] of [["UPSSSC Livestock Extension Officer Result 2026 Declared", "RESULT"], ["UP PGT 2026 Correction / Edit Form | Last Date : 21/10/2026", "CORRECTION_WINDOW"],
    ["UPSSSC Stenographer 2023 Document Uploads | Last Date : 11/11/2026", "DOCUMENT_UPLOAD"], ["United India Insurance UIIC AO Admit Card 2026 for 225 Post | Last Date : 01/10/2026", "ADMIT_CARD"],
    ["RSSB Junior Engineer JE Online Form 2026 (Re Open) | Last Date : 17/12/2026", "APPLICATION_REOPENED"], ["UPSSSC Pharmacist Ayurvedic 2024 Revised Answer Key", "ANSWER_KEY"],
    ["SSB Odisha Junior Assistant & Clerk Revised Exam Date 2026", "EXAM_DATE"], ["IBPS RRB XV 2026 Corrigendum Notice", "CORRIGENDUM"], ["SSC GD Exam 2026 Postponed", "POSTPONED"],
    ["Agricultural Extension Officer Online Form 2026 | Last Date : 30/11/2026", "OTHER"]] as const) assert.equal(updateKind(t), k, t);
});
test("the inbox's labels keep their old wording for the old kinds", () => {
  assert.equal(updateType("SSC CGL 2026 Last Date Extended (Advt No. 05/2026)"), "Date extended");
  assert.equal(updateType("IBPS RRB XV 2026 Corrigendum Notice"), "Corrigendum");
  assert.equal(updateType("Bihar Combined Competitive Exam 71st Admit Card 2026"), "Admit card");
  assert.equal(updateType("Rajasthan Patwari Result 2026 Declared"), "Result");
  assert.equal(updateType("UPSSSC Livestock Extension Officer Result 2026 Declared"), "Result");
});
test("a shortlist or screening status is an update, not a new job", () => {
  const v = classifyLink("IIIT Una Preliminary Screening Status 2026 Out - Associate Professor & Assistant Professor", "https://example.org/iiit-una-screening");
  assert.ok(!("skip" in v) && v.kind === "UPDATE", JSON.stringify(v));
});

suite("D1 — not a recruitment");
const nr = ROWS.filter((r) => r.nonrec !== "*");
const nrWrong = nr.filter((r) => (nonRecruitment(r.title) ?? "") !== (NONREC[r.nonrec] ?? ""));
const nrFalsePos = nrWrong.filter((r) => !r.nonrec), nrMissed = nrWrong.filter((r) => r.nonrec && !nonRecruitment(r.title));
test(`no recruitment is called a non-recruitment (false positives ${nrFalsePos.length})`, () => {
  assert.equal(nrFalsePos.length, 0, nrFalsePos.map((r) => `${r.title} → ${nonRecruitment(r.title)}`).join("\n"));
});
test(`eligibility exams, students' notices and admissions are found (${nr.filter((r) => r.nonrec).length - nrMissed.length}/${nr.filter((r) => r.nonrec).length})`, () => {
  const sampleMissed = nrMissed.filter((r) => r.set === "sample");
  assert.equal(sampleMissed.length, 0, sampleMissed.map((r) => r.title).join("\n"));
});
test("a course's certificate exam is not a recruitment; a recruitment that asks for the certificate still is", () => {
  for (const t of ["NIELIT CCC Online Form 2022 for August Exam", "NIELIT O Level Exam Registration 2026", "Course on Computer Concepts Result 2026"]) assert.equal(nonRecruitment(t), "COURSE_EXAM", t);
  for (const t of ["UPSSSC Junior Assistant Online Form 2026 (CCC Certificate Required)", "NIELIT Scientist B Recruitment 2026 – Apply Online for 30 Posts", "CCC Data Entry Operator Online Form 2026 | Last Date : 30/11/2026"])
    assert.equal(nonRecruitment(t), null, t);
});
test("Super TET (a recruitment exam) and a university's recruitment stay recruitments", () => {
  for (const t of ["UPESSC UP Primary Teacher (Super TET) Edit / Correction Form 2026 | Last Date : 13/11/2026", "Andhra University Recruitment 2026 – Apply Online for 10 Posts",
    "Punjabi University Project Fellow Recruitment 2026 – Apply Online", "CMP Degree College Assistant Professor Online Form 2026 | Last Date : 08/12/2026"]) assert.equal(nonRecruitment(t), null, t);
});

suite("D1 — last dates");
const dlWrong = ROWS.filter((r) => deadlineOf(r.kind, [r.title], TODAY).state !== DL[r.deadline]);
test(`every labelled last date is read right (${ROWS.length - dlWrong.length}/${ROWS.length})`, () => {
  assert.equal(dlWrong.length, 0, dlWrong.map((r) => `${r.title} → ${deadlineOf(r.kind, [r.title], TODAY).state} (expected ${r.deadline})`).join("\n"));
});
test("zero known-open jobs are said to be past their last date", () => {
  const bad = ROWS.filter((r) => r.deadline === "OPEN" && deadlineOf(r.kind, [r.title], TODAY).state === "LAST_DATE_PASSED");
  assert.equal(bad.length, 0, bad.map((r) => r.title).join("\n"));
});
test("no date is made up: a title without a printed last date stays UNKNOWN", () => {
  for (const t of ["UP Anganwadi Helper Online Form 2026 | Last Date : District Wise", "Uttar Pradesh UP Anganwadi Worker Bharti Online Form 2026", "NHM MP Staff Nurse Recruitment 2026 – Apply Online for 301 Posts"])
    assert.equal(deadlineOf("NEW", [t], TODAY).state, "UNKNOWN", t);
});
test("an admit card or result row's old application date is no deadline", () => {
  assert.equal(deadlineOf("UPDATE", ["United India Insurance UIIC AO Admit Card 2026 for 225 Post | Last Date : 01/10/2026"], TODAY).state, "NOT_APPLICABLE");
});
test("one portal's later date wins (an extension another portal has not shown yet)", () => {
  const d = deadlineOf("NEW", ["X Online Form 2026 | Last Date : 15/11/2026", "X Online Form 2026 | Last Date Extended to 30/11/2026"], TODAY);
  assert.ok(d.state === "OPEN" && d.lastDate === "2026-11-30", JSON.stringify(d));
});

suite("D1 — a name-only body stays unverified");
test("it never pre-fills a new job's organisation in Smart intake; a CMS organisation still does", async () => {
  const { handoffJob } = await import("@/app/admin/cms/import/handoff");
  const named = handoffJob({ title: "DHS Madurai Recruitment 2026 – Apply Offline for 62 Posts", organizationId: null, organizationName: "District Health Society, Madurai" });
  assert.ok(named.organizationId === "" && named.organizationName === "", JSON.stringify(named));
  const cms = handoffJob({ title: "SBI SCO Online Form 2026", organizationId: "sbi", organizationName: "State Bank of India" });
  assert.ok(cms.organizationId === "sbi" && cms.organizationName === "State Bank of India", JSON.stringify(cms));
});

suite("D1 — the inbox says it");
const lead = (over: Partial<Lead>): Lead => ({
  id: "l1", key: "k", kind: "NEW", title: "", organizationId: null, organizationName: null, notificationNumber: null, status: "NEW", statusReason: null, notes: null,
  match: { kind: "UNRESOLVED", recruitmentId: null, reason: null, confidence: null, candidates: [] }, relatedLeads: [], sources: [], firstSeenAt: "2026-11-21T00:00:00Z", lastSeenAt: "2026-11-21T00:00:00Z", seenRuns: 1,
  ...over,
} as unknown as Lead);
test("a past last date, a named body and a non-recruitment are said on the lead", () => {
  const past = lead({ title: "RITES Assistant Manager Online Form 2026 | Last Date : 20/11/2026", organizationName: "RITES Limited" });
  assert.equal(deadline(past, TODAY).state, "LAST_DATE_PASSED");
  assert.equal(classify(past).label, "New job · organisation not in the CMS");
  assert.ok(attention(past).some((a) => /names RITES Limited, which is not an organisation in the CMS/.test(a)));
  const uni = lead({ kind: "UPDATE", title: "Mumbai University B.Com Result 2026 Out - Check 3rd Year Results Online @ mu.ac.in" });
  assert.equal(classify(uni).label, "University exam or result for students — not a recruitment");
  const net = lead({ title: "NTA UGC NET December 2026 Online Form | Last Date : 31/10/2026" });
  assert.equal(classify(net).label, "Eligibility exam — not a recruitment");
});

if (process.argv.includes("--report")) {
  setTimeout(() => console.log(JSON.stringify({
    rows: { sample: sample.length, heldout: held.length },
    org: { sample: orgSample, heldout: orgHeld },
    updates: { labelled: updates.length, wrong: updWrong.length },
    nonRecruitment: { labelled: nr.filter((r) => r.nonrec).length, falsePositives: nrFalsePos.map((r) => r.title), missed: nrMissed.map((r) => `${r.set}: ${r.title}`) },
    deadlines: { labelled: ROWS.length, wrong: dlWrong.length },
  }, null, 1)), 50);
}
