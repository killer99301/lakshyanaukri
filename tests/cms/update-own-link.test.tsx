// Each update's button opens its OWN link (owner, 25 Dec 2026): lib/update-links.ts decides which of a recruitment's
// several results, merit lists, admit cards, corrigenda and exam city links belongs to which update; the job page's
// Important update block and the Latest updates archive both use it. In doubt: no button, never a wrong one.
// SYNTHETIC data only (the repository is public): invented boards, titles and addresses. Jobs are built the way
// public pages get them: record → published snapshot → page data (the adapter).
//   npx tsx --tsconfig tsconfig.json tests/cms/update-own-link.test.tsx
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import type { AnnouncementEventKind, ExamStage, Opportunity, UpdateRecord } from "@/types";
import type { CmsRecruitmentLink, ProvenanceField, RecruitmentRecord } from "@/types/recruitment-record";
import { projectForPreview } from "@/lib/cms/projector";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import { announcementAction, classifyAnnouncements, pickImportantUpdate } from "@/lib/important-update";
import { announcementLink, purposeOfLink } from "@/lib/link-purpose";
import { lifecycleLinksFrom } from "@/lib/cms/lifecycle-links";
import { buildFeed } from "@/lib/updates-feed";
import { JobDetailHeader } from "@/components/jobs/JobDetailHeader";
import { UpdateList } from "@/components/updates/UpdateRow";

const NOW = new Date("2097-03-03T06:00:00Z"); // 3 Mar 2097, India
const B = "https://uol.example.gov.in";
const PORTAL = "https://exam-agency.example.com/forms/88/login.html"; // not official, says nothing
const pf = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
const L = (type: string, label: string, url: string, over: Partial<CmsRecruitmentLink> = {}): CmsRecruitmentLink => ({ type, label, url, official: true, ...over }) as CmsRecruitmentLink;
const S = (name: string, order: number, dateIso?: string): ExamStage => ({ name, order, status: "SCHEDULED", kind: "SELECTION", certainty: "CONFIRMED", ...(dateIso ? { dateIso } : {}) });
const TIERS = [S("Tier-I", 1, "2097-01-20"), S("Tier-II", 2, "2097-03-06"), S("Interview", 3, "2097-04-20")];
const ONE = [S("Written Test", 1, "2097-03-06")];
let n = 0;
const upd = (title: string, kind?: AnnouncementEventKind, stage?: string, over: Partial<UpdateRecord> = {}): UpdateRecord =>
  ({ id: `u-${++n}`, date: "2097-02-20", type: "GENERAL_NOTICE", title, description: "Details.", ...(kind ? { event: { kind, ...(stage ? { stage } : {}) } } : {}), ...over });

