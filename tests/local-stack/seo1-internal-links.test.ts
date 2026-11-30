// ═══════════════════════════════════════════════════════════
// SEO-1: every published job is reachable from the job list through plain links, and job pages link related jobs.
// In-memory test database, the real CMS routes, the real repository and the real page modules. SYNTHETIC data
// only (titles start with TEST, year 2097). Never touches production.
//   A. The page-number rules: one address per page, every page reachable link by link.
//   B. /jobs and /jobs/page/n: their HTML links every published job once, in the list's order; no draft, taken-down
//      job, /jobs/page/1 or ?page= link.
//   C. The page route: pages built in advance, canonical, /jobs/page/1 → /jobs (308), bad or past-the-end → 404.
//   D. Related jobs: from the published jobs, same organisation first, never the job itself, never a draft.
//   E. A newly published job is reachable at once (no deployment), including on a new last page.
//   F. Nothing else changed: the job page's canonical and title, /jobs's canonical, the sitemap.
//   npx tsx --tsconfig tsconfig.json tests/local-stack/seo1-internal-links.test.ts
// ═══════════════════════════════════════════════════════════

import { NextRequest } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { boot, check, expectChecks, section, summary, ORIGIN } from "./boot";
import { approved } from "./owner-approval";

const S = { A: "A: page-number rules", B: "B: the list's links", C: "C: the page route", D: "D: related jobs", E: "E: a new job", F: "F: unchanged" };
expectChecks(S.A, ["A1 page addresses", "A2 only one spelling of a page number is a page", "A3 every page is reachable link by link (1 to 40 pages)"]);
expectChecks(S.B, ["B1 /jobs links its 10 jobs and page 2 as plain <a href>", "B2 every published job is linked exactly once across the pages",
  "B3 the pages follow the list's own order", "B4 no draft or taken-down job is linked", "B5 no /jobs/page/1 or ?page= link, no link to the page itself",
  "B6 the NTPC, SBI and UPSC jobs are each reachable"]);
expectChecks(S.C, ["C1 pages 2 to the last are built in advance", "C2 each page's canonical is itself", "C3 /jobs/page/1 and /jobs/page are sent to /jobs permanently",
  "C4 bad numbers and pages past the end are not found"]);
expectChecks(S.D, ["D1 the NTPC job's related links start with the other NTPC job", "D2 the SBI Data Scientist job is related to the other SBI jobs first",
  "D3 never the job itself, never a draft or taken-down job", "D4 the job page's HTML has the related links"]);
expectChecks(S.E, ["E1 a job published now is linked from the list at once", "E2 a new last page appears when the list grows past a page"]);
expectChecks(S.F, ["F1 the job page keeps its title and canonical", "F2 /jobs keeps its canonical", "F3 the sitemap lists the same job pages and no list pages"]);

