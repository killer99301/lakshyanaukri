// D1 matching safety fix (21 Nov 2026): a shared notice number is the same job only with the same established
// organisation. Unknown, unrecognised or name-only organisations give POSSIBLE for the owner's review, never STRONG.
// Offline, pure. Run: npx tsx --tsconfig tsconfig.json tests/cms/notice-match-safety.test.ts

import { suite, test, assert } from "../intelligence/suite";
import { matchLead, type CmsJob, type LeadForMatch } from "@/lib/cms/discovery/match";
import { recogniseOrganisation } from "@/lib/cms/importer/discover";
import { clusterDiscoveries } from "@/intelligence/multi-source/clusterer";
import { noticeKey } from "@/lib/cms/discovery/notice";
import type { RawDiscovery } from "@/intelligence/multi-source/types";

const JOBS: CmsJob[] = [
  { id: "ssc-cgl", organizationId: "ssc", organizationName: "Staff Selection Commission", title: "SSC CGL 2026 Notification", notificationNumber: "Advt No. 05/2026", year: 2026 },
  { id: "bpsc-71", organizationId: "bpsc", organizationName: "Bihar Public Service Commission", title: "BPSC 71st Combined Competitive Exam 2026", notificationNumber: "Advt No. 22/2026", year: 2026 },
  { id: "rrb-ntpc-g", organizationId: "rrb", organizationName: "Railway Recruitment Boards", title: "RRB NTPC Graduate Level Recruitment 2026 (CEN 06/2026)", notificationNumber: "CEN 06/2026", year: 2026 },
];
const lead = (o: Partial<LeadForMatch> & { title: string }): LeadForMatch => ({ organizationId: null, organizationName: null, notificationNumber: null, namedBody: null, ...o });
const notStrong = (k: string) => k !== "STRONG" && k !== "DUPLICATE";

