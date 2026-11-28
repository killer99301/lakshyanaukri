// ═══════════════════════════════════════════════════════════
// R4–R6 local completion package C1–C5 (owner decision, 28 Nov 2026)
//
//   C1  a lead none of whose addresses preparation may fetch is not prepared, and uses none of the day's budget;
//       the three portals' terms were reviewed on 28 Nov 2026 and none permits automatic fetching
//   C2  the latest portal scan is authoritative for last dates (extension, removal, earlier date, later conflict,
//       label missing once, link gone, two portals), with the date's age shown
//   C3  automatic AI requests are paced per minute across instances (S4, 28 Nov 2026: the admin's requests are held
//       under the same hard ceiling; tested in r4-s1-s4)
//   C4  the owner alone sees the model and the key's last four characters (never the key)
//   C5  the preparation wording says what is actually read
//
// The in-memory database; portal pages served by a stand-in fetch; a stand-in AI. No outside network.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/r4-c1-c5.test.ts
// ═══════════════════════════════════════════════════════════

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { boot, check, expectChecks, section, summary, ORIGIN } from "./boot";

const S = { C1: "C1: only fetchable sources", C2: "C2: the latest scan is authoritative", C3: "C3: per-minute pacing", C4: "C4: the owner's AI set-up line", C5: "C5: wording" };
expectChecks(S.C1, [
  "C1a the review is recorded for the three portals (hosts, pages, date, finding) and none is permitted; official hosts may be fetched",
  "C1b a reviewed portal is refused with its finding's date, before any fetch",
  "C1c a portal-only lead is not prepared: the inbox says why, the next-N list leaves it out, and Prepare claims nothing and counts nothing",
  "C1d a lead with an official address is still prepared",
]);
expectChecks(S.C2, [
  "C2.1 extension: the later date printed replaces the earlier one",
  "C2.2 removal: a row that prints no date now gives none; the old date is kept as history only",
  "C2.3 deadline brought earlier: the refreshed title's date counts, the first-seen title's does not",
  "C2.4 a conflict that appears later: no date is taken",
  "C2.5 a label missing for one scan, then back: no date for that scan, the date again after",
  "C2.6 a link gone from its portal: no date is used, a batch does not prepare it, a portal that could not be read changes nothing",
  "C2.7 two portals that disagree: the latest date printed wins, with the day of the check it comes from",
]);
expectChecks(S.C3, [
  "C3a automatic requests are spaced by the gap, and counted",
  "C3b automation stops at perMinute − keepForAdmin in the last minute; the admin's own requests still have room up to perMinute",
  "C3c a pace counter that fails, or none on Vercel, means no request at all (fails closed; S4: the admin's too)",
  "C3d a real preparation's AI requests go out at least the gap apart",
]);
expectChecks(S.C4, [
  "C4a the set-up says the model and the key's last four characters and length, never the key; an unset model is said",
  "C4b only a publisher receives it; the response never carries the key",
]);
expectChecks(S.C5, ["C5 the preparation wording names what is read: official sites, and portals only where their terms permit"]);

