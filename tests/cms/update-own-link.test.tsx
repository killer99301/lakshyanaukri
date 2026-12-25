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
let n = 0;
const upd = (title: string, kind?: AnnouncementEventKind, stage?: string, over: Partial<UpdateRecord> = {}): UpdateRecord =>
  ({ id: `u-${++n}`, date: "2097-02-20", type: "GENERAL_NOTICE", title, description: "Details.", ...(kind ? { event: { kind, ...(stage ? { stage } : {}) } } : {}), ...over });

interface Over { links?: CmsRecruitmentLink[]; updates?: UpdateRecord[]; stages?: ExamStage[]; close?: string; posts?: string[] }
const page = (o: Over) => snapshotToGovernmentRecruitment(projectForPreview({
  id: "rec-uol", slug: "test-uol-exam-2097", draftState: "DRAFT", recordRevision: "r1",
  identity: { organizationId: "test-uol-board", organizationName: "Test UOL Board", recruitmentYear: 2097, title: pf("TEST UOL Exam 2097") },
  dates: { applicationOpenDate: pf("2097-01-01"), applicationCloseDate: pf(o.close ?? "2097-03-31") }, vacancies: {}, financial: {},
  links: o.links ?? [], documents: [], updates: o.updates ?? [], examStages: o.stages ?? TIERS,
  ...(o.posts ? { eligibility: pf(o.posts.map((post) => ({ post }))) } : {}),
  lifecycle: { status: "UPCOMING", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" },
  createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-03-01T00:00:00Z",
} as unknown as RecruitmentRecord)) as unknown as Opportunity;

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
  assert.equal(one(upd("Final answer key released", "ANSWER_KEY"), { links }), "Check answer key /f");
  assert.equal(one(upd("Final answer key released", "ANSWER_KEY"), { links: links.slice(0, 1) }), null);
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

test("OL10 a single link that does not say whose it is: used for a single update; not when two stages could claim it", () => {
  const links = [L("RESULT", "Result", `${B}/a`)];
  const t1 = upd("Tier-I result declared", "RESULT", "Tier-I"), t2 = upd("Tier-II result declared", "RESULT", "Tier-II");
  assert.equal(one(t1, { links }), "Check result /a");
  assert.deepEqual(Object.values(choices({ links, updates: [t1, t2] })), [null, null]);
  // The same event told twice (by the stage change and by hand) is one event.
  const auto = upd("Tier-I: result declared", undefined, undefined, { type: "EXAM_NOTICE", field: "Tier-I" });
  assert.deepEqual(Object.values(choices({ links, updates: [auto, t1] })), ["Check result /a", "Check result /a"]);
  // Recorded, when the update was reviewed, as using the job's own link.
  assert.equal(choices({ links, updates: [t1, { ...t2, action: "RESULT" }] })["Tier-II result declared"], "Check result /a");
});

test("OL11 a single link that names another stage, post or step is not used", () => {
  const t2 = upd("Tier-II result declared", "RESULT", "Tier-II");
  for (const label of ["Tier-I result", "Interview result", "Result of Tier I"]) assert.equal(one(t2, { links: [L("RESULT", label, `${B}/a`)] }), null, label);
  const posts = ["Driver", "Bus Conductor"];
  assert.equal(one(upd("Conductor result declared", "RESULT"), { posts, links: [L("RESULT", "Result: Drivers", `${B}/a`)] }), null);
  assert.equal(one(upd("Driver result declared", "RESULT"), { posts, links: [L("RESULT", "Result: Drivers", `${B}/a`)] }), "Check result /a");
});

test("OL12 a title naming two stages is not taken for the second one", () => {
  const u = upd("Tier-I result declared; interview from 20 April", "RESULT");
  assert.equal(one(u, { links: [L("RESULT", "Interview result", `${B}/i`), L("RESULT", "Tier-II result", `${B}/2`)] }), null);
  assert.equal(one({ ...u, event: { kind: "RESULT", stage: "Tier-I" } }, { links: [L("RESULT", "Interview result", `${B}/i`), L("RESULT", "Tier-I result", `${B}/1`)] }), "Check result /1");
  assert.equal(one(upd("CBT 6 March: admit card out", "ADMIT_CARD"), { stages: [S("CBT", 1, "2097-03-06")], links: [L("ADMIT_CARD", "Admit card", `${B}/a`)] }), "Download admit card /a", "a date is not a stage number");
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
  assert.equal(one(upd("Admit cards out", "ADMIT_CARD"), { links: [L("ADMIT_CARD", "Tier-II admit card", `${B}/a2`)] }), "Download admit card /a2");
  const period = [{ ...TIERS[0], dateDisplay: "20 Jan – 10 Mar 2097" }, TIERS[1]];
  assert.equal(one(upd("Admit cards out", "ADMIT_CARD"), { stages: period, links: [L("ADMIT_CARD", "Tier-I admit card", `${B}/a1`)] }), "Download admit card /a1", "its last day is not known");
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
  assert.equal(one(old("Result declared"), { links: [L("RESULT", "Result", `${B}/a`)] }), "Check result /a");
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
