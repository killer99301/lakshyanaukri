// ═══════════════════════════════════════════════════════════
// Pre-R1 corrections C1, C2 and C4 through the real portal collector, lead store and inbox reading (22 Nov 2026)
//
// The in-memory database; a constructed listing page served by a stand-in fetch (no outside network, no AI). The same
// page goes through the Grab with the same CMS jobs, and the two must agree.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/c1-c6-stack.test.ts
// ═══════════════════════════════════════════════════════════

import { boot, check, expectChecks, section, summary } from "./boot";

const S = { A: "A: C1 unclear organisation in the inbox", B: "B: C2 row dates stored and read", C: "C: C4 and the Grab's agreement" };
expectChecks(S.A, [
  "A1 a title fitting two CMS organisations is saved with no organisation ID and read as unclear, with both IDs",
  "A2 a lead the CMS knows, a named body and an unknown one are not called unclear",
]);
expectChecks(S.B, [
  "B1 a last date printed after the link, to the row's end, is stored marked and gives the lead's deadline",
  "B2 a neighbouring row's date is never stored or used; text cut off by the next link gives none",
  "B3 an older unmarked stored date is shown but never used as a last date",
  "B4 seen again with an extended date, the source's row date is refreshed; seen again without one, no date is used and the old one is kept as history (28 Nov 2026: the latest scan is authoritative)",
  "B5 one link printed on two rows with different last dates: no date is taken, and the one stored before is cleared",
]);
expectChecks(S.C, [
  "C1 scholarships and admissions are labelled not-a-recruitment in the inbox; teacher and faculty jobs are not",
  "C2 the Grab and the collector agree on every item: last date, organisation (unclear and IDs), not-a-recruitment",
]);

const PAGE = (extendedTo?: string) => `<html><body><ul>
<li><a href="https://portal.example/lect">Lecturer Recruitment 2099 by BPSC Online Form</a></li>
<li><a href="https://portal.example/alpha">Alpha Water Board Clerk Recruitment 2099 Online Form</a> Last Date : ${extendedTo ?? "15/01/2099"}</li>
<li><a href="https://portal.example/beta">Beta Nagar Nigam Peon Recruitment 2099 Online Form</a></li>
<li><a href="https://portal.example/gamma">Gamma Mill Guard Recruitment 2099 Online Form</a> Last Date : 20/02/2099 <a href="https://portal.example/gamma-apply">Apply Online Link Here</a></li>
<li><a href="https://portal.example/sch">Post Matric Scholarship 2099 Apply Online</a></li>
<li><a href="https://portal.example/adm">B.Ed Admission 2099 Online Form</a></li>
<li><a href="https://portal.example/kvs">KVS PGT Teacher Recruitment 2099 Online Form</a></li>
<li><a href="https://portal.example/nit">NIT Faculty Recruitment 2099 Apply Offline</a></li>
<li><a href="https://portal.example/ssc">SSC CGL 2099 Online Form</a></li>
<li><a href="https://portal.example/kwa">Kerala Water Authority Assistant Recruitment 2099 Online Form</a></li>
</ul></body></html>`;