interface Over { links?: CmsRecruitmentLink[]; updates?: UpdateRecord[]; stages?: ExamStage[]; close?: string; posts?: string[] }
const REC = (o: Over) => ({
  id: "rec-uol", slug: "test-uol-exam-2097", draftState: "DRAFT", recordRevision: "r1",
  identity: { organizationId: "test-uol-board", organizationName: "Test UOL Board", recruitmentYear: 2097, title: pf("TEST UOL Exam 2097") },
  dates: { applicationOpenDate: pf("2097-01-01"), applicationCloseDate: pf(o.close ?? "2097-03-31") }, vacancies: {}, financial: {},
  links: o.links ?? [], documents: [], updates: o.updates ?? [], examStages: o.stages ?? TIERS,
  ...(o.posts ? { eligibility: pf(o.posts.map((post) => ({ post }))) } : {}),
  lifecycle: { status: "UPCOMING", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" },
  createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-03-01T00:00:00Z",
} as unknown as RecruitmentRecord);
const page = (o: Over) => snapshotToGovernmentRecruitment(projectForPreview(REC(o))) as unknown as Opportunity;

/** Each update's button, by title: "label url", or null. Whatever is current or not, so the choice itself is seen. */
function choices(o: Over): Record<string, string | null> {
  const job = page(o);
  return Object.fromEntries(classifyAnnouncements(job, NOW).map((c) => {
    const a = announcementAction(job, c, NOW).action;
    return [c.u.title, a ? `${a.label} ${a.url.replace(B, "")}` : null];
  }));
}
const one = (u: UpdateRecord, o: Omit<Over, "updates">) => choices({ ...o, updates: [u] })[u.title];

suite("Several links of one kind in one recruitment");

const RESULTS = [
  L("RESULT", "Tier-II merit list: Junior Engineer", `${B}/r2-je.pdf`), L("RESULT", "Tier-II merit list: Assistant", `${B}/r2-as.pdf`),
  L("RESULT", "Tier-I result", `${B}/r1.pdf`), L("CUT_OFF", "Tier-I cut-off marks", `${B}/c1.pdf`),
];

test("OL01 results and merit lists: the one of its own stage, not the first saved", () => {
  const got = choices({ links: RESULTS, updates: [
    upd("Tier-I result declared", "RESULT", "Tier-I"), upd("Tier-I cut-off out", "CUT_OFF", "Tier-I"),
    upd("Junior Engineer: Tier-II merit list out", "RESULT", "Tier-II"), upd("Assistant: Tier-II merit list out", "RESULT", "Tier-II"),
    upd("Tier-II results declared", "RESULT", "Tier-II"), upd("Interview result declared", "RESULT", "Interview"),
  ] });
  assert.deepEqual(got, {
    "Tier-I result declared": "Check result /r1.pdf", "Tier-I cut-off out": "View cut-off /c1.pdf",
    "Junior Engineer: Tier-II merit list out": "View merit list /r2-je.pdf", "Assistant: Tier-II merit list out": "View merit list /r2-as.pdf",
    "Tier-II results declared": null, "Interview result declared": null,
  });
});

test("OL02 the order the links are saved in changes nothing", () => {
  const updates = [upd("Tier-I result declared", "RESULT", "Tier-I"), upd("Assistant: Tier-II merit list out", "RESULT", "Tier-II")];
  assert.deepEqual(choices({ links: [...RESULTS].reverse(), updates }), choices({ links: RESULTS, updates }));
});

test("OL03 admit cards: each stage's own, written as I or 1; none for a stage without one, and that is said", () => {
  const links = [L("ADMIT_CARD", "Admit card (Tier 1)", `${B}/a1`), L("ADMIT_CARD", "Tier 2 e-call letter", `${B}/a2`)];
  assert.equal(one(upd("Tier-II admit card released", "ADMIT_CARD", "Tier-II"), { links }), "Download admit card /a2");
  const interview = upd("Interview call letters out", "ADMIT_CARD", "Interview");
  const imp = pickImportantUpdate(page({ links, updates: [interview] }), NOW)!;
  assert.equal(imp.action, undefined);
  assert.match(imp.noAction ?? "", /^Admit card link not on this page yet/);
});

test("OL04 corrigenda: by number, by what they are about, or the update's own notice", () => {
  const links = [L("CORRIGENDUM", "Corrigendum 1", `${B}/k1.pdf`), L("CORRIGENDUM", "Corrigendum-II", `${B}/k2.pdf`), L("CORRIGENDUM", "Age limit corrigendum", `${B}/k3.pdf`)];
  assert.equal(one(upd("Second corrigendum: vacancies revised", "CORRIGENDUM"), { links }), "Official corrigendum /k2.pdf");
  assert.equal(one(upd("Age limit changed", "CORRIGENDUM"), { links }), "Official corrigendum /k3.pdf");
  assert.equal(one(upd("Fee changed", "CORRIGENDUM"), { links }), null, "three to choose from, none named");
  assert.equal(one(upd("Fee changed", "CORRIGENDUM", undefined, { sourceUrl: `${B}/k4.pdf` }), { links }), "Official corrigendum /k4.pdf", "its own notice");
});

test("OL05 exam city: its own link per stage, never the admit card, and never for an admit card update", () => {
  const stages = [S("CBT-1", 1, "2097-03-05"), S("CBT-2", 2, "2097-03-25")];
  const links = [L("ADMIT_CARD", "CBT-1 admit card", `${B}/a1`), L("OTHER", "CBT-1 exam city (login)", `${B}/city1`), L("OTHER", "CBT-2 exam city (login)", `${B}/city2`)];
  const got = choices({ stages, links, updates: [
    upd("CBT-2 exam city out: log in to check (this is not the admit card)", "OTHER", "CBT-2"),
    upd("CBT-1 exam city intimation out", "ADMIT_CARD", "CBT-1", { action: "ADMIT_CARD" }), upd("CBT-1 admit cards out", "ADMIT_CARD", "CBT-1"),
  ] });
  assert.deepEqual(Object.values(got), ["Check exam city /city2", "Check exam city /city1", "Download admit card /a1"]);
  assert.equal(one(upd("CBT-1 admit cards out", "ADMIT_CARD", "CBT-1"), { stages, links: links.slice(1) }), null);
  assert.equal(one(upd("CBT-1 admit cards out", "ADMIT_CARD", "CBT-1"), { stages, links: [L("ADMIT_CARD", "Admit card", `${B}/ExamCityIntimation/login`)] }), null, "label and address disagree");
  assert.equal(one(upd("CBT-1 exam city out", "OTHER", "CBT-1"), { stages, links: links.slice(0, 1) }), null);
});

test("OL06 answer keys: a final key is not the provisional one", () => {
  const links = [L("ANSWER_KEY", "Provisional answer key", `${B}/p`), L("ANSWER_KEY", "Final answer key", `${B}/f`)];
  assert.equal(one(upd("Final answer key released", "ANSWER_KEY"), { stages: ONE, links }), "Check answer key /f");
  assert.equal(one(upd("Final answer key released", "ANSWER_KEY"), { stages: ONE, links: links.slice(0, 1) }), null);
  assert.equal(one(upd("Final answer key released", "ANSWER_KEY"), { stages: ONE, links: [L("ANSWER_KEY", "Answer key", `${B}/k`)] }), null, "it may be the provisional one");
});

suite("The update's own address");

test("OL07 its own address wins when the job stores it as that kind of link, whatever the labels say", () => {
  const links = [L("RESULT", "Result", `${B}/a`), L("RESULT", "Result (2)", `${B}/b`)];
  assert.equal(one(upd("Result declared", "RESULT", undefined, { sourceUrl: `${B}/b` }), { links }), "Check result /b");
});

test("OL08 not stored: used only on an official site, and only when it is the thing itself", () => {
  const links = RESULTS;
  const own = (sourceUrl: string, kind: AnnouncementEventKind = "RESULT") => one(upd("Interview news", kind, "Interview", { sourceUrl }), { links });
  assert.equal(own(`${B}/final/77.pdf`), "Check result /final/77.pdf");
  assert.equal(own("https://news.example.com/result-story"), null, "not known to be official");
  assert.equal(own("https://www.sarkariresult.com/x"), null, "a job-news site");
  assert.equal(own(`${B}/`), null, "a front page is not a result");
  assert.equal(own(`${B}/files/9.pdf`, "ADMIT_CARD"), null, "a file is the notice, not the login page");
});

test("OL09 one update's own link is not given to another", () => {
  const got = choices({ links: [L("RESULT", "Result", `${B}/a`)], updates: [upd("Tier-I result declared", "RESULT", "Tier-I", { sourceUrl: `${B}/a` }), upd("Tier-II result declared", "RESULT", "Tier-II", { action: "RESULT" })] });
  assert.deepEqual(got, { "Tier-I result declared": "Check result /a", "Tier-II result declared": null });
});

suite("One link, and what it may be used for");

test("OL10 a single link that does not say whose it is, in a job with one stage: used, unless two updates tell of different ones", () => {
  const links = [L("RESULT", "Result", `${B}/a`)], stages = ONE;
  const r1 = upd("Written Test result declared", "RESULT", "Written Test");
  assert.equal(one(r1, { stages, links }), "Check result /a");
  // The same event told twice (by the stage change and by hand) is one event.
  const auto = upd("Written Test: result declared", undefined, undefined, { type: "EXAM_NOTICE", field: "Written Test" });
  assert.deepEqual(Object.values(choices({ stages, links, updates: [auto, r1] })), ["Check result /a", "Check result /a"]);
  const l1 = upd("First merit list out", "RESULT"), l2 = upd("Second merit list out", "RESULT");
  assert.deepEqual(Object.values(choices({ stages, links, updates: [l1, l2] })), [null, null]);
  // Not even when reviewed as using the job's own link: it cannot be both lists.
  assert.deepEqual(Object.values(choices({ stages, links, updates: [{ ...l1, action: "RESULT" }, { ...l2, action: "RESULT" }] })), [null, null]);
  assert.equal(one({ ...l2, action: "RESULT" }, { stages, links }), null, "a second list means there was a first");
  // Two updates that do not contradict each other: the one recorded as using the job's link has it.
  const marks = upd("Marks of all candidates in the result", "RESULT", undefined, { action: "RESULT" });
  assert.equal(choices({ stages, links, updates: [r1, marks] })[marks.title], "Check result /a");
});

test("OL11 a single link that names another stage, post or step is not used", () => {
  const t2 = upd("Tier-II result declared", "RESULT", "Tier-II");
  for (const label of ["Tier-I result", "Interview result", "Result of Tier I"]) assert.equal(one(t2, { links: [L("RESULT", label, `${B}/a`)] }), null, label);
  const posts = ["Driver", "Bus Conductor"], stages = ONE;
  assert.equal(one(upd("Conductor result declared", "RESULT"), { posts, stages, links: [L("RESULT", "Result: Drivers", `${B}/a`)] }), null);
  assert.equal(one(upd("Driver result declared", "RESULT"), { posts, stages, links: [L("RESULT", "Result: Drivers", `${B}/a`)] }), "Check result /a");
});

test("OL12 a title naming two stages is not taken for the second one", () => {
  const u = upd("Tier-I result declared; interview from 20 April", "RESULT");
  assert.equal(one(u, { links: [L("RESULT", "Interview result", `${B}/i`), L("RESULT", "Tier-II result", `${B}/2`)] }), null);
  assert.equal(one({ ...u, event: { kind: "RESULT", stage: "Tier-I" } }, { links: [L("RESULT", "Interview result", `${B}/i`), L("RESULT", "Tier-I result", `${B}/1`)] }), "Check result /1");
  assert.equal(one(upd("CBT 6 March: admit card out", "ADMIT_CARD"), { stages: [S("CBT", 1, "2097-03-06")], links: [L("ADMIT_CARD", "Admit card", `${B}/a`)] }), "Download admit card /a", "a date is not a stage number");
});

suite("A link that does not name its stage, in a job with several stages (owner, 26 Dec 2026)");

const PLAIN: Array<[string, AnnouncementEventKind, CmsRecruitmentLink]> = [
  ["admit card", "ADMIT_CARD", L("ADMIT_CARD", "Admit card", `${B}/a`)], ["result", "RESULT", L("RESULT", "Result", `${B}/a`)],
  ["answer key", "ANSWER_KEY", L("ANSWER_KEY", "Answer key", `${B}/a`)], ["cut-off", "CUT_OFF", L("CUT_OFF", "Cut-off", `${B}/a`)],
];

test("OL19 'use the job's admit card link' never opens an earlier stage's: recorded or not, held or not, for every kind", () => {
  const held = [{ ...TIERS[0], status: "RESULT_DECLARED" as const }, TIERS[1], TIERS[2]];
  for (const [what, kind, link] of PLAIN) for (const stages of [TIERS, held]) for (const stage of ["Tier-I", "Tier-II"]) {
    const u = upd(`${stage} ${what} out`, kind, stage);
    for (const x of [u, { ...u, action: kind as UpdateRecord["action"] }]) assert.equal(one(x, { stages, links: [link] }), null, `${stage} ${what}`);
    assert.equal(one({ ...u, action: kind as UpdateRecord["action"] }, { stages, links: [{ ...link, label: `${stage} ${what}` }] }) !== null, stage === "Tier-II" || kind !== "ADMIT_CARD", `named: ${stage} ${what}`);
  }
  assert.equal(one(upd("Admit cards out", "ADMIT_CARD", undefined, { action: "ADMIT_CARD" }), { links: [PLAIN[0][2]] }), null, "the update names no stage either");
});

test("OL20 the update's own address, or the stage in 'applies to', still settles it; nothing is said to be missing", () => {
  const [, , card] = PLAIN[0], u = upd("Tier-II admit card out", "ADMIT_CARD", "Tier-II");
  assert.equal(one({ ...u, sourceUrl: card.url }, { links: [card] }), "Download admit card /a");
  assert.equal(one(u, { links: [{ ...card, appliesTo: "Tier-II" }] }), "Download admit card /a");
  const imp = pickImportantUpdate(page({ links: [card], updates: [u] }), NOW)!;
  assert.deepEqual([imp.action, imp.noAction], [undefined, undefined]);
});

test("OL21 one stage keeps its button: with other announcements beside it, stages saved without a class, or none saved", () => {
  const u = upd("Admit cards out", "ADMIT_CARD"), links = [PLAIN[0][2]];
  const milestones: ExamStage[] = [{ ...S("Result", 2, "2097-04-01"), kind: "RESULT" }, { ...S("Training", 3), kind: "TRAINING" }];
  const got = "Download admit card /a";
  assert.equal(one(u, { stages: ONE, links }), got);
  assert.equal(one(u, { stages: [...ONE, ...milestones], links }), got);
  assert.equal(one(u, { stages: [...ONE, ...milestones].map(({ kind: _k, ...s }) => s as ExamStage), links }), got);
  assert.equal(one(u, { stages: [], links }), got);
  assert.equal(one(upd("Written Test result out", "RESULT", "Written Test"), { stages: [...ONE, ...milestones], links: [PLAIN[1][2]] }), "Check result /a");
  assert.equal(one(upd("Tier-II admit cards out", "ADMIT_CARD"), { stages: [], links }), null, "a Tier-II means there is a Tier-I");
  assert.equal(one(upd("Interview call letters out", "ADMIT_CARD"), { stages: ONE, links }), null, "the update names a stage the job does not list");
});

test("OL22 what cannot be another stage's: an interview has no answer key; a final result is one; 'written' is the only written test", () => {
  const stages = [ONE[0], TIERS[2]];
  assert.equal(one(upd("Written Test answer key out", "ANSWER_KEY", "Written Test"), { stages, links: [PLAIN[2][2]] }), "Check answer key /a");
  assert.equal(one(upd("Final result declared", "RESULT"), { stages: TIERS, links: [L("RESULT", "Final result", `${B}/a`)] }), "Check result /a");
  assert.equal(one(upd("CBT admit card out", "ADMIT_CARD", "CBT"), { stages: [S("CBT", 1, "2097-03-06"), TIERS[2]], links: [L("ADMIT_CARD", "Written exam admit card", `${B}/a`)] }), "Download admit card /a");
  assert.equal(one(upd("Written exam admit card out", "ADMIT_CARD"), { links: [L("ADMIT_CARD", "Written exam admit card", `${B}/a`)] }), null, "Tier-I or Tier-II?");
});

suite("Links saved as one thing that say they are another (owner, 26 Dec 2026)");

const UNCLEAR: Array<[AnnouncementEventKind, CmsRecruitmentLink]> = [
  ["RESULT", L("RESULT", "Answer key", `${B}/x`)], ["RESULT", L("RESULT", "Result", `${B}/files/final-answer-key.pdf`)],
  ["ANSWER_KEY", L("ANSWER_KEY", "Result", `${B}/x`)], ["ANSWER_KEY", L("ANSWER_KEY", "Answer key", `${B}/docs/Merit_List.pdf`)],
  ["ADMIT_CARD", L("ADMIT_CARD", "Result", `${B}/x`)], ["ADMIT_CARD", L("ADMIT_CARD", "Admit card", `${B}/exam/answerKey.html`)],
  ["ADMIT_CARD", L("ADMIT_CARD", "Admit card", `${B}/ExamCityIntimation/login`)], ["CUT_OFF", L("CUT_OFF", "Admit card", `${B}/x`)],
];

test("OL23 no button anywhere: not on the update, not in the downloads box, not on the result, admit card and answer key pages", () => {
  for (const [kind, link] of UNCLEAR) {
    const what = `${link.type}: ${link.label} ${link.url}`;
    const u = upd("News of the written test out", kind, undefined, { action: kind as UpdateRecord["action"] });
    const job = page({ stages: ONE, links: [link], updates: [u] });
    assert.equal(job.type === "government" ? job.downloads?.length : -1, 0, what);
    assert.equal(pickImportantUpdate(job, NOW)?.action, undefined, what);
    assert.equal(buildFeed([job], NOW)[0].action, undefined, what);
    assert.equal(one({ ...u, sourceUrl: link.url }, { stages: ONE, links: [link] }), null, `${what}, as the update's own address`);
    // The notice link in the history keeps the neutral words.
    const named = page({ stages: ONE, links: [link], updates: [{ ...u, sourceUrl: link.url }] });
    assert.equal(announcementLink(named, named.updates![0])?.label, "Open official link", what);
    const lists = lifecycleLinksFrom([projectForPreview({ ...REC({ stages: ONE, links: [link] }) })]);
    assert.equal(lists.results.length + lists.admitCards.length + lists.answerKeys.length, 0, what);
  }
});

test("OL24 what only looks like a contradiction is not one", () => {
  const clear: Array<[string, string, string, string]> = [
    ["RESULT", "Candidates admitted to the interview", `${B}/x`, "RESULT"], ["ANSWER_KEY", "Answer key", `${B}/results/ak-7.pdf`, "ANSWER_KEY"],
    ["RESULT", "Result and answer key", `${B}/x`, "RESULT"], ["RESULT", "Merit list with cut-off marks", `${B}/x`, "RESULT"],
    ["CUT_OFF", "Cut-off marks", `${B}/result.pdf`, "CUT_OFF"], ["ADMIT_CARD", "Admit card", `${B}/result-and-admit-card.aspx`, "ADMIT_CARD"],
    ["ADMIT_CARD", "E-call letter", "https://exam-agency.example.com/forms/88/login.html", "ADMIT_CARD"],
  ];
  for (const [type, label, url, want] of clear) assert.equal(purposeOfLink(L(type, label, url)), want, `${label} ${url}`);
});

suite("Safety rules");

test("OL13 job-news sites and saved copies are never the button; what is not marked official is not called so", () => {
  const u = upd("Tier-I result declared", "RESULT", "Tier-I");
  assert.equal(one(u, { links: [L("RESULT", "Tier-I result", "https://www.sarkariresult.com/x", { official: false })] }), null);
  assert.equal(one(u, { links: [L("RESULT", "Tier-I result", "https://drive.example.com/copy", { official: false, savedFrom: `${B}/a` })] }), null);
  assert.equal(one(u, { links: [L("RESULT", "Tier-I result", "https://www.sarkariresult.com/x", { official: false }), L("RESULT", "Tier-I result", `${B}/a`)] }), "Check result /a");
  assert.equal(one(upd("Posts revised", "CORRIGENDUM"), { links: [L("CORRIGENDUM", "Change", "https://files.example.com/c.pdf", { official: false })] }), "Corrigendum https://files.example.com/c.pdf");
});

test("OL14 an admit card or exam city link of a stage already held is not offered, even when the update names no stage", () => {
  assert.equal(one(upd("Admit cards out", "ADMIT_CARD"), { links: [L("ADMIT_CARD", "Tier-I admit card", `${B}/a1`)] }), null);
  const held = (over: Partial<ExamStage>, label = "Admit card") => one(upd("Admit cards out", "ADMIT_CARD"), { stages: [{ ...ONE[0], ...over }], links: [L("ADMIT_CARD", label, `${B}/a`)] });
  assert.equal(held({}), "Download admit card /a");
  assert.equal(held({ dateIso: "2097-03-01" }), null, "the job's only exam is over");
  assert.equal(held({ dateIso: undefined, status: "CONDUCTED" }), null, "marked as held, with no date");
  assert.equal(held({ dateIso: "2097-02-20", dateDisplay: "20 Feb – 10 Mar 2097" }), "Download admit card /a", "its last day is not known");
  assert.equal(held({ dateIso: "2097-03-01" }, "Interview call letter"), null, "not the update's");
  assert.equal(one(upd("Exam city out", "OTHER"), { links: [L("OTHER", "Tier-I exam city", `${B}/c1`)] }), null);
});

test("OL15 the application button: only while open; not one of several portals by chance", () => {
  const ext = upd("Last date extended", "EXTENSION");
  const a = L("APPLY_ONLINE", "Apply Online", PORTAL);
  assert.equal(one(ext, { links: [a] }), `Apply online ${PORTAL}`);
  assert.equal(one(ext, { links: [a], close: "2097-03-01" }), null);
  const two = [L("APPLY_ONLINE", "Apply Online", `${B}/iti`, { appliesTo: "ITI trade apprentices" }), L("APPLY_ONLINE", "Apply Online", `${B}/grad`, { appliesTo: "Graduate apprentices" })];
  assert.equal(one(ext, { links: two }), null);
  assert.equal(one(upd("Graduate apprentices: last date extended", "EXTENSION"), { links: two }), "Apply online /grad");
});

suite("The pages");

test("OL16 the job page and Latest updates open the same link, and the history keeps the update's own notice", () => {
  const u = upd("Tier-I result declared", "RESULT", "Tier-I", { sourceUrl: `${B}/notice-5.html` });
  const job = page({ links: RESULTS, updates: [u] });
  const header = renderToStaticMarkup(<JobDetailHeader job={job} now={NOW} />);
  assert.match(header, new RegExp(`data-important-action="true" href="${B}/r1.pdf"`));
  assert.match(header, new RegExp(`data-important-notice="true" href="${B}/notice-5.html"`));
  const feed = buildFeed([job], NOW);
  assert.deepEqual(feed[0].action, { label: "Check result", url: `${B}/r1.pdf` });
  assert.ok(renderToStaticMarkup(<UpdateList entries={feed} />).includes(`${B}/r1.pdf`));
});

test("OL17 older records: no kind, no stage, no action; the title and the stage a change names are enough", () => {
  const old = (title: string, over: Partial<UpdateRecord> = {}) => upd(title, undefined, undefined, { type: "EXAM_NOTICE", ...over });
  assert.equal(one(old("Tier-I result declared"), { links: RESULTS }), "Check result /r1.pdf");
  assert.equal(one(old("Tier-I: result declared", { field: "Tier-I", newValue: "Result declared" }), { links: RESULTS }), "Check result /r1.pdf");
  assert.equal(one(old("Result declared"), { stages: ONE, links: [L("RESULT", "Result", `${B}/a`)] }), "Check result /a");
  assert.equal(one(old("Help desk number added"), { links: RESULTS }), null);
  assert.equal("updateLinks" in page({ links: RESULTS }), false, "a job without updates carries nothing new");
});

test("OL18 nothing that was not chosen becomes public, and a superseded update gets no link", () => {
  const links = [L("CORRIGENDUM", "Corrigendum 1", `${B}/k1.pdf`), L("CORRIGENDUM", "Corrigendum 2", `${B}/hidden-k2.pdf`), L("OTHER", "Internal pointer", `${B}/hidden-x`)];
  const gone = upd("Corrigendum 2 issued", "CORRIGENDUM", undefined, { superseded: { on: "2097-02-21", by: "admin", reason: "wrong", sourceUrl: `${B}/z.pdf` } });
  const job = page({ links, updates: [upd("Corrigendum 1 issued", "CORRIGENDUM"), gone] });
  assert.ok(!JSON.stringify(job).includes("hidden-"));
  assert.equal(job.type === "government" && gone.id in (job.updateLinks ?? {}), false);
});
