// The light list job gives exactly the same lists as the whole job (30 Dec 2026).
//   node tests/cms/list-job.test.mjs [jobs.json]      jobs.json: the public job list, saved as JSON; else stand-ins
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
const root = fileURLToPath(new URL("../../", import.meta.url)).replace(/\\/g, "/");
const jiti = createJiti(import.meta.url, { alias: { "@": root + "src" }, fsCache: false });
const [F, L, H, P, J] = await Promise.all(["lib/filters", "lib/lifecycle", "lib/home-priorities", "lib/jobs-pages", "lib/list-job"].map((f) => jiti.import(root + "src/" + f + ".ts")));
let failed = 0; const test = (n, f) => { try { const x = f(); console.log("PASS", n, x ?? ""); } catch (e) { failed++; console.log("FAIL", n, "\n    ", String(e.message).slice(0, 500)); } };

const stand = (i, o = {}) => ({ id: "j" + i, slug: "job-" + i, type: "government", title: `Body ${i % 7} Officer ${i} Recruitment 2026`, organizationId: "o" + (i % 7), organizationName: `State Bank of Place ${i % 7}`, shortDescription: "posts for graduates", category: ["banking", "ssc", "railway"][i % 3], state: ["Bihar", "All India", "Punjab"][i % 3], qualification: "Graduate", addedAt: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}T05:00:00.000Z`, govType: "State Govt", notificationNumber: `${i}/2026`, totalVacancies: i * 10, vacanciesDisplay: `${i * 10} Posts`, application: { openDate: "2026-12-01", closeDate: `2027-01-${String(1 + (i % 28)).padStart(2, "0")}` }, examStages: [{ name: "Preliminary Examination", order: 1, status: "SCHEDULED", dateIso: "2027-03-01", certainty: "TENTATIVE", notes: "long note", noticeUrl: "https://x" }], eligibility: ["Diploma in Civil", "Diploma in Civil", "B.Ed"], links: { apply: "https://x", website: "https://x" }, vacancyBreakdown: [{ post: "A", count: 1 }], howToApply: ["step"], updates: [{ id: "u" + i, type: "EXAM_NOTICE", date: "2026-12-28", title: "Exam date out", description: "words", sourceUrl: "https://x" }], provenance: { status: "VERIFIED", pageUpdatedAt: "2026-12-29T10:00:00.000Z" }, ...o });
const full = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : Array.from({ length: 40 }, (_, i) => stand(i + 1));
const lite = J.toListJobs(full), wire = JSON.parse(JSON.stringify(lite));
const at = (d) => new Date(d + "T12:00:00+05:30"), days = ["2026-12-30", "2027-01-08", "2027-02-20"].map(at), slugs = (l) => l.map((o) => o.slug).join();
const states = [...new Set(full.map((o) => o.state))], orgs = [...new Set(full.map((o) => o.organizationName))];
const words = new Set(["bpsc", "ntcp", "police si", "admit card", "result", "b.ed", "diploma civil", "iti electrician", "10+2", "graduate bihar", "engineer punjab", "nurse", "gnm", "m.sc", "sub inspector", "stenographer gujarat", "mba", "ca", "railway apprentice", "postponed", "xyzabc", "bpsc xyzabc", "cen 07/2026", "teacher", "psychology", "llb"]);
for (const o of full) { for (const w of o.title.split(/\s+/).slice(0, 4)) words.add(w); for (const e of (o.eligibility ?? []).slice(0, 3)) for (const w of e.split(/[^A-Za-z.+]+/).filter((x) => x.length > 3).slice(0, 6)) words.add(w); }

test("LJ01 every search finds the same jobs in the same order", () => { let n = 0; for (const q of words) { for (const f of [F.findJobs, F.textSearch, F.closestMatches]) { assert.equal(slugs(f(wire, q)), slugs(f(full, q)), `${f.name}: ${q}`); n++; } assert.equal(F.searchSuggestion(wire, q), F.searchSuggestion(full, q), q); for (let i = 0; i < full.length; i += 9) assert.equal(F.searchScore(wire[i], q), F.searchScore(full[i], q), q); } return `(${words.size} searches)`; });
test("LJ02 state, sort and filter combinations are the same", () => {
  let n = 0; const none = F.getDefaultFilterState();
  const sets = [none, ...Object.keys(none).filter((k) => Array.isArray(none[k])).flatMap((k) => { const key = { categories: "category", category: "category", qualifications: "qualification", qualification: "qualification", types: "type" }[k]; return key ? [...new Set(full.map((o) => o[key]))].map((v) => ({ ...none, [k]: [v] })) : []; })];
  for (const now of days) for (const s of ["latest", "deadline", "vacancies"]) for (const place of ["", ...states]) for (const set of place ? sets.slice(0, 3) : sets) for (const q of ["", "officer"]) { assert.equal(slugs(F.searchOpportunities(wire, q, place, set, s, now)), slugs(F.searchOpportunities(full, q, place, set, s, now)), JSON.stringify([s, place, q])); n++; }
  return `(${n} combinations)`; });
test("LJ03 sidebar counts, home order and link counts are the same", () => { for (const now of days) { assert.deepEqual(F.getFilterCounts(wire, now), F.getFilterCounts(full, now)); const a = H.homeOpportunities(wire, now), b = H.homeOpportunities(full, now); for (const k of ["open", "upcoming", "closed", "featured"]) assert.equal(slugs(a[k]), slugs(b[k])); for (const h of ["/jobs?category=banking", "/jobs?qualification=iti", "/jobs?q=Police", "/jobs?scope=psu", ...orgs.slice(0, 20).map((o) => "/jobs?q=" + encodeURIComponent(o))]) assert.equal(F.jobsLinkCount(wire, h, now), F.jobsLinkCount(full, h, now), h); } });
test("LJ04 every card says the same", () => { for (const now of days) full.forEach((o, i) => { const c = (x) => [x.id, x.slug, x.title, x.organizationName, x.state, x.qualification, x.type, x.govType, L.getOpportunityCloseDate(x), L.deriveStatusBadge(x, now), L.getVacancyDisplay(x), x.type === "government" ? L.getCurrentExamSummary(x.examStages, now) : "", L.getFreshUpdate(x, now)?.title ?? null, L.pageUpdatedLabel(x), F.isNewlyAdded(x, now), L.getOpportunityApplicationStatus(x, now)]; assert.deepEqual(c(wire[i]), c(o), o.slug); }); return `(${full.length} jobs, 3 dates)`; });
test("LJ05 the numbered list pages hold the same jobs", () => assert.equal(slugs(P.defaultJobsOrder(wire)), slugs(P.defaultJobsOrder(full))));
test("LJ06 no list reads a field that is left out", () => {
  const kept = new Set(lite.filter((o) => o.type === "government").flatMap((o) => Object.keys(o))), missing = new Set(), all = new Set(full.flatMap((o) => Object.keys(o)));
  const spy = full.map((o) => new Proxy(o, { get: (t, k) => { if (typeof k === "string" && all.has(k) && !kept.has(k)) missing.add(k); return t[k]; } })), now = days[0];
  F.getFilterCounts(spy, now); F.searchOpportunities(spy, "engineer", "Bihar", F.getDefaultFilterState(), "latest", now); F.closestJobs(spy, "bpsc xyz", "", F.getDefaultFilterState(), "latest", now); H.homeOpportunities(spy, now);
  spy.forEach((x) => { L.getOpportunityCloseDate(x); L.deriveStatusBadge(x, now); L.getVacancyDisplay(x); L.getFreshUpdate(x, now); L.pageUpdatedLabel(x); }); assert.deepEqual([...missing], []); });
if (process.argv[2]) {
  const kb = (x) => Math.round(Buffer.byteLength(JSON.stringify(x)) / 1024); console.log(`\njob data: whole ${kb(full)} KB, light ${kb(lite)} KB (${(kb(full) / kb(lite)).toFixed(1)} times smaller), of which qualifications ${kb(lite.map((o) => o.eligibility))} KB`);
}
process.exit(failed ? 1 : 0);
