// ═══════════════════════════════════════════════════════════
// SEO-1 end to end: a built app (next build + next start) on the LOCAL test database, read over HTTP the way a
// search engine does: start at /jobs and follow only <a href> links. SYNTHETIC data only. Never touches production.
//
//   1. npm run test:stack:db                                   (background; the local test database)
//   2. tsx tests/local-stack/seo1-crawl.ts seed                 (with the local database's environment, below)
//   3. node tests/local-stack/run-next.mjs build --no-gemini, then … start --no-gemini (background)
//   4. tsx tests/local-stack/seo1-crawl.ts crawl
// Steps 2 and 4 need DATABASE_URL=postgresql://test:test@localhost/test and
// NODE_EXTRA_CA_CERTS=tests/local-stack/.tmp/cert.pem (the local test database only; refused otherwise).
// ═══════════════════════════════════════════════════════════

import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.TEST_STACK_BASE ?? "http://localhost:3000";
const ORIGIN = "http://localhost:3000";
if (process.env.DATABASE_URL !== "postgresql://test:test@localhost/test") {
  console.error("Refused: DATABASE_URL must be the local test database (postgresql://test:test@localhost/test).");
  process.exit(1);
}
const creds = JSON.parse(readFileSync(join(process.cwd(), "tests", "local-stack", ".tmp", "creds.json"), "utf8")) as { adminId: string };

let failed = 0, passed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++; else failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const quiet = <T,>(f: () => Promise<T>) => { const e = console.error, w = console.warn; console.error = () => {}; console.warn = () => {}; return f().finally(() => { console.error = e; console.warn = w; }); };

async function session(): Promise<string> {
  const { createSession } = await import("@/lib/auth/session");
  return createSession(creds.adminId, "127.0.0.1", "seo1-crawl");
}

