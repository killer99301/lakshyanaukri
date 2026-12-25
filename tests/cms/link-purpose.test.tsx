// A public job link is named by its purpose (owner, 25 Dec 2026): one shared function for the update history, the
// Important update block, the Latest updates archive, the downloads box and the admit card, result and answer key
// pages. SYNTHETIC data only (the repository is public): invented boards, titles and addresses. Jobs are built the way
// public pages get them: record → published snapshot → page data (the adapter).
//   npx tsx --tsconfig tsconfig.json tests/cms/link-purpose.test.tsx
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import type { ExamStage, Opportunity, UpdateRecord } from "@/types";
import type { CmsRecruitmentLink, ProvenanceField, RecruitmentRecord } from "@/types/recruitment-record";
import { projectForPreview } from "@/lib/cms/projector";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import { lifecycleLinksFrom } from "@/lib/cms/lifecycle-links";
import { announcementLink, linkLabel, purposeOfLink, stageNoticeLabel } from "@/lib/link-purpose";
import { isPdfAddress } from "@/lib/pdf-address";
import { pickImportantUpdate } from "@/lib/important-update";
import { buildFeed } from "@/lib/updates-feed";
import { JobDetailHeader } from "@/components/jobs/JobDetailHeader";
import { JobDetailSections } from "@/components/jobs/JobDetailSections";
import { OfficialNotificationCard } from "@/components/jobs/OfficialNotificationCard";
import { JobDownloads, LifecycleLinkGrid } from "@/components/lifecycle/LifecycleLinkList";
import { UpdateList } from "@/components/updates/UpdateRow";

const NOW = new Date("2097-03-03T06:00:00Z"); // 3 Mar 2097, India
const B = "https://lpb.example.gov.in";
const LOGIN = "https://exam-agency.example.com/forms/88/login.html"; // says nothing about its purpose
const pf = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
const L = (type: string, label: string, url: string, official = true): CmsRecruitmentLink => ({ type, label, url, official }) as CmsRecruitmentLink;
let n = 0;
const upd = (title: string, over: Partial<UpdateRecord> = {}): UpdateRecord =>
  ({ id: `u-${++n}`, date: "2097-02-20", type: "GENERAL_NOTICE", title, description: "Details.", ...over });
const STAGE: ExamStage = { name: "Computer Based Test", order: 1, status: "SCHEDULED", kind: "SELECTION", dateIso: "2097-03-06", certainty: "CONFIRMED" };

