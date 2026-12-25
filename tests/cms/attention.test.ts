// ═══════════════════════════════════════════════════════════
// "Needs attention": what is due, overdue or going stale on a live job
// ═══════════════════════════════════════════════════════════
//
// Pure — no DB, no HTTP.
//
//  AT01  never-published drafts and archived records are never listed
//  AT02  a quiet live job has nothing to say
//  AT03  saved changes that are not republished are flagged from the next day
//  AT04  closing in three days or fewer; not before, not after; critical today and tomorrow
//  AT05  closed with no next stage dated; silent once a stage is dated or has been held
//  AT06  exam within 14 days with no admit card link; silent once the link or status is there; critical within 3 days
//  AT07  a stage whose date has passed: housekeeping, asks for a source, never for a click
//  AT08  a tentative date coming up; a postponed stage with no new date
//  AT09  an exam held a month ago with no result; a result date that has passed
//  AT10  a running job nobody has touched for three weeks, only when nothing else is flagged
//  AT11  the list puts the most pressing job first
//  AT12  the morning message writes out pressing items, counts the rest, and reads as quiet on a quiet day
//  AT13  today's date is taken in Indian time
//  AT14  a stage over several days is shown with its whole period, counted from its last day
//  AT15  a tentative date is said once and nobody is asked to confirm it
//  AT16  the four groups, in order, each with only its own items
//  AT17  the city slip and the admit card are asked for separately; a slip never counts as the card
//  AT18  an unconfirmed past stage never sits with the urgent items
//  AT19  the day of the last save is the Indian one
//  AT20  a link whose label and address disagree is not on the public page, so it does not count
// ═══════════════════════════════════════════════════════════

import { suite, test, assert } from "../intelligence/suite";
import { randomUUID } from "node:crypto";

import type { RecruitmentRecord, ProvenanceField, CmsRecruitmentLink } from "@/types/recruitment-record";
import type { ExamStage } from "@/types";
import { attentionFor, buildAttentionDigest, buildAttentionList, groupAttention, todayInIndia } from "@/lib/cms/attention";

const TODAY = "2026-10-08";
const pending = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });

function live(over: Partial<RecruitmentRecord> & { close?: string; stages?: ExamStage[]; links?: CmsRecruitmentLink[]; title?: string } = {}): RecruitmentRecord {
  const { close, stages, links, title, ...rest } = over;
  return {
    id: randomUUID(),
    slug: "test-2026",
    draftState: "PUBLISHED",
    recordRevision: "abc",
    publishedAt: "2026-09-01T00:00:00.000Z",
    identity: { organizationId: "ssc", organizationName: "SSC", recruitmentYear: 2026, title: pending(title ?? "Test Exam 2026") },
    dates: close ? { applicationCloseDate: pending<string | null>(close) } : {},
    vacancies: {},
    financial: {},
    examStages: stages,
    links: links ?? [],
    documents: [],
    lifecycle: { status: "DRAFT", conflicts: [], events: [] } as unknown as RecruitmentRecord["lifecycle"],
    provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2026-10-01", primarySourceType: "NOT_VERIFIED" } as RecruitmentRecord["provenance"],
    updates: [],
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-10-07T10:00:00.000Z",
    ...rest,
  };
}

const stage = (over: Partial<ExamStage>): ExamStage => ({ name: "Tier-I", order: 1, status: "SCHEDULED", ...over });
const codes = (record: RecruitmentRecord, today = TODAY) => attentionFor(record, today).map((i) => i.code);
const admitCard: CmsRecruitmentLink = { type: "ADMIT_CARD", label: "Admit card", url: "https://ssc.gov.in/admit", official: true };
const resultLink: CmsRecruitmentLink = { type: "RESULT", label: "Result", url: "https://ssc.gov.in/result", official: true };

suite("Needs attention: which records");

test("AT01 never-published drafts and archived records are never listed", () => {
  assert.deepEqual(codes(live({ publishedAt: undefined, draftState: "DRAFT", close: "2026-10-09" })), []);
  assert.deepEqual(codes(live({ draftState: "ARCHIVED", close: "2026-10-09" })), []);
});

