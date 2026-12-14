// The "Application Open Date" row: absent when the notice gives no date, shown when it does, flagged when a saved
// date cannot be read. SYNTHETIC data only.
//   npx tsx --tsconfig tsconfig.json tests/cms/opening-date.test.tsx
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import type { Opportunity } from "@/types";
import type { ProvenanceField, RecruitmentRecord } from "@/types/recruitment-record";
import { projectForPreview } from "@/lib/cms/projector";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import { JobDetailSections } from "@/components/jobs/JobDetailSections";
import { readOpeningDate } from "@/lib/opening-date";

const ADMIN = "0a0a0a0a-1111-4222-8333-444455556666";
const pf = <T,>(value: T): ProvenanceField<T> => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
const NONE = Symbol("field not on the record");

/** The real path to the page: record, public snapshot, page data, page. Returns the page and what was logged as an error. */
function page(open: unknown): { html: string; errors: string[] } {
  const record = {
    id: "rec-od", slug: "test-opening-date-2097", draftState: "DRAFT", recordRevision: "r1",
    identity: { organizationId: "test-board", organizationName: "Test Board", recruitmentYear: 2097, title: pf("TEST Opening Date 2097") },
    dates: { ...(open === NONE ? {} : { applicationOpenDate: pf(open) }), applicationCloseDate: pf("2097-12-31") },
    vacancies: {}, financial: {}, links: [], documents: [], updates: [],
    lifecycle: { status: "UPCOMING", conflicts: [], events: [] }, provenance: { status: "NOT_VERIFIED", lastVerifiedAt: "2097-01-01", primarySourceType: "NOT_VERIFIED" },
    createdAt: "2097-01-01T00:00:00Z", updatedAt: "2097-01-01T00:00:00Z", createdBy: ADMIN, updatedBy: ADMIN,
  } as unknown as RecruitmentRecord;
  const errors: string[] = [], real = console.error;
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(" ")); };
  try {
    const job = snapshotToGovernmentRecruitment(projectForPreview(record)) as unknown as Opportunity;
    return { html: renderToStaticMarkup(<JobDetailSections job={job} now={new Date("2097-06-01T06:00:00Z")} />), errors };
  } finally { console.error = real; }
}
const ROW = "Application Open Date";
const ours = (errors: string[]) => errors.filter((e) => e.includes("opening date cannot be read"));

suite("Application Open Date row");

test("OD1 a notice with no opening date gets no row, and nothing is reported as an error", () => {
  for (const v of [NONE, null, undefined, "", "  "]) {
    const p = page(v);
    assert.ok(!p.html.includes(ROW), String(v));
    assert.equal(ours(p.errors).length, 0);
    assert.ok(p.html.includes("Application Closing Date") && p.html.includes("31 Dec 2097"), "the closing date stays");
  }
});

test("OD2 an opening date is shown exactly as before", () => {
  const p = page("2097-01-04");
  assert.match(p.html, /data-opening-date="shown"[^>]*><td[^>]*>Application Open Date<\/td><td[^>]*>4 Jan 2097<\/td>/);
  assert.equal(ours(p.errors).length, 0);
  assert.ok(page("December 2097").html.includes("December 2097"), "a month in words is left as the notice wrote it");
});

test("OD3 a saved date that cannot be read keeps its row, says so, and is logged with the job's address", () => {
  for (const v of ["2097-02-31", "2097-13-01", "04/01/2097", "Invalid Date", "undefined", 20970104, {}]) {
    const p = page(v);
    assert.match(p.html, /data-opening-date="unreadable"/, String(v));
    assert.ok(p.html.includes("Could not be shown. Please check the official notice."), String(v));
    assert.equal(ours(p.errors).length, 1, String(v));
    assert.ok(ours(p.errors)[0].includes("test-opening-date-2097"));
  }
});

test("OD4 the reader itself: date-times keep their day, leap days are checked", () => {
  assert.deepEqual(readOpeningDate("2097-01-04T00:00:00Z"), { state: "shown", text: "4 Jan 2097" });
  assert.deepEqual(readOpeningDate("2096-02-29"), { state: "shown", text: "29 Feb 2096" });
  assert.deepEqual(readOpeningDate("2097-02-29"), { state: "unreadable" });
});