(async () => {
  const { token } = await boot();
  const records = await import("@/app/api/admin/cms/records/route");
  const fields = await import("@/app/api/admin/cms/records/[id]/fields/route");
  const approve = await import("@/app/api/admin/cms/records/[id]/approve/route");
  const publish = await import("@/app/api/admin/cms/records/[id]/publish/route");
  const takeDown = await import("@/app/api/admin/cms/records/[id]/take-down/route");
  const repo = await import("@/lib/repository");
  const pages = await import("@/lib/jobs-pages");
  const jobsPage = await import("@/app/(main)/jobs/page");
  const listPage = await import("@/app/(main)/jobs/page/[page]/page");
  const jobPage = await import("@/app/(main)/jobs/[slug]/page");
  const sitemap = (await import("@/app/sitemap")).default;
  const nextConfig = (await import("../../next.config")).default;

  const req = (path: string, method: string, body?: unknown) => new NextRequest(`${ORIGIN}${path}`, {
    method, headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const manual = (value: unknown) => ({ value, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true });
  const quiet = <T,>(f: () => Promise<T>) => { const e = console.error, w = console.warn; console.error = () => {}; console.warn = () => {}; return f().finally(() => { console.error = e; console.warn = w; }); };

  // A job through the real CMS: create, fill, approve, and publish unless asked not to.
  let n = 0;
  const makeJob = async (org: [string, string], title: string, opts: { publish?: boolean } = {}) => {
    n++;
    const r = await records.POST(req("/api/admin/cms/records", "POST", { organizationId: org[0], organizationName: org[1], govType: "Central Govt", title, recruitmentYear: 2097, forceCreate: true }));
    const rec = (await r.json()).record as { id: string; slug: string; recordRevision: string };
    if (!rec) throw new Error(`setup: create ${title}`);
    let rev = rec.recordRevision;
    for (const [fieldPath, value] of [
      ["dates.applicationCloseDate", `2097-${String(1 + (n % 12)).padStart(2, "0")}-20`],
      ["vacancies.total", 10 + n],
      ["links", [{ type: "OFFICIAL_NOTIFICATION", label: "Notice", url: `https://${org[0]}.example.gov.in/n${n}.pdf`, official: true }]],
    ] as Array<[string, unknown]>) {
      const res = await fields.PATCH(req(`/api/admin/cms/records/${rec.id}/fields`, "PATCH", { fieldPath, field: manual(value), clientRevision: rev, reason: "seo1 test" }), ctx(rec.id));
      const j = await res.json(); if (!j.record) throw new Error(`setup: ${fieldPath} → ${JSON.stringify(j).slice(0, 200)}`); rev = j.record.recordRevision;
    }
    if (opts.publish !== false) {
      await approve.POST(req(`/api/admin/cms/records/${rec.id}/approve`, "POST"), ctx(rec.id));
      const pub = await quiet(async () => publish.POST(req(`/api/admin/cms/records/${rec.id}/publish`, "POST", await approved(rec.id)), ctx(rec.id)));
      if (pub.status !== 200) throw new Error(`setup: publish ${title} → ${pub.status}`);
    }
    return rec;
  };

  const NTPC: [string, string] = ["test-ntpc", "TEST NTPC Limited"], SBI: [string, string] = ["test-sbi", "TEST State Bank of India"];
  const UPSC: [string, string] = ["test-upsc", "TEST Union Public Service Commission"];
  const ntpc1 = await makeJob(NTPC, "TEST NTPC Recruitment 2097 – Experienced Professionals in Finance (Advt. No. 18/97)");
  const ntpc2 = await makeJob(NTPC, "TEST NTPC Recruitment 2097 – Assistant Officer (Safety)");
  const sbiSec = await makeJob(SBI, "TEST SBI Specialist Cadre Officer Recruitment 2097 – Manager (Security)");
  const sbiDs = await makeJob(SBI, "TEST SBI Specialist Cadre Officer Recruitment 2097 – Data Scientist");
  const sbiFire = await makeJob(SBI, "TEST SBI Assistant Manager Engineer (Fire) Recruitment 2097");
  const upsc13 = await makeJob(UPSC, "TEST UPSC Recruitment 2097 (Advt. No. 13/2097) – Dental Surgeon");
  const upsc14 = await makeJob(UPSC, "TEST UPSC Recruitment 2097 (Advt. No. 14/2097) – Specialist Grade-III");
  for (let i = 1; i <= 14; i++) await makeJob([`test-board-${i % 5}`, `TEST Recruitment Board ${i % 5}`], `TEST Board ${i % 5} Clerk Recruitment 2097 No ${i}`);
  const draft = await makeJob(SBI, "TEST SBI PRIVATE DRAFT never published", { publish: false });
  const gone = await makeJob(UPSC, "TEST UPSC taken down job 2097");
  const down = await quiet(async () => takeDown.POST(req(`/api/admin/cms/records/${gone.id}/take-down`, "POST", { reason: "seo1 test take-down" }), ctx(gone.id)));
  if (down.status !== 200) throw new Error(`setup: take-down → ${down.status} ${JSON.stringify(await down.json()).slice(0, 200)}`);

  // The HTML a page module draws on the server (what a search engine reads).
  const html = async (el: unknown) => quiet(async () => renderToStaticMarkup(el as React.ReactElement));
  const hrefs = (h: string) => [...h.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  // Each job page linked from this HTML, once (a job card links its page from the title and its button).
  const jobLinks = (h: string) => [...new Set(hrefs(h).filter((x) => /^\/jobs\/(?!page\/)[^/?#]+$/.test(x)).map((x) => x.slice(6)))];
  // The links in the list's page-number bar (the site header's own "Jobs" link is not part of it).
  const pagerOf = (h: string) => h.match(/<nav aria-label="Job list pages"[\s\S]*?<\/nav>/)?.[0] ?? "";
  const listLinks = (h: string) => hrefs(pagerOf(h));
  const anyPageOrQueryLink = (h: string) => hrefs(h).some((x) => x === "/jobs/page/1" || /^\/jobs(\/page\/\d+)?\?(.*&)?page=/.test(x));
  const caught = async (f: () => Promise<unknown>) => { try { await f(); return "no error"; } catch (e) { return String((e as { digest?: string }).digest ?? e); } };

  // ── A ──
  section(S.A);
  check("A1 page addresses", pages.jobsPageHref(1) === "/jobs" && pages.jobsPageHref(2) === "/jobs/page/2" && pages.jobsPageHref(0) === "/jobs" && pages.jobsPageCount(0) === 1 && pages.jobsPageCount(21) === 3);
  const parsed = ["1", "2", "37", "02", "0", "-1", "2.0", "+2", "abc", "", "99999", " 2"].map((x) => pages.parseJobsPageParam(x));
  check("A2 only one spelling of a page number is a page", JSON.stringify(parsed) === JSON.stringify([1, 2, 37, null, null, null, null, null, null, null, null, null]), parsed);
  let allReach = true;
  for (let total = 1; total <= 40; total++) {
    const seen = new Set([1]), queue = [1];
    // From each page: the numbers in the bar, and Previous / Next (links too).
    while (queue.length) { const p = queue.shift()!; for (const q of [...pages.pageNumbersShown(total), p - 1, p + 1]) if (typeof q === "number" && q >= 1 && q <= total && !seen.has(q)) { seen.add(q); queue.push(q); } }
    if (seen.size !== total) allReach = false;
  }
  check("A3 every page is reachable link by link (1 to 40 pages)", allReach && JSON.stringify(pages.pageNumbersShown(9)) === JSON.stringify([1, 2, 3, 4, 5, "gap", 9])
    && JSON.stringify(pages.pageNumbersShown(3)) === JSON.stringify([1, 2, 3]));

  // ── B ──
  section(S.B);
  const all = await repo.getAllVerifiedOpportunitiesWithCMS();
  const total = pages.jobsPageCount(all.length);
  const first = await html(await jobsPage.default());
  const pageHtml: string[] = [first];
  for (let p = 2; p <= total; p++) pageHtml.push(await html(await listPage.default({ params: Promise.resolve({ page: String(p) }) })));
  check("B1 /jobs links its 10 jobs and page 2 as plain <a href>", jobLinks(first).length === Math.min(10, all.length) && (total < 2 || hrefs(first).includes("/jobs/page/2")),
    { jobs: jobLinks(first).length, list: listLinks(first) });
  const linked = pageHtml.flatMap(jobLinks);
  const slugs = all.map((o) => o.slug);
  check("B2 every published job is linked exactly once across the pages", linked.length === slugs.length && new Set(linked).size === slugs.length && slugs.every((s) => linked.includes(s)),
    { linked: linked.length, published: slugs.length, missing: slugs.filter((s) => !linked.includes(s)) });
  const order = pages.defaultJobsOrder(all).map((o) => o.slug);
  check("B3 the pages follow the list's own order", JSON.stringify(linked) === JSON.stringify(order));
  check("B4 no draft or taken-down job is linked", !linked.includes(draft.slug) && !linked.includes(gone.slug) && !pageHtml.some((h) => h.includes("PRIVATE DRAFT") || h.includes("taken down job")));
  const lists = pageHtml.map(listLinks);
  check("B5 no /jobs/page/1 or ?page= link, no link to the page itself",
    lists.every((l, i) => l.length > 0 && l.every((x) => /^\/jobs(\/page\/([2-9]|\d{2,}))?$/.test(x) && x !== pages.jobsPageHref(i + 1))) && !pageHtml.some(anyPageOrQueryLink), lists);
  check("B6 the NTPC, SBI and UPSC jobs are each reachable", [ntpc1, ntpc2, sbiSec, sbiDs, sbiFire, upsc13, upsc14].every((r) => linked.includes(r.slug)));

  // ── C ──
  section(S.C);
  const params = await listPage.generateStaticParams();
  check("C1 pages 2 to the last are built in advance", JSON.stringify(params.map((p) => p.page)) === JSON.stringify(Array.from({ length: total - 1 }, (_, i) => String(i + 2))), params);
  const meta2 = await listPage.generateMetadata({ params: Promise.resolve({ page: "2" }) });
  check("C2 each page's canonical is itself", meta2.alternates?.canonical === "/jobs/page/2" && String(meta2.title).includes("Page 2"), meta2);
  const redirects = await nextConfig.redirects!();
  const one = await caught(() => listPage.default({ params: Promise.resolve({ page: "1" }) }));
  check("C3 /jobs/page/1 and /jobs/page are sent to /jobs permanently",
    ["/jobs/page/1", "/jobs/page"].every((s) => redirects.some((r) => r.source === s && r.destination === "/jobs" && r.permanent === true)) && /NEXT_REDIRECT.*\/jobs;308/.test(one), { one });
  const bad = await Promise.all(["0", "02", "abc", "2.5", String(total + 1)].map((p) => caught(() => listPage.default({ params: Promise.resolve({ page: p }) }))));
  check("C4 bad numbers and pages past the end are not found", bad.every((b) => b.includes("404")), bad);

  // ── D ──
  section(S.D);
  const byslug = async (s: string) => (await repo.getBySlug(s))!;
  const relNtpc = await repo.getRelated(await byslug(ntpc1.slug), 4);
  check("D1 the NTPC job's related links start with the other NTPC job", relNtpc[0]?.slug === ntpc2.slug && relNtpc.length === 4, relNtpc.map((o) => o.slug));
  const relDs = (await repo.getRelated(await byslug(sbiDs.slug), 4)).map((o) => o.slug);
  check("D2 the SBI Data Scientist job is related to the other SBI jobs first", new Set(relDs.slice(0, 2)).size === 2 && [sbiSec.slug, sbiFire.slug].every((s) => relDs.slice(0, 2).includes(s)), relDs);
  let clean = true;
  for (const o of all) {
    const rel = (await repo.getRelated(o, 4)).map((r) => r.slug);
    if (rel.includes(o.slug) || rel.includes(draft.slug) || rel.includes(gone.slug) || rel.some((s) => !slugs.includes(s))) clean = false;
  }
  check("D3 never the job itself, never a draft or taken-down job", clean);
  const detail = await html(await jobPage.default({ params: Promise.resolve({ slug: upsc13.slug }) }));
  check("D4 the job page's HTML has the related links", detail.includes("Similar Opportunities") && jobLinks(detail).includes(upsc14.slug) && !jobLinks(detail).includes(upsc13.slug), jobLinks(detail));

  // ── E ──
  section(S.E);
  const before = (await repo.getAllVerifiedOpportunitiesWithCMS()).length;
  const fresh = await makeJob(SBI, "TEST SBI Clerk Recruitment 2097 published just now");
  const after1 = await repo.getAllVerifiedOpportunitiesWithCMS();
  const reachable = async (count: number) => {
    const out: string[] = jobLinks(await html(await jobsPage.default()));
    for (let p = 2; p <= pages.jobsPageCount(count); p++) out.push(...jobLinks(await html(await listPage.default({ params: Promise.resolve({ page: String(p) }) }))));
    return out;
  };
  check("E1 a job published now is linked from the list at once", after1.length === before + 1 && (await reachable(after1.length)).includes(fresh.slug));
  // Grow the list until it needs one more page, then check that page exists and links its jobs.
  const pagesBefore = pages.jobsPageCount(after1.length);
  let count = after1.length;
  while (pages.jobsPageCount(count) === pagesBefore) { await makeJob(UPSC, `TEST UPSC Extra Recruitment 2097 No ${count}`); count++; }
  const after2 = await repo.getAllVerifiedOpportunitiesWithCMS();
  const lastHtml = await html(await listPage.default({ params: Promise.resolve({ page: String(pagesBefore + 1) }) }));
  const linkedNow = await reachable(after2.length);
  check("E2 a new last page appears when the list grows past a page",
    jobLinks(lastHtml).length >= 1 && linkedNow.length === after2.length && new Set(linkedNow).size === after2.length && (await listPage.generateStaticParams()).length === pagesBefore,
    { pagesBefore, now: pages.jobsPageCount(after2.length), last: jobLinks(lastHtml).length });

  // ── F ──
  section(S.F);
  const jm = await jobPage.generateMetadata({ params: Promise.resolve({ slug: sbiDs.slug }) }) as { title?: string; alternates?: { canonical?: string } };
  check("F1 the job page keeps its title and canonical", jm.alternates?.canonical === `/jobs/${sbiDs.slug}` && jm.title === "TEST SBI Specialist Cadre Officer Recruitment 2097 – Data Scientist — Notification & Details", jm);
  check("F2 /jobs keeps its canonical", jobsPage.metadata.alternates?.canonical === "/jobs");
  const sm = (await sitemap()).map((e) => e.url);
  check("F3 the sitemap lists the same job pages and no list pages",
    after2.every((o) => sm.some((u) => u.endsWith(`/jobs/${o.slug}`))) && !sm.some((u) => u.includes("/jobs/page")) && !sm.some((u) => u.endsWith(`/jobs/${draft.slug}`)));

  summary();
})().catch((e) => { console.error(e); process.exit(1); });