// One job through the CMS routes, called in this process (seed) against the local test database.
async function seed() {
  const token = await session();
  const records = await import("@/app/api/admin/cms/records/route");
  const fields = await import("@/app/api/admin/cms/records/[id]/fields/route");
  const approve = await import("@/app/api/admin/cms/records/[id]/approve/route");
  const publish = await import("@/app/api/admin/cms/records/[id]/publish/route");
  const { approved } = await import("./owner-approval");
  const req = (path: string, method: string, body?: unknown) => new NextRequest(`${ORIGIN}${path}`, {
    method, headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const manual = (value: unknown) => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
  const jobs: Array<[string, string, string, boolean]> = [
    ["test-ntpc", "TEST NTPC Limited", "TEST NTPC Recruitment 2097 – Experienced Professionals in Finance (Advt. No. 18/97)", true],
    ["test-ntpc", "TEST NTPC Limited", "TEST NTPC Recruitment 2097 – Assistant Officer (Safety)", true],
    ["test-sbi", "TEST State Bank of India", "TEST SBI Specialist Cadre Officer Recruitment 2097 – Manager (Security)", true],
    ["test-sbi", "TEST State Bank of India", "TEST SBI Specialist Cadre Officer Recruitment 2097 – Data Scientist", true],
    ["test-upsc", "TEST Union Public Service Commission", "TEST UPSC Recruitment 2097 (Advt. No. 13/2097) – Dental Surgeon", true],
    ["test-upsc", "TEST Union Public Service Commission", "TEST UPSC Recruitment 2097 (Advt. No. 14/2097) – Specialist Grade-III", true],
    ...Array.from({ length: 16 }, (_, i): [string, string, string, boolean] => [`test-board-${i % 5}`, `TEST Recruitment Board ${i % 5}`, `TEST Board ${i % 5} Clerk Recruitment 2097 No ${i + 1}`, true]),
    ["test-sbi", "TEST State Bank of India", "TEST SBI PRIVATE DRAFT never published", false],
  ];
  let n = 0;
  for (const [orgId, orgName, title, pub] of jobs) {
    n++;
    const r = await records.POST(req("/api/admin/cms/records", "POST", { organizationId: orgId, organizationName: orgName, govType: "Central Govt", title: `${process.env.SEED_TAG ?? ""}${title}`, recruitmentYear: 2097, forceCreate: true }));
    const rec = (await r.json()).record as { id: string; slug: string; recordRevision: string };
    let rev = rec.recordRevision;
    for (const [fieldPath, value] of [
      ["dates.applicationCloseDate", `2097-${String(1 + (n % 12)).padStart(2, "0")}-20`],
      ["vacancies.total", 10 + n],
      ["links", [{ type: "OFFICIAL_NOTIFICATION", label: "Notice", url: `https://${orgId}.example.gov.in/n${n}.pdf`, official: true }]],
    ] as Array<[string, unknown]>) {
      const j = await (await fields.PATCH(req(`/api/admin/cms/records/${rec.id}/fields`, "PATCH", { fieldPath, field: manual(value), clientRevision: rev, reason: "seo1 crawl" }), ctx(rec.id))).json();
      if (!j.record) throw new Error(`seed: ${fieldPath} → ${JSON.stringify(j).slice(0, 200)}`);
      rev = j.record.recordRevision;
    }
    if (!pub) { console.log(`  draft  ${rec.slug}`); continue; }
    await approve.POST(req(`/api/admin/cms/records/${rec.id}/approve`, "POST"), ctx(rec.id));
    const res = await quiet(async () => publish.POST(req(`/api/admin/cms/records/${rec.id}/publish`, "POST", await approved(rec.id)), ctx(rec.id)));
    if (res.status !== 200) throw new Error(`seed: publish ${title} → ${res.status}`);
  }
  console.log(`Seeded ${jobs.length - 1} published jobs and 1 draft.`);
}

const hrefs = (h: string) => [...h.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const canonicalOf = (h: string) => h.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? "";

async function crawl() {
  const token = await session();
  const { approved } = await import("./owner-approval");
  const { getAllPublishedSnapshots } = await import("@/lib/cms/public-repository");

  // A job published now, through the running app (its publish refreshes the built pages; no new build).
  const http = async (path: string, method: string, body?: unknown) => {
    const res = await fetch(`${BASE}${path}`, { method, redirect: "manual",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie: `__Secure-admin_sid=${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => ({})) as Record<string, unknown> };
  };
  const created = await http("/api/admin/cms/records", "POST", { organizationId: "test-sbi", organizationName: "TEST State Bank of India", govType: "Central Govt",
    title: `TEST SBI Clerk Recruitment 2097 published after the build${process.env.SEED_TAG ?? ""}`, recruitmentYear: 2097, forceCreate: true });
  const rec = created.json.record as { id: string; slug: string; recordRevision: string } | undefined;
  if (!rec) throw new Error(`crawl: create over HTTP → ${created.status} ${JSON.stringify(created.json).slice(0, 200)}`);
  let rev = rec.recordRevision;
  for (const [fieldPath, value] of [["dates.applicationCloseDate", "2097-12-20"], ["vacancies.total", 99],
    ["links", [{ type: "OFFICIAL_NOTIFICATION", label: "Notice", url: "https://test-sbi.example.gov.in/late.pdf", official: true }]]] as Array<[string, unknown]>) {
    const r = await http(`/api/admin/cms/records/${rec.id}/fields`, "PATCH", { fieldPath, field: { value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true }, clientRevision: rev, reason: "seo1 crawl" });
    rev = (r.json.record as { recordRevision: string }).recordRevision;
  }
  await http(`/api/admin/cms/records/${rec.id}/approve`, "POST");
  const pub = await http(`/api/admin/cms/records/${rec.id}/publish`, "POST", await approved(rec.id));
  console.log(`  published over HTTP: ${rec.slug} → ${pub.status}`);

  const published = (await getAllPublishedSnapshots()).map((s) => (s as { slug: string }).slug);
  const get = async (path: string) => { const r = await fetch(`${BASE}${path}`, { redirect: "manual" }); return { status: r.status, location: r.headers.get("location"), text: r.status === 200 ? await r.text() : "" }; };

  // Crawl: from /jobs, follow only the list's own links (/jobs, /jobs/page/n); collect the job pages they link.
  const seenList = new Set<string>(), jobsFound = new Set<string>(), queue = ["/jobs"], statuses: Record<string, number> = {};
  while (queue.length) {
    const path = queue.shift()!;
    if (seenList.has(path)) continue;
    seenList.add(path);
    const r = await get(path);
    statuses[path] = r.status;
    for (const h of hrefs(r.text)) {
      const job = h.match(/^\/jobs\/(?!page\/)([^/?#]+)$/);
      if (job) jobsFound.add(job[1]);
      else if (/^\/jobs(\/page\/\d+)?$/.test(h) && !seenList.has(h)) queue.push(h);
    }
  }
  const draftSlug = "test-sbi-private-draft-never-published";
  console.log(`  list pages crawled: ${[...seenList].join(", ")}`);
  check("1 every list page reached by links answers 200", Object.values(statuses).every((s) => s === 200), statuses);
  check("2 every published job is reached from /jobs by links alone", published.every((s) => jobsFound.has(s)), { published: published.length, found: jobsFound.size, missing: published.filter((s) => !jobsFound.has(s)) });
  check("3 the job published after the build is reached (no new build)", jobsFound.has(rec.slug));
  check("4 no unpublished or unknown job is linked", [...jobsFound].every((s) => published.includes(s)) && ![...jobsFound].some((s) => s.includes("draft")), [...jobsFound].filter((s) => !published.includes(s)));

  const p1 = await get("/jobs/page/1"), p0 = await get("/jobs/page");
  check("5 /jobs/page/1 and /jobs/page answer 308 to /jobs", p1.status === 308 && p1.location?.endsWith("/jobs") === true && p0.status === 308 && p0.location?.endsWith("/jobs") === true, { p1, p0 });
  const total = Math.ceil(published.length / 10);
  const bad = await Promise.all(["/jobs/page/02", "/jobs/page/0", "/jobs/page/abc", `/jobs/page/${total + 1}`].map(async (p) => [p, (await get(p)).status] as const));
  check("6 bad page numbers and pages past the end answer 404", bad.every(([, s]) => s === 404), bad);
  const two = await get("/jobs/page/2"), first = await get("/jobs");
  check("7 canonicals: /jobs is /jobs, /jobs/page/2 is itself", canonicalOf(first.text).endsWith("/jobs") && canonicalOf(two.text).endsWith("/jobs/page/2") && !/name="robots" content="[^"]*noindex/.test(two.text),
    { first: canonicalOf(first.text), two: canonicalOf(two.text) });
  // No redirect loops: every list address ends at a 200 within two hops.
  let loops = false;
  for (const start of ["/jobs/page/1", "/jobs/page", "/jobs/page/2", "/jobs"]) {
    let path: string | null = start, hops = 0;
    while (path && hops < 5) { const r = await get(path); if (r.status !== 307 && r.status !== 308) break; path = r.location ? new URL(r.location, BASE).pathname : null; hops++; }
    if (hops > 2) loops = true;
  }
  check("8 no redirect loops", !loops);
  const ntpcSlug = published.find((s) => s.includes("experienced-professionals"))!;
  const jobHtml = (await get(`/jobs/${ntpcSlug}`)).text;
  const related = hrefs(jobHtml).filter((h) => /^\/jobs\/(?!page\/)[^/?#]+$/.test(h) && h !== `/jobs/${ntpcSlug}`);
  check("9 a job page links related jobs, the other NTPC job among them", jobHtml.includes("Similar Opportunities") && related.some((h) => h.includes("assistant-officer")) && canonicalOf(jobHtml).endsWith(`/jobs/${ntpcSlug}`), related);
  const lateHtml = (await get(`/jobs/${rec.slug}`)).text;
  check("10 the new job's page has related links too", lateHtml.includes("Similar Opportunities") && hrefs(lateHtml).some((h) => h.includes("test-sbi")));
  const sm = (await get("/sitemap.xml")).text;
  check("11 the sitemap lists every published job and no list page", published.every((s) => sm.includes(`/jobs/${s}<`)) && !sm.includes("/jobs/page/") && !sm.includes(draftSlug));

  console.log(`\n${failed === 0 ? "ALL PASS" : "FAILURES"}: ${passed} passed, ${failed} failed`);
}

const mode = process.argv[2];
(mode === "seed" ? seed() : mode === "crawl" ? crawl() : Promise.reject(new Error("usage: seo1-crawl.ts seed | crawl")))
  .then(() => process.exit(failed ? 1 : 0)).catch((e) => { console.error(e); process.exit(1); });