const record = (over: { links?: CmsRecruitmentLink[]; updates?: UpdateRecord[]; stages?: ExamStage[]; close?: string } = {}): RecruitmentRecord => ({
  id: "rec-lp", slug: "test-lp-exam-2097", draftState: "DRAFT", recordRevision: "r1",
  identity: { organizationId: "test-lp-board", organizationName: "Test LP Board", recruitmentYear: 2097, title: pf("TEST LP Exam 2097") },
  dates: { applicationOpenDate: pf("2097-01-01"), applicationCloseDate: pf(over.close ?? "2097-03-31") }, vacancies: {}, financial: {},
  links: over.links ?? [], documents: [], updates: over.updates ?? [], examStages: over.stages ?? [STAGE],
  lifecycle: { status: "UPCOMING", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" },
  createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-03-01T00:00:00Z",
} as unknown as RecruitmentRecord);
const page = (over?: Parameters<typeof record>[0]) => snapshotToGovernmentRecruitment(projectForPreview(record(over))) as unknown as Opportunity;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** The words on the update's own link, as the history shows them. */
const historyLabel = (u: UpdateRecord, links: CmsRecruitmentLink[] = [], close?: string): string | undefined => {
  const html = renderToStaticMarkup(<JobDetailSections job={page({ links, updates: [u], close })} now={NOW} />);
  return /data-link-purpose="[^"]*"[^>]*><span>([^<]*)<\/span>/.exec(html)?.[1]?.replace(/&amp;/g, "&");
};
const buttons = (links: CmsRecruitmentLink[]) =>
  [...renderToStaticMarkup(<JobDownloads items={page({ links }).downloads} />).matchAll(/shrink-0"><span>([^<]*)<\/span>/g)].map((m) => m[1]);

suite("The owner's eight labels, from the stored purpose, at an address that says nothing");

test("LP01 every link type of the table, in the update history", () => {
  const cases: Array<[string, string, string, string]> = [
    ["OFFICIAL_NOTIFICATION", "Official Notification", `${B}/files/1.pdf`, "Notification PDF"],
    ["CORRIGENDUM", "Change in posts", `${B}/files/2.pdf`, "Official corrigendum"],
    ["OTHER", "Check your exam city (login)", LOGIN, "Check exam city"],
    ["ADMIT_CARD", "CBT e-call letter", LOGIN, "Download admit card"],
    ["ANSWER_KEY", "Provisional answer key", LOGIN, "Check answer key"],
    ["RESULT", "Phase 1 merit list: Trade apprentices", `${B}/files/3.pdf`, "View merit list"],
    ["APPLY_ONLINE", "Apply Online", LOGIN, "Apply online"],
    ["RESULT", "Tier-I result", LOGIN, "Check result"],
  ];
  for (const [type, label, url, want] of cases) assert.equal(historyLabel(upd("News of the day", { sourceUrl: url }), [L(type, label, url)]), want, `${type}: ${label}`);
});

test("LP02 the same purposes from the announcement alone (its kind, then its title), when the address is not a stored link", () => {
  const cases: Array<[Partial<UpdateRecord> & { title: string }, string]> = [
    [{ title: "New recruitment", event: { kind: "NEW_RECRUITMENT" }, sourceUrl: `${B}/a.pdf` }, "Notification PDF"],
    [{ title: "Posts revised", event: { kind: "CORRIGENDUM" }, sourceUrl: `${B}/b.pdf` }, "Official corrigendum"],
    [{ title: "Exam city for the test: log in to check", event: { kind: "OTHER" }, sourceUrl: LOGIN }, "Check exam city"],
    [{ title: "Out now", event: { kind: "ADMIT_CARD" }, sourceUrl: LOGIN }, "Download admit card"],
    [{ title: "Out now", event: { kind: "ANSWER_KEY" }, sourceUrl: LOGIN }, "Check answer key"],
    [{ title: "Phase 1 merit lists out", event: { kind: "RESULT" }, sourceUrl: LOGIN }, "View merit list"],
    [{ title: "Out now", event: { kind: "RESULT" }, sourceUrl: LOGIN }, "Check result"],
  ];
  for (const [over, want] of cases) assert.equal(historyLabel(upd(over.title, over)), want, `${over.title} (${over.event?.kind})`);
});

test("LP03 the address never decides against what is stored: an admit card served as a PDF, a result at a 'notice' address", () => {
  assert.equal(purposeOfLink(L("ADMIT_CARD", "Admit cards, all centres", `${B}/x.pdf`)), "ADMIT_CARD");
  assert.equal(purposeOfLink(L("RESULT", "Final result", `${B}/notices/7.pdf`)), "RESULT");
  assert.equal(purposeOfLink(L("CORRIGENDUM", "Admit card dates changed", `${B}/x.pdf`)), "CORRIGENDUM");
});

suite("An exam city slip is never an admit card");

test("LP04 title and label saying 'not the admit card', a slip saved as an admit card, and one page serving both", () => {
  const railway = upd("Exam city for CBT-1: log in to check (this is not the admit card)", { type: "EXAM_NOTICE", event: { kind: "OTHER", stage: STAGE.name }, sourceUrl: LOGIN });
  assert.equal(historyLabel(railway, [L("OTHER", "Check your CBT-1 exam city (login)", LOGIN)]), "Check exam city");
  assert.equal(historyLabel(railway), "Check exam city", "from the title alone");
  for (const type of ["OTHER", "EXAM_NOTICE", "ADMIT_CARD"]) {
    assert.equal(purposeOfLink(L(type, "City intimation slip (login)", LOGIN)), "EXAM_CITY", type);
    assert.equal(purposeOfLink(L(type, "Exam city, not the admit card", LOGIN)), "EXAM_CITY", type);
  }
  // One login page for both, stored as the admit card: each announcement is named by its own news.
  const both = L("ADMIT_CARD", "Download admit card and check exam city (login)", LOGIN);
  assert.equal(purposeOfLink(both), "ADMIT_CARD");
  assert.equal(historyLabel(upd("Exam city for the 6 March test: log in to check", { event: { kind: "OTHER" }, sourceUrl: LOGIN }), [both]), "Check exam city");
  assert.equal(historyLabel(upd("Admit cards out", { event: { kind: "ADMIT_CARD" }, sourceUrl: LOGIN }), [both]), "Download admit card");
});

test("LP05 an admit card announcement at an address stored as the exam city gets the neutral label, not a guess", () => {
  assert.equal(historyLabel(upd("Admit cards out", { event: { kind: "ADMIT_CARD" }, sourceUrl: LOGIN }), [L("OTHER", "Check exam city", LOGIN)]), "Open official link");
  const cityAddress = `${B}/ExamCityIntimation/login`;
  assert.equal(historyLabel(upd("Admit cards out", { event: { kind: "ADMIT_CARD" }, sourceUrl: cityAddress })), "Open official link");
  assert.equal(purposeOfLink(L("ADMIT_CARD", "Admit card", cityAddress)), "UNCLEAR", "label and address disagree");
});

test("LP06 a slip saved as an admit card is not the admit card button, nor on the admit card lists; it is on its own job's page", () => {
  const slip = L("ADMIT_CARD", "Exam city intimation (login)", LOGIN);
  const admit = upd("Exam city out", { event: { kind: "ADMIT_CARD", stage: STAGE.name } });
  const job = page({ links: [slip], updates: [admit] });
  assert.equal(job.type === "government" && job.links.admitCard, undefined);
  // News of the slip opens the slip, by its own name; news of the admit card never does (update-links.ts).
  assert.deepEqual(pickImportantUpdate(job, NOW)!.action?.label, "Check exam city");
  const imp = pickImportantUpdate(page({ links: [slip], updates: [{ ...admit, title: "Admit cards out" }] }), NOW)!;
  assert.equal(imp.action, undefined);
  assert.match(imp.noAction ?? "", /^Admit card link not on this page yet/);
  assert.equal(lifecycleLinksFrom([projectForPreview(record({ links: [slip] }))]).admitCards.length, 0);
  assert.deepEqual(buttons([slip]), ["Check exam city"]);
  const card = L("ADMIT_CARD", "Admit card", `${B}/card`);
  const withCard = page({ links: [slip, card] });
  assert.equal(withCard.type === "government" && withCard.links.admitCard, card.url, "the real one is used, wherever it is in the list");
});

suite("Documents to read and actions for the candidate");

test("LP07 a notice about an admit card, an answer key or a result is a notice", () => {
  assert.equal(historyLabel(upd("Admit card details", { event: { kind: "ADMIT_CARD" }, sourceUrl: `${B}/files/9.pdf` })), "Official notice", "a file is not the login page");
  assert.equal(purposeOfLink(L("ANSWER_KEY", "LPB notice: tentative answer keys and response sheets", `${B}/9.pdf`)), "NOTICE");
  assert.equal(purposeOfLink(L("ANSWER_KEY", "Answer key and objections notice", `${B}/9.pdf`)), "NOTICE");
  assert.equal(purposeOfLink(L("ADMIT_CARD", "Notice about the admit card", `${B}/9.pdf`)), "NOTICE");
  assert.equal(purposeOfLink(L("RESULT", "Notice: result on 5 March", `${B}/9.pdf`)), "NOTICE");
  assert.equal(purposeOfLink(L("RESULT", "Result notice (Phase 1)", `${B}/9.pdf`)), "RESULT", "a result is often published as a notice");
  assert.equal(historyLabel(upd("CBT on 6 March", { type: "EXAM_NOTICE", event: { kind: "EXAM_DATE" }, sourceUrl: `${B}/files/10.pdf` })), "Official notice");
});

test("LP08 a notification that is a web page is never called a PDF; a PDF is recognised with more after its name", () => {
  assert.equal(linkLabel("NOTIFICATION", { url: `${B}/registration-process`, official: true }), "Official notification");
  assert.equal(linkLabel("NOTIFICATION", { url: `${B}/registration-process`, official: false }), "Notification link");
  for (const u of [`${B}/a.pdf`, `${B}/a.PDF?t=17`, `${B}/a_(1).pdf/examsDocuments`, `${B}/get?file=a.pdf`, `${B}/a%2Epdf`]) assert.ok(isPdfAddress(u), u);
  for (const u of [`${B}/pdf-list`, `${B}/a.pdfx`, "", undefined]) assert.ok(!isPdfAddress(u), String(u));
  const card = (url: string) => text(renderToStaticMarkup(<OfficialNotificationCard notificationPdfUrl={url} organizationId="test-lp-board" />));
  assert.ok(card(`${B}/a.pdf`).includes("Notification PDF") && !card(`${B}/page`).includes("Notification PDF"));
  const head = (url: string) => text(renderToStaticMarkup(<JobDetailHeader job={page({ links: [L("OFFICIAL_NOTIFICATION", "N", url)] })} now={NOW} />));
  assert.ok(head(`${B}/a.pdf`).includes("Notification PDF") && !/\bPDF\b/.test(head(`${B}/page`)));
});

suite("Unclear purpose: neutral, never guessed");

test("LP09 nothing says what it is, or two things are named", () => {
  assert.equal(historyLabel(upd("Important information for candidates", { sourceUrl: `${B}/item/42` })), "Open official link");
  assert.equal(historyLabel(upd("Important information", { sourceUrl: LOGIN })), "Open link", "not known to be official either");
  assert.equal(historyLabel(upd("Exam city and admit card: log in", { event: { kind: "OTHER" }, sourceUrl: LOGIN })), "Open link");
  assert.equal(historyLabel(upd("Important information", { sourceUrl: `${B}/admit-card/login` })), "Open official link", "an address alone never makes an admit card");
  assert.equal(historyLabel(upd("Admit card to be released on 5 March", { sourceUrl: `${B}/news/5` })), "Open official link", "not out yet");
  assert.equal(historyLabel(upd("Result awaited", { sourceUrl: `${B}/news/6` })), "Open official link");
  assert.equal(purposeOfLink(L("OTHER", "Useful page", LOGIN)), "UNCLEAR");
});

test("LP10 stored for one step, announced as another: neutral. The body's website stays the website", () => {
  assert.equal(historyLabel(upd("Result declared", { event: { kind: "RESULT" }, sourceUrl: LOGIN }), [L("ADMIT_CARD", "Admit card", LOGIN)]), "Open official link");
  assert.equal(historyLabel(upd("Admit cards out", { event: { kind: "ADMIT_CARD" }, sourceUrl: `${B}/careers` }), [L("OFFICIAL_WEBSITE", "Official Website", `${B}/careers`)]), "Official website");
  assert.equal(historyLabel(upd("Admit cards out", { event: { kind: "ADMIT_CARD" }, sourceUrl: `${B}/` })), "Official website");
});

test("LP11 'official' is never said of an address nobody marked official, nor of a job-news site; a closed application is not 'Apply online'", () => {
  assert.equal(historyLabel(upd("Posts revised", { type: "CORRIGENDUM", sourceUrl: "https://files.example.com/c.pdf" })), "Corrigendum");
  assert.equal(historyLabel(upd("Result declared", { event: { kind: "RESULT" }, sourceUrl: "https://www.sarkariresult.com/x" })), "Open link");
  const apply = L("APPLY_ONLINE", "Apply Online", LOGIN);
  const ext = upd("Last date extended", { type: "DEADLINE_EXTENSION", event: { kind: "EXTENSION" }, sourceUrl: LOGIN });
  assert.equal(historyLabel(ext, [apply]), "Apply online");
  assert.equal(historyLabel(ext, [apply], "2097-02-28"), "Open official link");
});

suite("Every place uses the same words");

const LINKS = [
  L("RESULT", "Phase 1 merit list", `${B}/m`), L("ADMIT_CARD", "Admit card", `${B}/card`), L("OTHER", "Exam city (login)", LOGIN),
  L("ANSWER_KEY", "Answer key", `${B}/key`), L("CORRIGENDUM", "Corrigendum 1", `${B}/c.pdf`),
];
const CASES: Array<[UpdateRecord, string]> = [
  [upd("Phase 1 lists out", { event: { kind: "RESULT" } }), "View merit list"],
  [upd("Admit cards out", { event: { kind: "ADMIT_CARD" } }), "Download admit card"],
  [upd("Answer key out", { event: { kind: "ANSWER_KEY" } }), "Check answer key"],
  [upd("Posts revised", { event: { kind: "CORRIGENDUM" } }), "Official corrigendum"],
];

test("LP12 the Important update button and the archive's button say the same as the downloads box", () => {
  for (const [u, want] of CASES) {
    const job = page({ links: LINKS, updates: [u] });
    assert.equal(pickImportantUpdate(job, NOW)?.action?.label, want);
    const feed = buildFeed([job], NOW);
    assert.equal(feed[0].action?.label, want);
    assert.ok(renderToStaticMarkup(<UpdateList entries={feed} />).includes(want));
  }
  assert.deepEqual(buttons(LINKS), ["View merit list", "Download admit card", "Check exam city", "Check answer key"]);
});

test("LP13 the admit card, result and answer key pages", () => {
  const all = lifecycleLinksFrom([projectForPreview(record({ links: LINKS }))]);
  const grid = (kind: "result" | "admitCard" | "answerKey", items: typeof all.results) => text(renderToStaticMarkup(<LifecycleLinkGrid kind={kind} items={items} />));
  assert.ok(grid("result", all.results).includes("View merit list"));
  assert.ok(grid("admitCard", all.admitCards).includes("Download admit card") && !grid("admitCard", all.admitCards).includes("exam city"));
  assert.ok(grid("answerKey", all.answerKeys).includes("Check answer key"));
});

test("LP14 the Important update block names its own source link by purpose when it is marked official, else by its host", () => {
  const city = upd("Exam city: log in to check", { event: { kind: "OTHER" }, sourceUrl: LOGIN });
  const html = (links: CmsRecruitmentLink[]) => text(renderToStaticMarkup(<JobDetailHeader job={page({ links, updates: [city] })} now={NOW} />));
  assert.ok(html([L("OTHER", "Exam city (login)", LOGIN)]).includes("Check exam city"));
  assert.ok(html([]).includes("Source: exam-agency.example.com"));
});

test("LP15 an exam stage's link stays 'Stage notice' unless the job's links show a step for the candidate", () => {
  const job = page({ links: [L("OTHER", "Exam city (login)", LOGIN)], stages: [{ ...STAGE, noticeUrl: LOGIN }] });
  assert.equal(stageNoticeLabel(job, LOGIN), "Check exam city");
  assert.equal(stageNoticeLabel(job, `${B}/answer-key.pdf`), "Stage notice");
});

suite("The exam city as its own item, and pages that have none of this");

test("LP16 an exam city link has its own row: marked official only, never under a heading that promises an admit card", () => {
  const box = (links: CmsRecruitmentLink[]) => text(renderToStaticMarkup(<JobDownloads items={page({ links }).downloads} />));
  const city = L("OTHER", "Check your exam city (login)", LOGIN);
  assert.match(box([city]), /^ Exam City Exam City Check your exam city \(login\) Check exam city $/);
  assert.ok(!/admit/i.test(box([city])));
  assert.match(box([city, LINKS[1]]), /^ Exam City, Results, Admit Cards & Answer Keys /);
  assert.equal(box([{ ...city, official: false }]).trim(), "");
  assert.equal(box([L("OTHER", "Useful page", LOGIN), L("EXAM_NOTICE", "Exam schedule", `${B}/s.pdf`)]).trim(), "", "other links stay off the page");
});

test("LP17 a page without such links is as before, and nothing off the page becomes public", () => {
  const bare = page({ links: [L("OTHER", "Internal pointer", "https://hidden.example.com/z")] });
  assert.ok(!JSON.stringify(bare).includes("hidden.example.com"));
  assert.equal("linkPurposes" in bare, false);
  assert.equal(renderToStaticMarkup(<JobDownloads items={bare.downloads} />), "");
  assert.ok(!renderToStaticMarkup(<JobDetailSections job={bare} now={NOW} />).includes("data-link-purpose"));
  assert.match(renderToStaticMarkup(<JobDownloads items={page({ links: [LINKS[1]] }).downloads} />), /<h2[^>]*>Results, Admit Cards &amp; Answer Keys<\/h2>/);
});

test("LP18 old records: no kind, no stored purpose on the page data, no link", () => {
  assert.equal(historyLabel(upd("Preliminary Examination: admit card released", { type: "EXAM_NOTICE", sourceUrl: LOGIN })), "Download admit card");
  assert.equal(historyLabel(upd("Preliminary Examination: result declared", { type: "EXAM_NOTICE", sourceUrl: LOGIN })), "Check result");
  assert.equal(historyLabel(upd("Interview postponed", { type: "POSTPONEMENT", sourceUrl: `${B}/p.pdf` })), "Official notice");
  assert.equal(historyLabel(upd("44 posts deleted", { type: "CORRIGENDUM", sourceUrl: `${B}/c.pdf` })), "Official corrigendum");
  assert.equal(historyLabel(upd("No link at all")), undefined);
  assert.equal(announcementLink({ organizationId: "x" }, upd("Result declared", { event: { kind: "RESULT" }, sourceUrl: `${B}/r` }))?.label, "Check result", "a job without linkPurposes");
});
