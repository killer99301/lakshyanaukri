// ═══════════════════════════════════════════════════════════
// R5: listing pages read as the page prints them, and every match with its CMS job's state
// ═══════════════════════════════════════════════════════════
//
// The validation of 29 Nov 2026: SBI's official current-openings page gave 42 links, every one "organisation not
// recognised", and a published SBI job and an SBI draft were both missed. The page prints each recruitment as a
// heading ("RECRUITMENT OF …", "ADVERTISEMENT NO: CRPD/SCO/2026-27/29") with links under it that name no job
// ("English (1 MB)", "APPLY ONLINE (…)", "CORRIGENDUM"). The fixture below is synthetic, built on that page's layout
// (its cards, an unclosed <li>, commented-out links); the CMS jobs are synthetic too.
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/r5-discovery-matching.test.ts
// ═══════════════════════════════════════════════════════════

import { boot, check, expectChecks, section, summary } from "./boot";

const S = {
  A: "A: a bank's official listing page, read as it prints its recruitments",
  B: "B: every match says its CMS job's state",
  C: "C: the portal collector and the inbox, archived jobs included",
  D: "D: the pieces, on their own",
};
expectChecks(S.A, [
  "A1 SBI CRPD/SCO/2026-27/29 → the existing Published job (a duplicate), its extension said as a possible update",
  "A2 SBI CRPD/SCO/2026-27/30 → the existing Draft (its stored number \"…/30)\" still matches)",
  "A3 SBI CRPD/SCO/2026-27/31 → New: no CMS job, organisation SBI from its official site",
  "A4 an archived job's advertisement → that Archived job",
  "A5 Apply, English, Biodata and Corrigendum links are grouped under their recruitment, never jobs of their own",
  "A6 a generic link under no recruitment heading makes no job (counted only)",
  "A7 a commented-out link is not read",
  "A8 an unclosed <li> does not hide the headings after it",
  "A9 the last date is read only where labelled, the notice number only where labelled: nothing guessed",
  "A10 a portal-style row naming its own job is still read as before",
]);
expectChecks(S.B, [
  "B1 a live job and an archived one with the same number: the live one is the match, no tie",
  "B2 only an archived job matches: it is the match, said Archived",
  "B3 foundStatus: New / Published / Draft / Approved / Archived / Possible, and possible update",
]);
expectChecks(S.C, [
  "C1 cmsJobs() returns archived jobs too, each with its state",
  "C2 a new lead matching only an archived job is not closed as a duplicate, and not linked by itself",
  "C3 a new lead matching a published job still starts as Duplicate",
  "C4 the inbox shows each matched job's state as it is now",
]);
expectChecks(S.D, [
  "D1 labelledNoticeNumber reads the whole labelled number, and nothing without a label",
  "D2 isGenericLinkText: document, apply, stage and form links are generic; a job title is not",
  "D3 authorityOrganisationOf: an AUTHORITY host of one organisation only",
]);