suite("Same notice number");
test("same notice + the same verified organisation: DUPLICATE (kept)", () => {
  const m = matchLead(lead({ organizationId: "ssc", organizationName: "Staff Selection Commission", title: "SSC CGL 2026 Online Form", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.ok(m.kind === "DUPLICATE" && m.recruitmentId === "ssc-cgl", JSON.stringify(m));
});
test("same notice + unknown organisation: POSSIBLE, said why (was STRONG)", () => {
  const m = matchLead(lead({ title: "Combined Graduate Level Exam 2026 Online Form", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.ok(m.kind === "POSSIBLE" && /organisation was not recognised: confirm it is this job/.test(m.reason ?? ""), JSON.stringify(m));
  assert.ok(m.candidates.every((c) => notStrong(c.kind)));
});
test("same notice + conflicting organisations: POSSIBLE, never promoted (kept)", () => {
  const m = matchLead(lead({ organizationId: "upsssc", organizationName: "Uttar Pradesh Subordinate Services Selection Commission", title: "UPSSSC Junior Assistant 2026", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.ok(m.kind === "POSSIBLE" && /another organisation's/.test(m.reason ?? ""), JSON.stringify(m));
});
test("same notice + a name-only body that is another body: POSSIBLE, the conflict said", () => {
  const m = matchLead(lead({ organizationName: "District Health Society, Madurai", namedBody: "District Health Society, Madurai", title: "DHS Madurai Staff Nurse Recruitment 2026", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.ok(m.kind === "POSSIBLE" && /names District Health Society, Madurai \(not verified\) and this job is another organisation's/.test(m.reason ?? ""), JSON.stringify(m));
});
test("same notice + a name-only body the job's body agrees with: still POSSIBLE (a name is not a verified identity)", () => {
  const jobs: CmsJob[] = [{ id: "dvc", organizationId: "damodar-valley-corporation", organizationName: "Damodar Valley Corporation", title: "DVC Executive Trainee 2026", notificationNumber: "Advt No. 03/2026", year: 2026 }];
  const m = matchLead(lead({ organizationName: "Damodar Valley Corporation", namedBody: "Damodar Valley Corporation", title: "Damodar Valley Corporation Executive Trainee Online Form 2026", notificationNumber: "Advt No. 03/2026" }), jobs);
  assert.ok(m.kind === "POSSIBLE" && /not a verified CMS organisation: confirm it is this job/.test(m.reason ?? ""), JSON.stringify(m));
});
test("a name-only body is never given an ID by the recogniser", () => {
  const o = recogniseOrganisation("DHS Madurai Staff Nurse Recruitment 2026", JOBS.map((j) => ({ organizationId: j.organizationId, organizationName: j.organizationName })));
  assert.ok(o.organizationId === null && o.how === "STRUCTURAL", JSON.stringify(o));
});
test("same notice shared by two CMS jobs, organisation unknown: POSSIBLE, none chosen", () => {
  const jobs: CmsJob[] = [...JOBS, { id: "other-05", organizationId: "upsc", organizationName: "Union Public Service Commission", title: "UPSC Engineering Services 2026", notificationNumber: "05/2026", year: 2026 }];
  const m = matchLead(lead({ title: "Recruitment 2026 Online Form", notificationNumber: "Advt No. 05/2026" }), jobs);
  assert.ok(m.kind === "POSSIBLE" && m.recruitmentId === null && m.candidates.length === 2, JSON.stringify(m));
});

suite("Different notice numbers");
test("the same organisation's other notice: never STRONG or DUPLICATE, listed apart (kept)", () => {
  const m = matchLead(lead({ organizationId: "rrb", organizationName: "Railway Recruitment Boards", title: "RRB NTPC Graduate Level Recruitment 2026 (CEN 07/2026)", notificationNumber: "CEN 07/2026" }), JOBS);
  assert.ok(notStrong(m.kind), JSON.stringify(m));
  assert.ok(!m.candidates.some((c) => c.id === "rrb-ntpc-g") && (m.differentNotice ?? []).some((d) => d.id === "rrb-ntpc-g"), JSON.stringify(m));
});
test("STRONG still comes from the same verified organisation, year and exam, without a notice number (kept)", () => {
  const m = matchLead(lead({ organizationId: "bpsc", organizationName: "Bihar Public Service Commission", title: "BPSC 71st Combined Competitive Exam 2026 Admit Card" }), JOBS);
  assert.ok(m.kind === "STRONG" && m.recruitmentId === "bpsc-71", JSON.stringify(m));
});

suite("Across portals");
const hit = (o: Partial<RawDiscovery> & { title: string; sourceId: string; href: string }): RawDiscovery => ({
  sourceName: o.sourceId, sourceTier: 4, sourceUrl: `https://${o.sourceId}.example/`, organizationId: "", organizationName: "", notificationNumber: "",
  normalizedNotifNumber: "", titleSimilarityKey: o.title.toLowerCase(), sourceUrlFingerprint: "", discoveredAt: "2026-11-21T00:00:00.000Z", kind: "NEW", ...o,
} as RawDiscovery);
test("two portals with the same notice and recognised organisation group into one lead, matched as DUPLICATE", () => {
  const a = hit({ sourceId: "p1", href: "https://p1.example/cgl", title: "SSC CGL 2026 Online Form", organizationId: "ssc", notificationNumber: "Advt No. 05/2026", normalizedNotifNumber: noticeKey("Advt No. 05/2026") ?? "" });
  const b = hit({ sourceId: "p2", href: "https://p2.example/ssc-cgl", title: "SSC Combined Graduate Level 2026 Apply Online", organizationId: "ssc", notificationNumber: "05/2026", normalizedNotifNumber: noticeKey("05/2026") ?? "" });
  const groups = clusterDiscoveries([a, b], { strongOnly: true });
  assert.equal(groups.length, 1, JSON.stringify(groups.map((g) => g.primaryHit.title)));
  assert.equal(matchLead(lead({ organizationId: "ssc", title: a.title, notificationNumber: a.notificationNumber }), JOBS).kind, "DUPLICATE");
});
test("two portals with the same notice but no recognised organisation stay apart, each POSSIBLE", () => {
  const a = hit({ sourceId: "p1", href: "https://p1.example/x", title: "Junior Assistant Recruitment 2026", notificationNumber: "05/2026" });
  const b = hit({ sourceId: "p2", href: "https://p2.example/y", title: "Clerk Online Form 2026", notificationNumber: "05/2026" });
  assert.equal(clusterDiscoveries([a, b], { strongOnly: true }).length, 2, "a notice number groups only with a recognised organisation (unchanged)");
  for (const h of [a, b]) assert.equal(matchLead(lead({ title: h.title, notificationNumber: h.notificationNumber }), JOBS).kind, "POSSIBLE");
});
test("an update with the same notice and recognised organisation is tied to its job; an unknown-organisation update is for review", () => {
  const known = matchLead(lead({ organizationId: "ssc", title: "SSC CGL 2026 Last Date Extended (Advt No. 05/2026)", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.ok(known.kind === "DUPLICATE" && known.recruitmentId === "ssc-cgl", JSON.stringify(known));
  const unknown = matchLead(lead({ title: "Graduate Level Exam Last Date Extended (Advt No. 05/2026)", notificationNumber: "Advt No. 05/2026" }), JOBS);
  assert.equal(unknown.kind, "POSSIBLE");
});