(async () => {
  const { pg, adminId, token } = await boot();
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  await setImporterEnabled(true);
  process.env.DISCOVERY_LINKS = "on"; process.env.DISCOVERY_PREPARE = "on";
  const links = await import("@/lib/cms/discovery/links");
  const linksMigration = await import("@/lib/cms/discovery/links-migration");
  const prepMigration = await import("@/lib/cms/discovery/preparations-migration");
  await linksMigration.installLinks(); await prepMigration.installPreparations();
  const state = await import("@/lib/cms/discovery/prepare-state");
  state.resetPrepareCheck(); links.resetLinkageCheck();
  const policy = await import("@/lib/cms/discovery/fetch-policy");
  const prep = await import("@/lib/cms/discovery/prepare");
  const usage = await import("@/lib/ai-usage");
  const { listLeads, getLead } = await import("@/lib/cms/discovery/repository");
  const { collectLeads } = await import("@/lib/cms/discovery/collector");
  const { deadline } = await import("@/app/admin/cms/discovery/lead-view");
  const { eligibility } = await import("@/lib/cms/discovery/prepare-rules");
  const { makePdf } = await import("./pdf-fixture");

  // ── C1 ──
  section(S.C1);
  const reviews = policy.PORTAL_ACCESS_REVIEWS;
  check("C1a the review is recorded for the three portals (hosts, pages, date, finding) and none is permitted; official hosts may be fetched",
    reviews.length === 3 && reviews.every((r) => !r.permitted && r.reviewedOn === "2026-11-28" && r.pages.length >= 2 && r.finding.length > 40)
    && ["www.freejobalert.com", "www.sarkariresult.com", "www.govtjobguru.in"].every((h) => reviews.some((r) => r.hosts.includes(h)))
    && Object.keys(policy.PORTAL_TERMS).length === 0
    && !policy.mayFetchHost("https://www.freejobalert.com/articles/x") && !policy.mayFetchHost("https://www.sarkariresult.com/x/")
    && !policy.mayFetchHost("https://govtjobguru.in/jobs/x") && !policy.mayFetchHost("https://unknown-portal.example/x")
    && policy.mayFetchHost("https://ssc.gov.in/notice.pdf") && policy.mayFetchHost("https://www.ibps.in/x"), reviews.map((r) => r.hosts[0]));
  const fetchedC1: string[] = [];
  const pdf = makePdf(["TEST Official Notice 2099\nLast date to apply online: 09.02.2099\nApplication Fee: General/OBC ₹600"]);
  const fetchC1 = async (url: string) => {
    fetchedC1.push(url);
    if (url.endsWith("/robots.txt")) return { ok: false as const, error: "The site answered HTTP 404" };
    if (url.endsWith(".pdf")) return { ok: true as const, finalUrl: url, contentType: "application/pdf", bytes: pdf };
    return { ok: true as const, finalUrl: url, contentType: "text/html", bytes: Buffer.from("<html><body><h1>Staff Selection Commission: Official Notice 2099</h1><p>Last date to apply online: 09.02.2099</p><p>Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100</p><p>Age Limit: 18–35 years as on 01.01.2099</p></body></html>") };
  };
  const r1b = await policy.policyFetcher({ fetchSourceFn: fetchC1, sleep: async () => {}, gapMs: 0 }).fetchUrl("https://www.freejobalert.com/articles/ssc-x-2099");
  check("C1b a reviewed portal is refused with its finding's date, before any fetch",
    !r1b.ok && /published terms do not permit automatic fetching \(reviewed 2026-11-28\)/.test(r1b.record.why ?? "") && fetchedC1.length === 0, r1b.record);
  let n = 0;
  const lead = async (title: string, url: string, official: boolean) => {
    const id = (await pg.query<{ id: string }>(`INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind, status) VALUES ($1, 'NEW', $2, 'ssc', 'Staff Selection Commission', 'NONE', 'NEW') RETURNING id`, [`c1:${n++}`, title])).rows[0].id;
    await pg.query(`INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, $2, 'Test', $3, 'https://x.example/latest', $4, $5, $6, $7)`,
      [id, official ? "c1-official" : "c1-portal", official ? 1 : 5, url, `c1fp-${n}`, title, official]);
    return id;
  };
  let ai = 0;
  const sendTimes: number[] = [];
  const aiFetch = (async (_u: unknown, init?: RequestInit) => {
    ai++; sendTimes.push(Date.now());
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
    const out = /09\.02\.2099/.test(prompt) ? { dates: { applicationCloseDate: { value: "2099-02-09", quote: "Last date to apply online: 09.02.2099" } } } : {};
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const portalOnly = await lead("SSC Portal Only Post Recruitment 2099", "https://www.freejobalert.com/articles/ssc-portal-only-2099", false);
  usage.resetMemoryUsage(); fetchedC1.length = 0; ai = 0;
  const card = await getLead(portalOnly);
  const next = await prep.nextToPrepare(5);
  const p1 = await prep.prepareLead({ leadId: portalOnly, adminId, manual: true, deps: { fetchSourceFn: fetchC1, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, pace: false } });
  const rows1 = (await pg.query("SELECT count(*)::int AS n FROM discovery_lead_preparations WHERE lead_id = $1", [portalOnly])).rows[0].n;
  const day1 = await usage.memoryStore.read(usage.usageDay());
  check("C1c a portal-only lead is not prepared: the inbox says why, the next-N list leaves it out, and Prepare claims nothing and counts nothing",
    card?.preparable?.ok === false && card.preparable.code === "NO_FETCHABLE_SOURCE" && !next.some((x) => x.id === portalOnly)
    && p1.state === "SKIPPED" && p1.code === "NO_FETCHABLE_SOURCE" && rows1 === 0 && !day1["d3:leads"] && fetchedC1.length === 0 && ai === 0,
    { preparable: card?.preparable, p1, rows1, day1, fetched: fetchedC1 });
  const officialLead = await lead("SSC Official Post Recruitment 2099", "https://ssc.gov.in/r4/official-2099.html", true);
  const p2 = await prep.prepareLead({ leadId: officialLead, adminId, manual: true, deps: { fetchSourceFn: fetchC1, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, pace: false } });
  check("C1d a lead with an official address is still prepared", p2.state === "READY" && ai > 0, p2);

  // ── C2 ──
  section(S.C2);
  await pg.query("UPDATE discovery_leads SET status = 'DISMISSED'"); // C1's leads stay out of the way
  const li = (href: string, title: string, after = "") => `<li><a href="https://portal-a.example/${href}">${title}</a>${after ? ` ${after}` : ""}</li>`;
  const lib = (href: string, title: string, after = "") => `<li><a href="https://portal-b.example/${href}">${title}</a>${after ? ` ${after}` : ""}</li>`;
  const pages: Record<string, string> = {};
  const srcA = { id: "c2-portal-a", name: "Portal A (test)", type: "HTML_LINKS" as const, url: "https://portal-a.example/latest", tier: 5 as const, enabled: true };
  const srcB = { id: "c2-portal-b", name: "Portal B (test)", type: "HTML_LINKS" as const, url: "https://portal-b.example/latest", tier: 5 as const, enabled: true };
  const fetchC2 = async (u: string) => {
    if (u.endsWith("/robots.txt")) return { ok: false as const, error: "The site answered HTTP 404" };
    const host = new URL(u).hostname;
    if (!pages[host]) return { ok: false as const, error: "The site answered HTTP 503" };
    return { ok: true as const, finalUrl: u, contentType: "text/html", bytes: Buffer.from(`<html><body><ul>${pages[host]}</ul></body></html>`) };
  };
  const scan = async (iso: string, sources = [srcA]) => { await collectLeads({ sources, fetchSourceFn: fetchC2, sleep: async () => {}, now: new Date(iso) }); };
  const TODAY = "2098-12-01";
  const byHref = async (h: string) => (await listLeads()).find((l) => l.sources.some((s) => s.itemUrl.endsWith(`/${h}`)))!;
  const stored = async (h: string) => (await pg.query<{ nearby_date: string | null; title_seen: string }>("SELECT nearby_date, title_seen FROM discovery_lead_sources WHERE item_url LIKE $1", [`%/${h}`])).rows;

  // Run 1: every scenario's first state.
  pages["portal-a.example"] = [
    li("ext", "Alpha Clerk Online Form 2099", "Last Date : 10/01/2099"),
    li("rem", "Beta Peon Online Form 2099", "Last Date : 12/01/2099"),
    li("earl", "Gamma Typist Online Form 2099 | Last Date : 20/01/2099"),
    li("conf", "Delta Nurse Online Form 2099", "Last Date : 15/01/2099"),
    li("miss", "Epsilon Driver Online Form 2099", "Last Date : 18/01/2099"),
    li("gone", "Zeta Guard Online Form 2099", "Last Date : 25/01/2099"),
    li("two", "Eta Steno Online Form 2099", "Last Date : 10/01/2099"),
  ].join("");
  pages["portal-b.example"] = lib("two-b", "Eta Steno Online Form 2099", "Last Date : 20/01/2099");
  await scan("2098-11-30T03:00:00Z", [srcA, srcB]);
  // Run 2: the changes.
  pages["portal-a.example"] = [
    li("ext", "Alpha Clerk Online Form 2099", "Last Date : 20/01/2099"),
    li("rem", "Beta Peon Online Form 2099"),
    li("earl", "Gamma Typist Online Form 2099 | Last Date : 05/01/2099"),
    li("conf", "Delta Nurse Online Form 2099", "Last Date : 15/01/2099"),
    li("conf", "Delta Nurse Online Form 2099", "Last Date : 22/01/2099"),
    li("miss", "Epsilon Driver Online Form 2099"),
    li("two", "Eta Steno Online Form 2099", "Last Date : 10/01/2099"),
  ].join("");
  await scan("2098-12-01T03:00:00Z", [srcA]); // portal B is not checked this time

  const ext = await byHref("ext");
  check("C2.1 extension: the later date printed replaces the earlier one", deadline(ext, TODAY).lastDate === "2099-01-20" && (await stored("ext"))[0].nearby_date === "last-date:2099-01-20", { d: deadline(ext, TODAY), st: await stored("ext") });
  const rem = await byHref("rem"), remD = deadline(rem, TODAY), remS = rem.sources[0];
  check("C2.2 removal: a row that prints no date now gives none; the old date is kept as history only",
    remD.state === "UNKNOWN" && (await stored("rem"))[0].nearby_date === "last-date-none:2099-01-12" && remS.previousRowDate === "2099-01-12" && remS.rowLastDate === null, { remD, st: await stored("rem"), remS });
  const earl = await byHref("earl"), earlD = deadline(earl, TODAY);
  check("C2.3 deadline brought earlier: the refreshed title's date counts, the first-seen title's does not",
    earlD.lastDate === "2099-01-05" && /05\/01\/2099/.test(earl.title) && /05\/01\/2099/.test((await stored("earl"))[0].title_seen), { earlD, title: earl.title });
  const conf = await byHref("conf"), confD = deadline(conf, TODAY);
  check("C2.4 a conflict that appears later: no date is taken",
    confD.state === "UNKNOWN" && /^last-date-conflict:2099-01-15,2099-01-22$/.test((await stored("conf"))[0].nearby_date ?? ""), { confD, st: await stored("conf") });
  const missMid = deadline(await byHref("miss"), TODAY);
  pages["portal-a.example"] = pages["portal-a.example"].replace(li("miss", "Epsilon Driver Online Form 2099"), li("miss", "Epsilon Driver Online Form 2099", "Last Date : 18/01/2099"));
  await scan("2098-12-02T03:00:00Z", [srcA]);
  const missBack = deadline(await byHref("miss"), TODAY);
  check("C2.5 a label missing for one scan, then back: no date for that scan, the date again after",
    missMid.state === "UNKNOWN" && missBack.lastDate === "2099-01-18" && (await stored("miss"))[0].nearby_date === "last-date:2099-01-18", { missMid, missBack });
  const gone = await byHref("gone"), goneD = deadline(gone, TODAY);
  const goneBatch = eligibility(gone, { today: TODAY, preparations: [], manual: false, sourceCount: 1, fetchableCount: 1 });
  const goneManual = eligibility(gone, { today: TODAY, preparations: [], manual: true, sourceCount: 1, fetchableCount: 1 });
  // Portal B was not readable in runs 2 and 3 (it answered 503): what it listed stays current, with its date.
  const twoA = await byHref("two"), twoB = await byHref("two-b");
  check("C2.6 a link gone from its portal: no date is used, a batch does not prepare it, a portal that could not be read changes nothing",
    gone.sources[0].current === false && goneD.state === "UNKNOWN" && /latest check/.test(goneD.why)
    && !goneBatch.ok && goneBatch.code === "NOT_CURRENT" && !(goneManual.ok === false && goneManual.code === "NOT_CURRENT")
    && twoB.sources[0].current === true && deadline(twoB, TODAY).lastDate === "2099-01-20",
    { twoB: twoB.sources.map((s) => [s.sourceId, s.current, s.rowLastDate]), goneD, goneBatch: goneBatch.ok ? "ok" : goneBatch.code, goneManual: goneManual.ok ? "ok" : goneManual.code });
  // One lead seen on both portals (as the collector holds it when it groups the two rows; these synthetic titles name
  // no organisation, so it keeps them apart here): its two stored sources, read back as they are.
  const twoD = deadline({ kind: "NEW", title: twoA.title, sources: [...twoA.sources, ...twoB.sources] }, TODAY);
  check("C2.7 two portals that disagree: the latest date printed wins, with the day of the check it comes from",
    twoD.lastDate === "2099-01-20" && twoD.asOf === "2098-12-02" && twoA.sources[0].rowLastDate === "2099-01-10", twoD);

  // ── C3 ──
  section(S.C3);
  usage.usePaceStore(usage.memoryPaceStore); // the shared log's rules in this process (a local copy is otherwise unpaced)
  usage.resetMemoryPace();
  const t0 = Date.now();
  const a1 = await usage.paceAutomaticSend({ gapMs: 300 });
  const a2 = await usage.paceAutomaticSend({ gapMs: 300 });
  const a3 = await usage.paceAutomaticSend({ gapMs: 300 });
  const took = Date.now() - t0;
  check("C3a automatic requests are spaced by the gap, and counted", a1.ok && a2.ok && a3.ok && a1.waitedMs === 0 && a2.waitedMs >= 250 && took >= 550, { a1, a2, a3, took });
  usage.resetMemoryPace();
  for (let i = 0; i < 10; i++) await usage.reserveAiRequest("assist", { store: usage.memoryStore, cap: 500 }); // the admin's own requests this minute
  const heldAuto = await usage.paceAutomaticSend({ gapMs: 0, maxWaitMs: 1_000, sleep: async () => {} });
  const adminStill = await usage.reserveAiRequest("assist", { store: usage.memoryStore, cap: 500 });
  check("C3b automation stops at perMinute − keepForAdmin in the last minute; the admin's own requests still have room up to perMinute",
    usage.AI_PACE.perMinute - usage.AI_PACE.keepForAdmin === 10 && !heldAuto.ok && /per-minute limit/.test(heldAuto.ok ? "" : heldAuto.why) && adminStill.allowed, { heldAuto, adminStill });
  usage.usePaceStore({ claim: async () => { throw new Error("down"); } });
  const failing = await usage.paceAutomaticSend();
  const adminWhenDown = await usage.reserveAiRequest("assist", { store: usage.memoryStore, cap: 500 });
  usage.usePaceStore(null);
  process.env.VERCEL = "1"; // no Redis configured here: on Vercel that means no shared log
  const onVercelNoRedis = await usage.paceAutomaticSend();
  const adminOnVercel = await usage.reserveAiRequest("assist", { store: usage.memoryStore, cap: 500 });
  delete process.env.VERCEL;
  check("C3c a pace counter that fails, or none on Vercel, means no request at all (fails closed; S4: the admin's too)",
    !failing.ok && !onVercelNoRedis.ok && /No shared AI pace counter/.test(onVercelNoRedis.ok ? "" : onVercelNoRedis.why) && !adminWhenDown.allowed && !adminOnVercel.allowed && !!adminWhenDown.why,
    { failing, onVercelNoRedis, adminWhenDown, adminOnVercel });
  usage.usePaceStore(usage.memoryPaceStore);
  usage.resetMemoryPace(); usage.resetMemoryUsage();
  const paced = await lead("SSC Paced Post Recruitment 2099", "https://ssc.gov.in/r4/paced-2099.html", true);
  ai = 0; sendTimes.length = 0;
  const p3 = await prep.prepareLead({ leadId: paced, adminId, manual: true, deps: { fetchSourceFn: fetchC1, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, pace: { gapMs: 250 } } });
  const gaps = sendTimes.slice(1).map((t, i) => t - sendTimes[i]);
  check("C3d a real preparation's AI requests go out at least the gap apart", p3.state === "READY" && sendTimes.length >= 2 && gaps.every((g) => g >= 200), { state: p3.state, gaps });
  usage.usePaceStore(null);

  // ── C4 ──
  section(S.C4);
  const { aiSetup } = await import("@/lib/ai-setup");
  const KEY = "AIzaTESTONLY-not-a-real-key-0123456789abcdWXYZ";
  const set = aiSetup({ GEMINI_API_KEY: KEY, GEMINI_MODEL: "gemini-3.5-flash-lite" });
  const unset = aiSetup({ GEMINI_API_KEY: "short" });
  check("C4a the set-up says the model and the key's last four characters and length, never the key; an unset model is said",
    set.model === "gemini-3.5-flash-lite" && set.modelUsed === "gemini-3.5-flash-lite" && set.keyEnds === "WXYZ" && set.keyLength === KEY.length && !JSON.stringify(set).includes(KEY.slice(0, 20))
    && unset.model === null && unset.modelUsed !== "" && unset.keyEnds === null && unset.keySet, { set, unset });
  const route = await import("@/app/api/admin/cms/attention/route");
  process.env.GEMINI_API_KEY = KEY; process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  const ask = async () => { const r = await route.GET(new NextRequest(`${ORIGIN}/api/admin/cms/attention`, { headers: { origin: ORIGIN, cookie: `admin_sid=${token}` } })); return { status: r.status, text: await r.text() }; };
  const asOwner = await ask();
  process.env.CMS_PUBLISHERS = "66666666-7777-4888-9999-aaaaaaaaaaaa";
  const asOther = await ask();
  process.env.CMS_PUBLISHERS = adminId;
  delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_MODEL;
  const ownerSetup = asOwner.status === 200 ? JSON.parse(asOwner.text).ai?.setup : null;
  check("C4b only a publisher receives it; the response never carries the key",
    ownerSetup?.keyEnds === "WXYZ" && ownerSetup?.model === "gemini-3.5-flash-lite" && asOther.status === 200 && JSON.parse(asOther.text).ai?.setup === undefined
    && !asOwner.text.includes(KEY) && !asOther.text.includes(KEY), { owner: asOwner.status, other: asOther.status, ownerSetup });

  // ── C5 ──
  section(S.C5);
  const panel = readFileSync(join(process.cwd(), "src/app/admin/cms/discovery/PreparePanel.tsx"), "utf8");
  const intake = readFileSync(join(process.cwd(), "src/app/admin/cms/import/page.tsx"), "utf8");
  check("C5 the preparation wording names what is read: official sites, and portals only where their terms permit",
    /official sites, and portal pages whose published terms permit it/.test(panel) && !/Reads a lead&apos;s portal page/.test(panel)
    && /official address \(and a portal page only where its terms permit it\)/.test(intake));

  delete process.env.DISCOVERY_LINKS; delete process.env.DISCOVERY_PREPARE;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