const PAGE = `<!doctype html><html><body>
<div class="top"><ul><li><a href="https://sbi.bank.in/web/careers/apply-guide">APPLY ONLINE (01.12.2026 TO 20.12.2026)</a></li><li><a href="/web/careers/home">Careers home</a></li></ul></div>
<div id="jobLinks"><div class="card"><div class="accordion" data-articleid="CRPD/SCO/2026-27/31"><div class="row"><div class="col">
  <p>RECRUITMENT OF SPECIALIST CADRE OFFICER ON REGULAR BASIS <span>(Apply Online from 20.11.2026 TO 10.12.2026)</span></p>
  <p>ADVERTISEMENT NO: CRPD/SCO/2026-27/31</p></div>
  <div class="col"><button class="btn">LAST DATE TO APPLY : 10-12-2026</button></div></div></div>
  <div class="accordion-content"><ul class="text-link"><ul class="text-link">
    <li>DOWNLOAD ADVERTISEMENT <a href="/documents/1/20112026_ADV_CRPD_SCO_2026-27_31.pdf/x?t=1">English </a> <small>(1 MB)</small></li>
    <li><a href="https://ibpsreg.ibps.in/sbitest31/">APPLY ONLINE (20.11.2026 TO 10.12.2026)</a></li>
    <li><a href="/documents/1/20112026_BIODATA_SCO-31.pdf/y?t=2">BIODATA </a></li>
  </ul> <li><a class="btn" href="https://ibpsreg.ibps.in/sbitest31/">Apply Now</a></li></ul><hr></div></div>
<div id="jobLinks"><div class="card"><div class="accordion" data-articleid="CRPD/SCO/2026-27/29"><div class="row"><div class="col">
  <p>RECRUITMENT OF SPECIALIST CADRE OFFICERS ON REGULAR BASIS FOR THE POST OF ASSISTANT MANAGER – ENGINEER (FIRE) <span>(Online Registration Extended till 02.12.2026)</span></p>
  <p>ADVERTISEMENT NO: CRPD/SCO/2026-27/29</p></div>
  <div class="col"><button class="btn">LAST DATE TO APPLY : 02-12-2026</button></div></div></div>
  <div class="accordion-content"><ul class="text-link"><ul class="text-link">
    <li>DOWNLOAD ADVERTISEMENT(<a href="/documents/1/HN_FIRE_29_Hindi.pdf/a?t=3">Hindi <small>(482 KB)</small></a>/<a href="/documents/1/04112026_ADV_CRPD-SCO_29_ENGINEER.pdf/b?t=4">English <small>(1 MB)</small></a>)</li>
    <li><a href="https://ibpsreg.ibps.in/sbitest29/">APPLY ONLINE (Online Registration Extended till 02.12.2026)</a></li>
    <!-- <li><a href="/documents/1/old_withdrawn_29.pdf">WITHDRAWN NOTICE OF THE FIRE POST</a></li> -->
  </ul> <li> </ul><hr></div></div>
<div id="jobLinks"><div class="card"><div class="accordion" data-articleid="CRPD/SCO/2026-27/30"><div class="row"><div class="col">
  <p>ENGAGEMENT OF SPECIALIST CADRE OFFICERS ON FIXED TERM EMPLOYMENT BASIS <span>(ONLINE REGISTRATION EXTENDED TILL 16.11.2026)</span></p>
  <p>ADVERTISEMENT NO: CRPD/SCO/2026-27/30</p></div><div class="col"></div></div></div>
  <div class="accordion-content"><ul class="text-link"><ul class="text-link">
    <li>DOWNLOAD ADVERTISEMENT(<a href="/documents/1/HINDI_ADV_SCO-30.pdf/c?t=5">Hindi</a>/<a href="/documents/1/ADV_SCO_30.pdf/d?t=6">English</a>)</li>
    <li><a href="/documents/1/SCO-30_CORRI.pdf/e?t=7">CORRIGENDUM (138 KB)</a></li>
    <li><a href="https://recruitment.sbi.bank.in/crpd-sco-2026-27-30/apply">APPLY ONLINE (Online Registration Extended till 16.11.2026)</a></li>
  </ul></ul><hr></div></div>
<div id="jobLinks"><div class="card"><div class="accordion" data-articleid="CRPD/SCO/2025-26/40"><div class="row"><div class="col">
  <p>RECRUITMENT OF SPECIALIST CADRE OFFICERS ON CONTRACT BASIS <span>(FINAL RESULT ANNOUNCED)</span></p>
  <p>ADVERTISEMENT NO: CRPD/SCO/2025-26/40</p></div><div class="col"></div></div></div>
  <div class="accordion-content"><ul class="text-link">
    <li>DOWNLOAD ADVERTISEMENT(<a href="/documents/1/ADV_SCO_2025-26_40.pdf/f?t=8">English</a>)</li>
    <li>FINAL RESULT <ul> <li><a href="/documents/1/SCO_40_SELECT_LIST.pdf/g?t=9">FINAL RESULT - DEPUTY MANAGER (SYSTEMS)</a></li></ul>
  </ul><hr></div></div>
</body></html>`;

const PORTAL = `<html><body><ul>
<li><a href="https://portal.example/ssc-cgl-2026-notification">SSC CGL 2026 Notification Out — Apply Online for 14582 Posts</a> Last Date : 31/12/2099</li>
<li><a href="https://portal.example/apply">Apply Online (01.12.2026 to 20.12.2026)</a></li>
</ul></body></html>`;