(async () => {
  let outside = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input);
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u)) { outside++; throw new Error(`blocked: ${u}`); }
    return realFetch(input, init);
  }) as typeof fetch;

  const { pg } = await boot();
  const { collectLeads, cmsJobs } = await import("@/lib/cms/discovery/collector");
  const { listLeads } = await import("@/lib/cms/discovery/repository");
  const { attention, classify, deadline } = await import("@/app/admin/cms/discovery/lead-view");
  const { discoverFromPage } = await import("@/lib/cms/importer/discover");
  const { nonRecruitment, NON_RECRUITMENT_LABEL } = await import("@/lib/cms/discovery/lead-facts");

  const job = async (slug: string, org: string, name: string, title: string) => pg.query(
    "INSERT INTO recruitments (slug, organization_id, organization_name, title_text, identity) VALUES ($1, $2, $3, $4, $5)",
    [slug, org, name, title, JSON.stringify({ title: { value: title }, recruitmentYear: 2026 })]);
  await job("c16-bpsc-71", "bpsc", "Bihar Public Service Commission", "BPSC 71st Combined Competitive Exam 2026");
  await job("c16-bihar-psc-ae", "bihar-psc", "Bihar Public Service Commission", "Bihar PSC Assistant Engineer 2026");
  await job("c16-ssc-cgl", "ssc", "Staff Selection Commission", "SSC CGL 2099 Notification");

  let html = PAGE();
  const source = { id: "c16-portal", name: "C1-C6 portal (test)", type: "HTML_LINKS" as const, url: "https://portal.example/latest", tier: 5 as const, enabled: true };
  const fetchOne = async (u: string) => (u.endsWith("/robots.txt")
    ? { ok: false as const, error: "The site answered HTTP 404" }
    : { ok: true as const, finalUrl: u, contentType: "text/html", bytes: Buffer.from(html) });
  const run = () => collectLeads({ sources: [source], fetchSourceFn: fetchOne, sleep: async () => {}, now: new Date("2026-11-22T06:00:00Z") });
  await run();
  const leads = await listLeads();
  const byUrl = (end: string) => leads.find((l) => l.sources.some((s) => s.itemUrl.endsWith(end)))!;
  const stored = async (end: string) => (await pg.query<{ nearby_date: string | null }>("SELECT nearby_date FROM discovery_lead_sources WHERE item_url LIKE $1", [`%${end}`])).rows[0]?.nearby_date ?? null;
  const TODAY = "2026-11-22";

  // ── A ──
  section(S.A);
  const lect = byUrl("/lect");
  check("A1 a title fitting two CMS organisations is saved with no organisation ID and read as unclear, with both IDs",
    !!lect && lect.organizationId === null && JSON.stringify(lect.organizationUnclear?.map((o) => o.id)) === JSON.stringify(["bihar-psc", "bpsc"])
    && /fits 2 CMS organisations equally/.test(attention(lect).join(" ")) && !/not an organisation in the CMS/.test(attention(lect).join(" "))
    && classify(lect).label === "New job · organisation unclear", { lect: lect && { id: lect.organizationId, name: lect.organizationName, unclear: lect.organizationUnclear }, notes: lect && attention(lect) });
  const ssc = byUrl("/ssc"), kwa = byUrl("/kwa"), beta = byUrl("/beta");
  check("A2 a lead the CMS knows, a named body and an unknown one are not called unclear",
    ssc.organizationId === "ssc" && !ssc.organizationUnclear && !kwa.organizationUnclear && !beta.organizationUnclear, { ssc: ssc.organizationUnclear, kwa: kwa.organizationUnclear, beta: beta.organizationUnclear });

  // ── B ──
  section(S.B);
  const alpha = byUrl("/alpha");
  check("B1 a last date printed after the link, to the row's end, is stored marked and gives the lead's deadline",
    (await stored("/alpha")) === "last-date:2099-01-15" && deadline(alpha, TODAY).state === "OPEN" && deadline(alpha, TODAY).lastDate === "2099-01-15"
    && alpha.sources[0].nearbyDate === "2099-01-15", { stored: await stored("/alpha"), d: deadline(alpha, TODAY) });
  const gamma = byUrl("/gamma");
  check("B2 a neighbouring row's date is never stored or used; text cut off by the next link gives none",
    (await stored("/beta")) === null && deadline(beta, TODAY).state === "UNKNOWN" && (await stored("/gamma")) === null && deadline(gamma, TODAY).state === "UNKNOWN",
    { beta: await stored("/beta"), gamma: await stored("/gamma") });
  await pg.query("UPDATE discovery_lead_sources SET nearby_date = '2026-11-01' WHERE item_url LIKE '%/beta'");
  const betaOld = (await listLeads()).find((l) => l.id === beta.id)!;
  check("B3 an older unmarked stored date is shown but never used as a last date",
    betaOld.sources[0].nearbyDate === "2026-11-01" && betaOld.sources[0].rowLastDate === null && deadline(betaOld, TODAY).state === "UNKNOWN", betaOld.sources[0]);
  html = PAGE("28/02/2099");
  await run();
  const afterExt = await stored("/alpha");
  html = PAGE().replace(" Last Date : 15/01/2099", "");
  await run();
  const afterGone = await stored("/alpha");
  check("B4 seen again with an extended date, the source's row date is refreshed; seen again without one, no date is used and the old one is kept as history (28 Nov 2026: the latest scan is authoritative)",
    afterExt === "last-date:2099-02-28" && afterGone === "last-date-none:2099-02-28", { afterExt, afterGone });

  html = PAGE("28/02/2099").replace("</ul>", `<li><a href="https://portal.example/alpha">Alpha Water Board Clerk Recruitment 2099 Correction Form</a> Last Date : 05/03/2099</li></ul>`);
  await run();
  const conflicted = await stored("/alpha");
  const alphaNow = (await listLeads()).find((l) => l.sources.some((x) => x.itemUrl.endsWith("/alpha")))!;
  check("B5 one link printed on two rows with different last dates: no date is taken, and the one stored before is cleared",
    conflicted === "last-date-conflict:2099-02-28,2099-03-05" && deadline(alphaNow, TODAY).state === "UNKNOWN"
    && attention(alphaNow).some((n) => /print different last dates \(2099-02-28, 2099-03-05\): none is taken/.test(n)), { conflicted, d: deadline(alphaNow, TODAY), notes: attention(alphaNow) });

  // ── C ──
  section(S.C);
  const label = (end: string) => classify(byUrl(end)).label;
  check("C1 scholarships and admissions are labelled not-a-recruitment in the inbox; teacher and faculty jobs are not",
    label("/sch") === NON_RECRUITMENT_LABEL.SCHOLARSHIP && label("/adm") === NON_RECRUITMENT_LABEL.ADMISSION
    && !/not a recruitment/.test(label("/kvs")) && !/not a recruitment/.test(label("/nit")),
    { sch: label("/sch"), adm: label("/adm"), kvs: label("/kvs"), nit: label("/nit") });
  html = PAGE();
  const g = await discoverFromPage({ url: "https://portal.example/latest", jobs: await cmsJobs(), today: TODAY, fetchSourceFn: fetchOne });
  await pg.query("UPDATE discovery_lead_sources SET nearby_date = 'last-date:2099-01-15' WHERE item_url LIKE '%/alpha'");
  const now = await listLeads();
  const disagree: string[] = [];
  for (const f of g.ok ? g.found : []) {
    const l = now.find((x) => x.sources.some((s) => s.itemUrl === f.url));
    if (!l) { disagree.push(`${f.url}: no lead`); continue; }
    const d = deadline(l, TODAY);
    if ((f.lastDate ?? null) !== (d.lastDate ?? null)) disagree.push(`${f.url}: last date Grab ${f.lastDate} vs inbox ${d.lastDate}`);
    if ((f.organizationId ?? null) !== l.organizationId) disagree.push(`${f.url}: organisation Grab ${f.organizationId} vs inbox ${l.organizationId}`);
    if (JSON.stringify(f.organizationUnclearIds ?? null) !== JSON.stringify(l.organizationUnclear?.map((o) => o.id) ?? null)) disagree.push(`${f.url}: unclear IDs differ`);
    if ((f.nonRecruitment ?? null) !== nonRecruitment(l.title)) disagree.push(`${f.url}: not-a-recruitment differs`);
  }
  check("C2 the Grab and the collector agree on every item: last date, organisation (unclear and IDs), not-a-recruitment",
    g.ok && g.found.length >= 9 && disagree.length === 0 && outside === 0, { found: g.ok ? g.found.length : g, disagree, outside });

  globalThis.fetch = realFetch;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
