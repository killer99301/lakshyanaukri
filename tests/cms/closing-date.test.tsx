// The closing date and its countdown: no countdown without a readable date, and no change where there is one.
// SYNTHETIC data only.
//   npx tsx --tsconfig tsconfig.json tests/cms/closing-date.test.tsx
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import type { Opportunity } from "@/types";
import type { ProvenanceField, RecruitmentRecord } from "@/types/recruitment-record";
import { projectForPreview } from "@/lib/cms/projector";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import { JobDetailHeader } from "@/components/jobs/JobDetailHeader";
import { JobDetailSections } from "@/components/jobs/JobDetailSections";
import { JobCard } from "@/components/jobs/JobCard";
import { MarketplaceJobCard } from "@/components/jobs/MarketplaceJobCard";
import { formatDeadlineDate, getDeadlineUrgency, NO_DEADLINE_TEXT } from "@/lib/urgency";

const ADMIN = "0a0a0a0a-1111-4222-8333-444455556666";
const pf = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
const NOW = new Date("2097-06-01T06:00:00Z"); // 1 June 2097, 11:30 in India

function jobClosing(close: unknown): Opportunity {
  return snapshotToGovernmentRecruitment(projectForPreview({
    id: "rec-cd", slug: "test-closing-date-2097", draftState: "DRAFT", recordRevision: "r1",
    identity: { organizationId: "test-board", organizationName: "Test Board", recruitmentYear: 2097, title: pf("TEST Closing Date 2097") },
    dates: close === undefined ? {} : { applicationCloseDate: pf(close) },
    vacancies: {}, financial: {}, links: [], documents: [], updates: [],
    lifecycle: { status: "OPEN", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" },
    createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-01-01T00:00:00Z", createdBy: ADMIN, updatedBy: ADMIN,
  } as unknown as RecruitmentRecord)) as unknown as Opportunity;
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const views = (job: Opportunity, now = NOW) => ({
  header: text(renderToStaticMarkup(<JobDetailHeader job={job} now={now} />)),
  sections: text(renderToStaticMarkup(<JobDetailSections job={job} now={now} />)),
  card: text(renderToStaticMarkup(<JobCard job={job} now={now} />)),
  listing: text(renderToStaticMarkup(<MarketplaceJobCard job={job} now={now} />)),
});
const COUNTDOWN = /\d+ days? left|Last day today|NaN|Invalid|undefined/;

suite("Closing date and countdown");

test("CD1 no closing date: no countdown anywhere, and the reader is sent to the notice", () => {
  for (const v of [undefined, null, "", "  "]) {
    for (const [where, t] of Object.entries(views(jobClosing(v)))) {
      assert.ok(!COUNTDOWN.test(t), `${where} ${String(v)}`);
      assert.ok(t.includes(NO_DEADLINE_TEXT), `${where} ${String(v)}`);
    }
  }
  assert.match(views(jobClosing(null)).header, /Apply Deadline Check official notice/);
  assert.match(views(jobClosing(null)).sections, /Application Closing Date Check official notice/);
});

test("CD2 an unreadable closing date is neither counted nor printed as if it were a date", () => {
  for (const v of ["2097-02-31", "2097-13-45", "31/12/2097", "Invalid Date", "undefined"]) {
    const all = views(jobClosing(v));
    for (const [where, t] of Object.entries(all)) assert.ok(!COUNTDOWN.test(t), `${where} ${v}`);
    for (const t of [all.header, all.card, all.listing]) assert.ok(!t.includes("31 Feb") && !t.includes(v), v);
    assert.match(all.sections, /Application Closing Date Check official notice/, v);
  }
});

test("CD3 a date given only in words is shown as written, with no countdown", () => {
  const t = views(jobClosing("December 2097"));
  assert.match(t.header, /Apply Deadline December 2097/);
  for (const [where, x] of Object.entries(t)) assert.ok(!COUNTDOWN.test(x), where);
});

test("CD4 a real closing date counts down as before: future, tomorrow, today, past", () => {
  for (const [v, label, shown] of [
    ["2097-07-31", "60 days left", "31 Jul 2097"], ["2097-06-21", "20 days left", "21 Jun 2097"], ["2097-06-11", "10 days left", "11 Jun 2097"],
    ["2097-06-02", "1 day left", "2 Jun 2097"], ["2097-06-01", "Last day today", "1 Jun 2097"], ["2097-05-31", "Applications Closed", "31 May 2097"],
  ]) {
    const t = views(jobClosing(v));
    assert.ok(t.header.includes(`Apply Deadline ${shown} ${label}`), `${v}: ${t.header}`);
    assert.ok(t.card.includes(label) && t.listing.includes(label), v);
    assert.ok(t.sections.includes(`Application Closing Date ${shown}`), v);
    for (const x of Object.values(t)) assert.ok(!x.includes(NO_DEADLINE_TEXT), v);
  }
});

test("CD5 the last day ends at midnight in India, not at midnight UTC", () => {
  const job = jobClosing("2097-06-01");
  assert.match(views(job, new Date("2097-06-01T18:29:00Z")).header, /Last day today/); // 23:59 IST
  assert.match(views(job, new Date("2097-06-01T18:31:00Z")).header, /Applications Closed/); // 00:01 IST, 2 June
});

test("CD6 the shared helpers never let a non-number through", () => {
  for (const n of [NaN, Infinity]) assert.deepEqual([getDeadlineUrgency(n).tier, getDeadlineUrgency(n).label, getDeadlineUrgency(n).isClosed], ["unknown", NO_DEADLINE_TEXT, false]);
  assert.equal(formatDeadlineDate("2097-06-01T18:00:00+05:30"), "1 Jun 2097");
  assert.equal(formatDeadlineDate("2097-02-29"), "");
});