(async () => {
  const { pg } = await boot();
  const { discoverFromPage } = await import("@/lib/cms/importer/discover");
  const { matchLead } = await import("@/lib/cms/discovery/match");
  const { foundStatus } = await import("@/lib/cms/discovery/job-state");
  const ctx = await import("@/lib/cms/discovery/listing-context");
  type Job = Parameters<typeof matchLead>[1][number];
  const J = (id: string, title: string, notice: string | null, state: Job["state"]): Job => ({ id, organizationId: "sbi", organizationName: "State Bank of India", title, notificationNumber: notice, year: 2026, state });
  const JOBS: Job[] = [
    J("11111111-1111-4111-8111-111111111129", "TEST SBI Assistant Manager Engineer (Fire) 2026", "CRPD/SCO/2026-27/29", "PUBLISHED"),
    J("11111111-1111-4111-8111-111111111130", "TEST SBI Specialist Cadre Officer Fixed Term 2026", "CRPD/SCO/2026-27/30)", "DRAFT"),
    J("11111111-1111-4111-8111-111111111140", "TEST SBI Specialist Cadre Officers Contract 2025", "CRPD/SCO/2025-26/40", "ARCHIVED"),
  ];
  const fetchOf = (pages: Record<string, string>) => (async (u: string) => {
    if (u.endsWith("/robots.txt")) return { ok: true, finalUrl: u, contentType: "text/plain", bytes: Buffer.from("User-Agent: *\nDisallow:\n") };
    return pages[u] ? { ok: true, finalUrl: u, contentType: "text/html", bytes: Buffer.from(pages[u]) } : { ok: false, error: "not in the fixture" };
  }) as never;
  const PAGE_URL = "https://sbi.bank.in/web/careers/current-openings";

  section(S.A);
  const out = await discoverFromPage({ url: PAGE_URL, jobs: JOBS, fetchSourceFn: fetchOf({ [PAGE_URL]: PAGE }), today: "2026-11-29" });
  if (!out.ok) throw new Error(out.error);
  const by = (n: string) => out.found.find((f) => f.notificationNumber === n);
  const f29 = by("CRPD/SCO/2026-27/29"), f30 = by("CRPD/SCO/2026-27/30"), f31 = by("CRPD/SCO/2026-27/31"), f40 = by("CRPD/SCO/2025-26/40");
  check("A1 SBI CRPD/SCO/2026-27/29 → the existing Published job (a duplicate), its extension said as a possible update",
    f29?.match === "DUPLICATE" && f29.maybe[0]?.id === JOBS[0].id && f29.maybe[0]?.state === "PUBLISHED"
      && (f29.updateSignals ?? []).some((u) => /Extended till 02\.12\.2026/.test(u)) && foundStatus(f29).status === "PUBLISHED" && foundStatus(f29).possibleUpdate, f29);
  check("A2 SBI CRPD/SCO/2026-27/30 → the existing Draft (its stored number \"…/30)\" still matches)",
    f30?.match === "DUPLICATE" && f30.maybe[0]?.id === JOBS[1].id && f30.maybe[0]?.state === "DRAFT" && foundStatus(f30).status === "DRAFT"
      && (f30.updateSignals ?? []).some((u) => /CORRIGENDUM/.test(u)), f30);
  check("A3 SBI CRPD/SCO/2026-27/31 → New: no CMS job, organisation SBI from its official site",
    !!f31 && f31.match === "NONE" && f31.maybe.length === 0 && f31.organizationId === "sbi" && f31.organizationFrom === "OFFICIAL_SITE" && foundStatus(f31).status === "NEW" && f31.kind === "NEW", f31);
  check("A4 an archived job's advertisement → that Archived job",
    f40?.match === "DUPLICATE" && f40.maybe[0]?.state === "ARCHIVED" && foundStatus(f40).status === "ARCHIVED"
      && (f40.links ?? []).some((l) => l.role === "UPDATE" && /FINAL RESULT/.test(l.text)), f40);
  const titles = out.found.map((f) => f.title);
  check("A5 Apply, English, Biodata and Corrigendum links are grouped under their recruitment, never jobs of their own",
    out.found.length === 4 && out.found.every((f) => f.grouped) && !titles.some((t) => /^(APPLY|English|Hindi|BIODATA|CORRIGENDUM|Apply Now|FINAL RESULT)/i.test(t))
      && (f31?.links ?? []).map((l) => l.role).sort().join(",") === "APPLY,DOCUMENT,FORM" && /20112026_ADV/.test(f31?.url ?? ""), { titles, links31: f31?.links });
  check("A6 a generic link under no recruitment heading makes no job (counted only)",
    out.notJobs === 1 && !out.found.some((f) => (f.links ?? []).some((l) => /apply-guide/.test(l.url)) || /apply-guide/.test(f.url)), { notJobs: out.notJobs });
  check("A7 a commented-out link is not read", !JSON.stringify(out).includes("old_withdrawn_29"), null);
  check("A8 an unclosed <li> does not hide the headings after it", !!f30 && !!f40 && ctx.headingsOf(ctx.stripComments(PAGE)).length === 4, null);
  check("A9 the last date is read only where labelled, the notice number only where labelled: nothing guessed",
    f31?.lastDate === "2026-12-10" && f29?.lastDate === "2026-12-02" && !f30?.lastDate && !f40?.lastDate && f30?.applications === "UNKNOWN"
      && out.found.every((f) => /^CRPD\/SCO\/20\d\d-\d\d\/\d+$/.test(f.notificationNumber ?? "")), out.found.map((f) => [f.notificationNumber, f.lastDate]));
  const portalUrl = "https://portal.example/jobs";
  const p = await discoverFromPage({ url: portalUrl, jobs: [{ id: "22222222-2222-4222-8222-222222222222", organizationId: "ssc", organizationName: "Staff Selection Commission", title: "SSC CGL 2026", notificationNumber: null, year: 2026, state: "PUBLISHED" }], fetchSourceFn: fetchOf({ [portalUrl]: PORTAL }), today: "2026-11-29" });
  check("A10 a portal-style row naming its own job is still read as before",
    p.ok && p.found.length === 1 && !p.found[0].grouped && /SSC CGL 2026/.test(p.found[0].title) && p.found[0].lastDate === "2099-12-31" && p.found[0].official === false
      && p.found[0].maybe[0]?.state === "PUBLISHED" && p.notJobs === 1, p);

  section(S.B);
  const lead = { organizationId: "sbi", organizationName: "State Bank of India", title: "TEST SBI Specialist Cadre Officers Contract 2025", notificationNumber: "CRPD/SCO/2025-26/40" };
  const both = matchLead(lead, [JOBS[2], { ...JOBS[2], id: "11111111-1111-4111-8111-111111111141", state: "DRAFT" }]);
  check("B1 a live job and an archived one with the same number: the live one is the match, no tie",
    both.kind === "DUPLICATE" && both.recruitmentId === "11111111-1111-4111-8111-111111111141" && both.candidates[0].state === "DRAFT" && both.candidates[1]?.state === "ARCHIVED", both);
  const only = matchLead(lead, [JOBS[2]]);
  check("B2 only an archived job matches: it is the match, said Archived", only.kind === "DUPLICATE" && only.recruitmentId === JOBS[2].id && only.candidates[0].state === "ARCHIVED", only);
  const st = (match: string, state?: Job["state"], updates?: string[]) => foundStatus({ match, maybe: state ? [{ kind: match, state }] : [], updateSignals: updates });
  check("B3 foundStatus: New / Published / Draft / Approved / Archived / Possible, and possible update",
    st("NONE").status === "NEW" && st("UNRESOLVED").status === "NEW" && st("DUPLICATE", "PUBLISHED").status === "PUBLISHED" && st("STRONG", "DRAFT").status === "DRAFT"
      && st("DUPLICATE", "APPROVED").status === "APPROVED" && st("DUPLICATE", "ARCHIVED").status === "ARCHIVED" && st("POSSIBLE", "PUBLISHED").status === "POSSIBLE"
      && st("DUPLICATE", "PUBLISHED", ["Extended till 02.12.2026"]).possibleUpdate && !st("POSSIBLE", "PUBLISHED", ["x"]).possibleUpdate, null);

  section(S.C);
  const { cmsJobs, collectLeads } = await import("@/lib/cms/discovery/collector");
  const { listLeads } = await import("@/lib/cms/discovery/repository");
  const job = async (slug: string, org: string, title: string, notice: string, state: string) => (await pg.query<{ id: string }>(
    "INSERT INTO recruitments (slug, organization_id, organization_name, title_text, identity, draft_state) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    [slug, org, org.toUpperCase(), title, JSON.stringify({ title: { value: title }, notificationNumber: { value: notice }, recruitmentYear: 2026 }), state])).rows[0].id;
  const archived = await job("r5-archived-2026", "ssc", "SSC Stenographer Grade C D 2026", "07/2026", "ARCHIVED");
  const published = await job("r5-published-2026", "ssc", "SSC Selection Post Phase XIV 2026", "08/2026", "PUBLISHED");
  const all = await cmsJobs();
  check("C1 cmsJobs() returns archived jobs too, each with its state",
    all.some((j) => j.id === archived && j.state === "ARCHIVED") && all.some((j) => j.id === published && j.state === "PUBLISHED") && all.every((j) => !!j.state), all.map((j) => [j.id.slice(0, 8), j.state]));
  const FEED = `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
<item><title>SSC Stenographer Grade C D 2026 Notification Out (Notice No. 07/2026)</title><link>https://ssc.gov.in/r5/steno-07-2026</link><pubDate>Fri, 27 Nov 2026 10:00:00 +0000</pubDate></item>
<item><title>SSC Selection Post Phase XIV 2026 Notification Out (Notice No. 08/2026)</title><link>https://ssc.gov.in/r5/phase-xiv-08-2026</link><pubDate>Fri, 27 Nov 2026 10:00:00 +0000</pubDate></item>
</channel></rss>`;
  await collectLeads({ sources: [{ id: "r5-feed", name: "R5 feed", type: "RSS", url: "https://feed.example/r5.xml", tier: 3, enabled: true }],
    fetchSourceFn: (async (u: string) => u.endsWith("/robots.txt") ? { ok: true, finalUrl: u, contentType: "text/plain", bytes: Buffer.from("User-agent: *\nAllow: /\n") }
      : { ok: true, finalUrl: u, contentType: "application/rss+xml", bytes: Buffer.from(FEED) }) as never, sleep: async () => {} });
  const leads = await listLeads();
  const steno = leads.find((l) => /Stenographer/.test(l.title)), phase = leads.find((l) => /Phase XIV/.test(l.title));
  const linkRows = async (leadId?: string) => leadId ? (await pg.query("SELECT 1 FROM discovery_lead_links WHERE lead_id = $1", [leadId]).catch(() => ({ rows: [] as unknown[] }))).rows.length : -1;
  check("C2 a new lead matching only an archived job is not closed as a duplicate, and not linked by itself",
    steno?.match.kind === "DUPLICATE" && steno.match.recruitmentId === archived && steno.status === "NEW" && (await linkRows(steno.id)) === 0, steno && { status: steno.status, match: steno.match });
  check("C3 a new lead matching a published job still starts as Duplicate", phase?.match.kind === "DUPLICATE" && phase.match.recruitmentId === published && phase.status === "DUPLICATE", phase && { status: phase.status, match: phase.match });
  // The state is read when the inbox is shown: the published job is archived now, and the inbox says so.
  await pg.query("UPDATE recruitments SET draft_state = 'ARCHIVED' WHERE id = $1", [published]);
  const again = (await listLeads()).find((l) => l.id === phase?.id);
  check("C4 the inbox shows each matched job's state as it is now",
    steno?.match.candidates[0]?.state === "ARCHIVED" && again?.match.candidates.find((c) => c.id === published)?.state === "ARCHIVED", { steno: steno?.match.candidates, phase: again?.match.candidates });

  section(S.D);
  check("D1 labelledNoticeNumber reads the whole labelled number, and nothing without a label",
    ctx.labelledNoticeNumber("ADVERTISEMENT NO: CRPD/SCO/2026-27/29") === "CRPD/SCO/2026-27/29" && ctx.labelledNoticeNumber("Advt. No. 14/2026") === "14/2026"
      && ctx.labelledNoticeNumber("Notification No. 11/2026 dated 01.11.2026") === "11/2026" && ctx.labelledNoticeNumber("CEN No. 05/2026") === "05/2026"
      && ctx.labelledNoticeNumber("RECRUITMENT OF OFFICERS 2026") === null && ctx.labelledNoticeNumber("No. of posts: 40") === null, null);
  check("D2 isGenericLinkText: document, apply, stage and form links are generic; a job title is not",
    ["English (1 MB)", "Hindi", "APPLY ONLINE (20.11.2026 TO 10.12.2026)", "Apply Now", "CORRIGENDUM (138 KB)", "DOWNLOAD PRELIMINARY EXAMINATION CALL LETTER", "BIODATA FORMAT", "CTC NEGOTIATION FORM"].every(ctx.isGenericLinkText)
      && !["SSC CGL 2026 Notification Out", "FINAL RESULT - DEPUTY MANAGER (SYSTEMS)", "Junior Engineer Recruitment 2026"].some(ctx.isGenericLinkText), null);
  check("D3 authorityOrganisationOf: an AUTHORITY host of one organisation only",
    ctx.authorityOrganisationOf("sbi.bank.in") === "sbi" && ctx.authorityOrganisationOf("ssc.gov.in") === "ssc" && ctx.authorityOrganisationOf("www.freejobalert.com") === null && ctx.authorityOrganisationOf(null) === null, null);

  summary();
})().catch((e) => { console.error("FAILED:", e instanceof Error ? e.stack ?? e.message : String(e)); process.exitCode = 1; });