test("AT02 a quiet live job has nothing to say", () => {
  assert.deepEqual(codes(live({ close: "2026-11-15", stages: [stage({ dateIso: "2027-01-10" })] })), []);
  assert.deepEqual(codes(live()), []);
});

suite("Needs attention: the rules");

test("AT03 saved changes that are not republished are flagged from the next day", () => {
  const edited = live({ draftState: "DRAFT", close: "2026-11-15", updatedAt: "2026-10-06T09:00:00.000Z" });
  const items = attentionFor(edited, TODAY);
  assert.equal(items[0].code, "EDITS_NOT_LIVE");
  assert.equal(items[0].level, "SOON");
  assert.match(items[0].message, /2 days ago/);
  // Edited today: still being worked on.
  assert.deepEqual(codes(live({ draftState: "DRAFT", close: "2026-11-15", updatedAt: "2026-10-08T03:00:00.000Z" })), []);
});

test("AT19 the day of the last save is the Indian one", () => {
  const edited = (updatedAt: string) => codes(live({ draftState: "DRAFT", close: "2026-11-15", updatedAt }));
  assert.deepEqual(edited("2026-10-07T19:30:00.000Z"), [], "1 a.m. on 8 October in India: saved today");
  assert.deepEqual(edited("2026-10-07T18:00:00.000Z"), ["EDITS_NOT_LIVE"], "11.30 p.m. on 7 October in India: saved yesterday");
});

test("AT04 closing in three days or fewer; not before, not after", () => {
  assert.deepEqual(codes(live({ close: "2026-10-12" })), []);
  assert.deepEqual(codes(live({ close: "2026-10-11" })), ["CLOSES_SOON"]);
  assert.match(attentionFor(live({ close: "2026-10-09" }), TODAY)[0].message, /close tomorrow \(9 Oct 2026\)/);
  assert.match(attentionFor(live({ close: "2026-10-08" }), TODAY)[0].message, /close today/);
  assert.deepEqual(["2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"].map((close) => attentionFor(live({ close }), TODAY)[0].level), ["NOW", "NOW", "SOON", "SOON"]);
});

test("AT05 closed with no next stage dated; silent once a stage is dated or has been held", () => {
  const closed = attentionFor(live({ close: "2026-10-01" }), TODAY);
  assert.equal(closed[0].code, "CLOSED_NO_NEXT_STAGE");
  assert.equal(closed[0].level, "CHECK");
  assert.deepEqual(codes(live({ close: "2026-10-01", stages: [stage({ dateIso: "2026-12-01" })] })), []);
  assert.deepEqual(codes(live({ close: "2026-10-01", stages: [stage({ status: "SCHEDULED", dateDisplay: "Dec 2026" })] })), []);
  assert.deepEqual(codes(live({ close: "2026-10-01", dates: { applicationCloseDate: pending<string | null>("2026-10-01"), examDate: pending<string | null>("2026-12-01") } })), []);
  assert.ok(!codes(live({ close: "2026-09-01", stages: [stage({ status: "CONDUCTED", dateIso: "2026-10-01" })] })).includes("CLOSED_NO_NEXT_STAGE"));
});

test("AT06 exam within 14 days with no admit card link; silent once the link or status is there", () => {
  const far = live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-23" })] });
  assert.deepEqual(codes(far), []);
  const near = attentionFor(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-22" })] }), TODAY);
  assert.equal(near[0].code, "EXAM_NEAR_NO_ADMIT_CARD");
  assert.equal(near[0].level, "SOON");
  const week = attentionFor(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-15" })] }), TODAY);
  assert.equal(week[0].level, "SOON");
  assert.match(week[0].message, /Tier-I is in 7 days \(15 Oct 2026\)/);
  assert.deepEqual(codes(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-15" })], links: [admitCard] })), []);
  assert.deepEqual(codes(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-15", status: "ADMIT_CARD_OUT" })] })), []);
  const level = (over: Partial<ExamStage>) => attentionFor(live({ close: "2026-09-01", stages: [stage(over)] }), TODAY)[0].level;
  assert.deepEqual([level({ dateIso: "2026-10-08" }), level({ dateIso: "2026-10-11" }), level({ dateIso: "2026-10-12" })], ["NOW", "NOW", "SOON"]);
  assert.equal(level({ name: "Pre-exam training", kind: "TRAINING", dateIso: "2026-10-10" }), "SOON", "not an exam: never critical");
});

test("AT07 a stage whose date has passed: housekeeping, asks for a source, never for a click", () => {
  const recent = attentionFor(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-07" })] }), TODAY);
  const old = attentionFor(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-09-20", status: "ADMIT_CARD_OUT" })], links: [admitCard] }), TODAY);
  for (const items of [recent, old]) {
    assert.deepEqual(items.map((i) => [i.code, i.level]), [["STAGE_DATE_PASSED", "CHECK"]]);
    assert.match(items[0].message, /Find the official notice or result .* update the stage from that source\. Until then, leave it as it is\./);
    assert.doesNotMatch(items[0].message, /\bmark/i);
  }
  assert.match(recent[0].message, /^Tier-I was dated 7 Oct 2026 \(yesterday\)/);
  assert.match(old[0].message, /^Tier-I was dated 20 Sep 2026 \(18 days ago\)/);
  // Marked as held: nothing to chase yet.
  assert.deepEqual(codes(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-05", status: "CONDUCTED" })] })), []);
});

test("AT08 a tentative date coming up; a postponed stage with no new date", () => {
  const tentative = codes(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-27", certainty: "TENTATIVE" })] }));
  assert.deepEqual(tentative, ["TENTATIVE_DATE_NEAR"]);
  assert.deepEqual(codes(live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-11-27", certainty: "TENTATIVE" })] })), []);
  assert.deepEqual(codes(live({ close: "2026-09-01", stages: [stage({ status: "POSTPONED" })] })), ["POSTPONED_NO_DATE"]);
  // Postponed to a new date that is still ahead: nothing to chase.
  assert.ok(!codes(live({ close: "2026-09-01", stages: [stage({ status: "POSTPONED", dateIso: "2026-12-01" })] })).includes("POSTPONED_NO_DATE"));
});

test("AT09 an exam held a month ago with no result; a result date that has passed", () => {
  const held = live({ close: "2026-08-01", stages: [stage({ dateIso: "2026-09-05", status: "CONDUCTED" })] });
  assert.deepEqual(codes(held), ["RESULT_MAY_BE_OUT"]);
  assert.deepEqual(codes(live({ close: "2026-08-01", stages: [stage({ dateIso: "2026-09-20", status: "CONDUCTED" })] })), []);
  // The next stage is already dated, or the result is recorded: nothing to chase.
  assert.deepEqual(codes(live({ close: "2026-08-01", stages: [stage({ dateIso: "2026-09-05", status: "CONDUCTED" }), stage({ name: "Tier-II", order: 2, dateIso: "2026-12-01" })] })), []);
  assert.deepEqual(codes(live({ close: "2026-08-01", stages: [stage({ dateIso: "2026-09-05", status: "RESULT_DECLARED" })] })), []);

  const dated = live({ dates: { applicationCloseDate: pending<string | null>("2026-08-01"), resultDate: pending<string | null>("2026-10-06") }, stages: [stage({ dateIso: "2026-09-20", status: "CONDUCTED" })] });
  assert.deepEqual(codes(dated), ["RESULT_DATE_PASSED"]);
  assert.equal(attentionFor(dated, TODAY)[0].level, "CHECK");
  assert.deepEqual(codes({ ...dated, links: [resultLink] }), []);
});

test("AT10 a running job nobody has touched for three weeks, only when nothing else is flagged", () => {
  const stale = live({ close: "2026-11-15", updatedAt: "2026-09-10T00:00:00.000Z" });
  assert.deepEqual(codes(stale), ["NOT_LOOKED_AT"]);
  assert.deepEqual(codes(live({ close: "2026-11-15", updatedAt: "2026-09-25T00:00:00.000Z" })), []);
  assert.deepEqual(codes(live({ close: "2026-10-09", updatedAt: "2026-09-10T00:00:00.000Z" })), ["CLOSES_SOON"]);
  // Nothing ahead at all: it is finished, not stale.
  assert.ok(!codes(live({ close: "2026-08-01", updatedAt: "2026-08-10T00:00:00.000Z", stages: [stage({ dateIso: "2026-09-20", status: "RESULT_DECLARED" })] })).includes("NOT_LOOKED_AT"));
});

suite("Needs attention: the list and the morning message");

const QUIET = live({ title: "Quiet Exam", close: "2026-11-15" });
const CLOSING = live({ title: "Closing Exam", close: "2026-10-09" });
const OVERDUE = live({ title: "Overdue <Exam>", close: "2026-09-01", stages: [stage({ dateIso: "2026-10-05" })] });
const NEAR = live({ title: "Near <Exam>", close: "2026-09-01", stages: [stage({ dateIso: "2026-10-15" })] });
const CLOSED = live({ title: "Closed Exam", close: "2026-10-01" });

test("AT11 the list puts the most pressing job first", () => {
  const list = buildAttentionList([QUIET, CLOSED, CLOSING, OVERDUE], TODAY);
  assert.deepEqual(list.map((j) => j.title), ["Closing Exam", "Closed Exam", "Overdue <Exam>"]);
  assert.equal(list[0].organizationName, "SSC");
});

test("AT12 the morning message writes out pressing items, counts the rest, and reads as quiet on a quiet day", () => {
  const text = buildAttentionDigest(buildAttentionList([QUIET, CLOSED, CLOSING, NEAR, OVERDUE], TODAY), TODAY, 5, "https://lakshyanaukri.in");
  assert.match(text, /LakshyaNaukri — 8 Oct 2026/);
  assert.match(text, /<b>Closing Exam<\/b>\n🔴 Applications close tomorrow/);
  assert.match(text, /<b>Near &lt;Exam&gt;<\/b>\n🟡 Tier-I is in 7 days \(15 Oct 2026\)/);
  assert.ok(!text.includes("Closed Exam") && !text.includes("Overdue"));
  assert.match(text, /2 more to check when free\./);
  assert.ok(text.endsWith("https://lakshyanaukri.in/admin/cms"));

  const quiet = buildAttentionDigest(buildAttentionList([QUIET], TODAY), TODAY, 1, "https://lakshyanaukri.in");
  assert.match(quiet, /Nothing pressing today across 1 live job\./);
  assert.ok(!quiet.includes("to check when free"));
});

test("AT13 today's date is taken in Indian time", () => {
  assert.equal(todayInIndia(new Date("2026-10-07T18:29:00.000Z")), "2026-10-07");
  assert.equal(todayInIndia(new Date("2026-10-07T18:30:00.000Z")), "2026-10-08");
});

suite("Needs attention: periods, tentative dates and groups");

const DEC25 = "2026-12-25";
const said = (over: Partial<ExamStage>, today = DEC25) => attentionFor(live({ close: "2026-09-01", stages: [stage(over)] }), today).map((i) => i.message).join(" | ");

test("AT14 a stage over several days is shown with its whole period, counted from its last day", () => {
  // SAIL Bhilai's walk-in, as recorded.
  assert.match(said({ name: "Walk-in", dateIso: "2026-10-27", dateEndIso: "2026-11-21", dateDisplay: "27 Oct – 21 Nov 2026 (trade-wise)" }), /^Walk-in was dated 27 Oct to 21 Nov 2026 \(ended 34 days ago\)/);
  assert.match(said({ dateIso: "2026-12-20", dateEndIso: "2026-12-24" }), /dated 20 to 24 Dec 2026 \(ended yesterday\)/);
  assert.match(said({ dateIso: "2026-12-30", dateEndIso: "2027-01-02" }), /^Tier-I starts in 5 days \(30 Dec 2026 to 2 Jan 2027\)/);
  // Several days only in the display text: shown as written; the last day is not known, so the count says "began".
  assert.match(said({ dateIso: "2026-11-23", dateDisplay: "23 Nov 2026 & 25 Nov 2026" }), /dated 23 Nov 2026 & 25 Nov 2026 \(began 32 days ago\)/);
  // One day, whatever else the display text says.
  assert.match(said({ dateIso: "2026-12-20", dateDisplay: "20 Dec 2026, 10:00 AM to 12:15 PM" }), /dated 20 Dec 2026 \(5 days ago\)/);
  // Held: the month without a result also runs from the last day.
  assert.equal(said({ dateIso: "2026-11-01", dateEndIso: "2026-11-26", status: "CONDUCTED" }), "");
  assert.match(said({ dateIso: "2026-11-01", dateEndIso: "2026-11-25", status: "CONDUCTED" }), /^Tier-I was held 1 to 25 Nov 2026 \(ended 30 days ago\) and no result/);
});

test("AT15 a tentative date is said once and nobody is asked to confirm it", () => {
  // IOCL Panipat's document verification, as recorded.
  const panipat = live({ close: "2026-12-01", stages: [stage({ name: "Document Verification", dateIso: "2027-01-11", dateEndIso: "2027-01-14", certainty: "TENTATIVE" })] });
  const items = attentionFor(panipat, DEC25);
  assert.deepEqual(items, [{ level: "WATCH", code: "TENTATIVE_DATE_NEAR", message: "Document Verification starts in 17 days (11 to 14 Jan 2027). Official notice says tentative." }]);
  // Nearer, without an admit card: still one quiet line, no warning.
  assert.deepEqual(attentionFor(panipat, "2027-01-04").map((i) => [i.level, i.message]), [["WATCH", "Document Verification starts in 7 days (11 to 14 Jan 2027). Official notice says tentative. No admit card link yet."]]);
  assert.ok(!attentionFor({ ...panipat, links: [admitCard] }, "2027-01-04")[0].message.includes("admit card"));
  // Three days away it is critical, tentative or not.
  const near = attentionFor(panipat, "2027-01-08");
  assert.deepEqual(near.map((i) => [i.level, i.code]), [["NOW", "EXAM_NEAR_NO_ADMIT_CARD"]]);
  assert.match(near[0].message, /\(11 to 14 Jan 2027; official notice says tentative\)/);
  for (const day of [DEC25, "2027-01-04", "2027-01-10"]) assert.ok(!attentionFor(panipat, day).some((i) => /confirm/i.test(i.message)));
});

test("AT17 the city slip and the admit card are asked for separately; a slip never counts as the card", () => {
  const link = (type: CmsRecruitmentLink["type"], label: string, url = "https://rrb.example.in/x"): CmsRecruitmentLink => ({ type, label, url, official: true });
  const exam = (links: CmsRecruitmentLink[], over: Partial<ExamStage> = {}) => live({ close: "2026-09-01", stages: [stage({ dateIso: "2026-10-18", ...over })], links });
  const found = (r: RecruitmentRecord, today = TODAY) => attentionFor(r, today).map((i) => [i.level, i.code]);
  const CARD = "EXAM_NEAR_NO_ADMIT_CARD", CITY = "EXAM_NEAR_NO_CITY_SLIP";

  // Neither link: two alerts, one for each.
  assert.deepEqual(found(exam([])), [["SOON", CARD], ["SOON", CITY]]);
  // The slip however it was saved, also under "admit card": the card is still asked for, and the slip is said to be there.
  const slips = [
    link("EXAM_NOTICE", "Exam city intimation slip"), link("OTHER", "City slip"), link("ADMIT_CARD", "City Intimation (Exam)"),
    link("ADMIT_CARD", "Check your exam city"), link("ADMIT_CARD", "Admit card", "https://rrb.example.in/getdata?cenum=07/2026&category=City%20Intimation%20(Exam)"),
  ];
  for (const slip of slips) {
    assert.deepEqual(found(exam([slip])), [["SOON", CARD]], slip.label);
    assert.match(attentionFor(exam([slip]), TODAY)[0].message, /The city slip link is there, but there is no admit card link\. Check whether the admit card is out\./);
    assert.deepEqual(found(exam([slip]), "2026-10-15"), [["NOW", CARD]], "critical from 3 days before");
    assert.deepEqual(found(exam([slip], { status: "ADMIT_CARD_OUT" })), [["SOON", CARD]], "status set for the slip");
    assert.deepEqual(found(exam([slip], { certainty: "TENTATIVE" })), [["SOON", CARD]], "a slip is out, so the exam is on");
    assert.deepEqual(found(exam([slip, admitCard])), [], "both there");
  }
  // The admit card is there: the slip no longer matters. So too for one link that covers both.
  for (const card of [admitCard, link("ADMIT_CARD", "City slip and admit card"), link("ADMIT_CARD", "Phase-I Call Letter")]) assert.deepEqual(found(exam([card])), []);
  // A notice about both is neither.
  assert.deepEqual(found(exam([link("EXAM_NOTICE", "Exam city and Admission Certificate information")])), [["SOON", CARD], ["SOON", CITY]]);
  // The public page shows this one as "Exam city", so it is no admit card here either.
  assert.match(attentionFor(exam([link("ADMIT_CARD", "Exam city (this is not the admit card)")]), TODAY)[0].message, /The city slip link is there, but there is no admit card link/);
  // From 3 days before only the admit card counts; interviews and document checks have no slip; a tentative date brings no warning.
  assert.deepEqual(found(exam([]), "2026-10-15"), [["NOW", CARD]]);
  assert.deepEqual(found(exam([], { name: "Document Verification & Interview" })), [["SOON", CARD]]);
  assert.deepEqual(found(exam([], { certainty: "TENTATIVE" })), [["WATCH", "TENTATIVE_DATE_NEAR"]]);
});

test("AT20 a link the public page does not show, because its label and address name different things, does not count", () => {
  const near = live({ stages: [stage({ dateIso: "2026-10-10" })], links: [{ ...admitCard, url: "https://ssc.gov.in/files/answer-key.pdf" }] });
  assert.deepEqual(codes(near), ["EXAM_NEAR_NO_ADMIT_CARD"]);
  assert.match(attentionFor(near, TODAY)[0].message, /One is saved but not shown to the public/);
  assert.deepEqual(codes(live({ stages: [stage({ dateIso: "2026-10-10" })], links: [admitCard] })), []);
});

test("AT18 an unconfirmed past stage never sits with the urgent items, on the list or in the morning message", () => {
  const mixed = live({ title: "Mixed Exam", close: "2026-10-09", stages: [stage({ dateIso: "2026-10-07" }), stage({ name: "Tier-II", order: 2, dateIso: "2026-10-10" })] });
  const list = buildAttentionList([mixed], TODAY);
  const groups = groupAttention(list);
  assert.deepEqual(groups.map((g) => [g.label, g.jobs[0].items.map((i) => i.code)]), [["Critical", ["CLOSES_SOON", "EXAM_NEAR_NO_ADMIT_CARD"]], ["Housekeeping", ["STAGE_DATE_PASSED"]]]);
  assert.doesNotMatch(buildAttentionDigest(list, TODAY, 1, "https://lakshyanaukri.in"), /was dated/);
});

test("AT16 the four groups, in order, each with only its own items", () => {
  const TENTATIVE = live({ title: "Tentative Exam", close: "2026-09-01", stages: [stage({ dateIso: "2026-10-27", certainty: "TENTATIVE" })] });
  const BOTH = live({ title: "Both Exam", close: "2026-10-08", stages: [stage({ dateIso: "2026-10-01" })] });
  const groups = groupAttention(buildAttentionList([QUIET, CLOSED, TENTATIVE, NEAR, CLOSING, OVERDUE, BOTH], TODAY));
  assert.deepEqual(groups.map((g) => [g.label, g.jobs.map((j) => j.title)]), [
    ["Critical", ["Both Exam", "Closing Exam"]],
    ["High", ["Near <Exam>"]],
    ["Monitoring", ["Tentative Exam"]],
    ["Housekeeping", ["Both Exam", "Overdue <Exam>", "Closed Exam"]], // passed dates first
  ]);
  assert.ok(groups.every((g) => g.jobs.every((j) => j.items.every((i) => i.level === g.level))));
  assert.deepEqual(groupAttention([]), []);
});
