// ═══════════════════════════════════════════════════════════
// D3: automatic private preparation (owner-approved design, 22 Nov 2026)
//
// Through the real migration, rules, budget, fetch policy, runner, Smart intake preview, save, discard, inbox and
// lead card code on the in-memory test database. No network: portal pages, robots.txt and the official PDF are saved
// stand-ins answered by a counting fetch; the AI is a counting stand-in. Nothing is ever fetched live.
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/d3-preparations.test.ts
// ═══════════════════════════════════════════════════════════

import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { boot, check, expectChecks, section, summary } from "./boot";
import { makePdf } from "./pdf-fixture";

const S = {
  A: "A: migration rehearsal", B: "B: readiness (D2 first)", C: "C: which leads, in what order", D: "D: the fetch policy",
  E: "E: the budget", F: "F: preparing", G: "G: save, discard, expiry", H: "H: what the admin sees", I: "I: rollback",
};
expectChecks(S.A, [
  "A1 --check before: the table is missing; a failed install leaves nothing behind",
  "A2 install: every column, constraint and index as the manifest says; existing tables unchanged; re-run changes nothing",
  "A3 drift is caught (partial index, predicate, extra column, the 8-request check, a type)",
]);
expectChecks(S.B, [
  "B1 switched on with D2 off: unavailable, D2 named; nothing can be prepared",
  "B2 with D2 ready and the table exact: ready",
  "B3 switched off: the inbox shows nothing of it and Prepare is refused",
]);
expectChecks(S.C, [
  "C1 a name-only organisation is never prepared (it asks for the organisation), nor an eligibility exam, a passed date or a job already in the CMS",
  "C2 an update is prepared only into the job its confirmed link names",
  "C3 a discarded preparation is skipped by a batch but may be prepared by hand; a failure today waits for tomorrow",
  "C4 order: nearest known last date first, then official links, more portals, oldest",
]);
expectChecks(S.D, [
  "D1 a portal whose terms are not recorded as reviewed is never fetched",
  "D2 robots.txt for the exact path refuses; an unreadable robots.txt refuses; none there allows",
  "D3 a redirect to another host is refused; an internal address is refused by the safe fetch",
  "D4 a gap is kept between two fetches of one host",
]);
expectChecks(S.E, [
  "E1 without a trusted counter (Vercel, no Redis) automatic preparation does not run",
  "E2 the per-lead limit of 8 holds under 20 attempts at once, and the database refuses a 9th",
  "E3 the daily 120 holds; a refused attempt is taken back off every count",
  "E4 the last 30 of the site's cap stay for other CMS use, counting what other features used",
  "E5 a counter that fails means no request is sent",
  "E6 the daily limit of 15 leads",
  "E7 D3 and manual CMS use at once against one daily cap: D3 never past cap − 30, the total never past the cap",
  "E7b with room: D3 is granted up to cap − 30 and no further; manual use then reaches the cap and no further",
  "E8 the send guard: no request leaves without a reservation",
  "E9 interactive use is unchanged outside a preparation (still allowed when the counter fails); inside one it fails closed",
]);
expectChecks(S.F, [
  "F1 a lead is prepared: one stored preview, its sources research (the official-looking notice never verified), the lead recorded, its status back",
  "F2 nothing is saved to a job, linked or published, and the AI requests counted equal the attempts sent",
  "F3 every actual attempt is counted, a resend included",
  "F3b a request Gemini refused (its daily quota) stays counted: refunds only for requests never sent",
  "F4 two preparations of one lead at once: one runs, the other finds it",
  "F5 a crash leaves no lead stuck: its lease runs out and the lead gets its status back, with nothing kept",
  "F6 a long PDF is left for the admin; nothing is sent",
  "F7 the budget running out mid-reading: nothing half-made is kept",
  "F8 an AI failure: nothing kept, said why",
  "F9 no fetchable source: said why, nothing sent",
  "F10 an update lead is prepared into its confirmed job",
]);
expectChecks(S.G, [
  "G1 saving a prepared import: the job, its D2 link and the preparation USED in one transaction",
  "G2 discarding it: DISCARDED in the same transaction",
  "G3 an expired preview: the preparation follows it, also by age",
  "G4 a save or discard made while preparation was off is caught up afterwards",
]);
expectChecks(S.H, [
  "H1 the lead card: ready opens Smart intake on the preview; otherwise Prepare, or why not",
  "H2 the inbox lists the next leads (at most 5) and today's budget",
]);
expectChecks(S.I, [
  "I1 switched off: the CMS as before; the table and its history kept",
]);

const AGE = "Age Limit: 18–35 years as on 01.01.2099";
const FEE = "Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100";
const LAST = "Last date to apply online: 09.02.2099";
const page = (title: string, pdfHref: string | null) => `<html><body><h1>${title}</h1><p>${LAST}</p><p>${FEE}</p><p>${AGE}</p>
  ${pdfHref ? `<p><a href="${pdfHref}">Download Official Notification</a></p>` : ""}<p><a href="/other">Other jobs</a></p></body></html>`;
const PDF_SHORT = makePdf(["TEST RECORD Official Notice 2099\n" + LAST + "\n" + FEE + "\n" + AGE]);
const PDF_LONG = makePdf(Array.from({ length: 25 }, (_, i) => `Page ${i + 1} of the notice. ${LAST}`));

(async () => {
  const { pg, adminId } = await boot();
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  await setImporterEnabled(true);
  const migration = await import("@/lib/cms/discovery/preparations-migration");
  const linksMigration = await import("@/lib/cms/discovery/links-migration");
  const links = await import("@/lib/cms/discovery/links");
  const state = await import("@/lib/cms/discovery/prepare-state");
  const rules = await import("@/lib/cms/discovery/prepare-rules");
  const budget = await import("@/lib/cms/discovery/prepare-budget");
  const policy = await import("@/lib/cms/discovery/fetch-policy");
  const prep = await import("@/lib/cms/discovery/prepare");
  const read = await import("@/lib/cms/discovery/preparations-read");
  const usage = await import("@/lib/ai-usage");
  const service = await import("@/lib/cms/importer/service");
  const { listLeads, getLead } = await import("@/lib/cms/discovery/repository");
  const { LeadCard } = await import("@/app/admin/cms/discovery/LeadCard");
  const { sql } = await import("@/lib/db");

  const attempt = async <T>(f: () => Promise<T>) => { try { return { ok: true as const, v: await f() }; } catch (e) { return { ok: false as const, e: e as Error & { code?: string } }; } };
  const on = () => { process.env.DISCOVERY_PREPARE = "on"; process.env.DISCOVERY_LINKS = "on"; state.resetPrepareCheck(); links.resetLinkageCheck(); };
  const off = () => { delete process.env.DISCOVERY_PREPARE; state.resetPrepareCheck(); };
  let n = 0;
  const lead = async (o: { kind?: "NEW" | "UPDATE"; title: string; org?: string | null; orgName?: string | null; url?: string; match?: string; status?: string; official?: boolean }) => {
    const id = (await pg.query<{ id: string }>(`INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind, status) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [`d3:${n++}`, o.kind ?? "NEW", o.title, o.org === undefined ? "ssc" : o.org, o.orgName === undefined ? "Staff Selection Commission" : o.orgName, o.match ?? "NONE", o.status ?? "NEW"])).rows[0].id;
    if (o.url !== "") await pg.query(`INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, 'test', 'Test portal', 4, 'https://portal.example/latest', $2, $3, $4, $5)`,
      [id, o.url ?? `https://portal.example/job-${n}`, `fp-${n}`, o.title, o.official ?? false]);
    return id;
  };
  const prepRows = async (leadId: string) => (await pg.query<{ id: string; state: string; reason_code: string | null; reason: string | null; ai_requests: number; import_id: string | null; sources: unknown[]; lease_until: string | null }>(
    "SELECT * FROM discovery_lead_preparations WHERE lead_id = $1 ORDER BY created_at", [leadId])).rows;
  const statusOf = async (id: string) => (await pg.query<{ status: string }>("SELECT status FROM discovery_leads WHERE id = $1", [id])).rows[0].status;
  const counts = async () => (await pg.query<{ r: string; i: string; l: string }>("SELECT (SELECT count(*) FROM recruitments) r, (SELECT count(*) FROM recruitment_imports WHERE status = 'APPLIED') i, (SELECT count(*) FROM discovery_lead_links) l")).rows[0];

  // The world the preparation sees: saved pages, robots files and the official PDF, answered by a counting fetch.
  const fetched: string[] = [];
  const WEB: Record<string, { type: string; body: Buffer | string } | { error: string }> = {
    "https://portal.example/robots.txt": { type: "text/plain", body: "User-agent: *\nDisallow: /private/\n" },
    "https://ssc.gov.in/robots.txt": { type: "text/plain", body: "User-agent: *\nAllow: /\n" },
    "https://exam.gov.in/robots.txt": { error: "The site answered HTTP 404" },
  };
  const fetchSourceFn = async (url: string) => {
    fetched.push(url);
    const w = WEB[url];
    if (!w) return { ok: false as const, error: "The site answered HTTP 404" };
    if ("error" in w) return { ok: false as const, error: w.error };
    return { ok: true as const, finalUrl: url, contentType: w.type, bytes: Buffer.isBuffer(w.body) ? w.body : Buffer.from(w.body) };
  };
  // The AI stand-in: answers every reader with values quoted from the text it was given; counts every call.
  let aiCalls = 0;
  let aiMode: "ok" | "503-once" | "400" | "429-daily" = "ok";
  let failedOnce = false;
  const answer = (data: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  const aiFetch = (async (_u: unknown, init?: RequestInit) => {
    aiCalls++;
    if (aiMode === "400") return new Response("{}", { status: 400 });
    if (aiMode === "429-daily") return new Response(JSON.stringify({ error: { code: 429, details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "500" }] }, { retryDelay: "44763s" }] } }), { status: 429 });
    if (aiMode === "503-once" && !failedOnce) { failedOnce = true; return new Response("{}", { status: 503 }); }
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
    const out: Record<string, unknown> = {};
    if (prompt.includes(LAST)) out.dates = { applicationCloseDate: { value: "2099-02-09", quote: LAST } };
    if (prompt.includes(FEE)) out.feeGeneral = { value: 600, quote: FEE };
    return answer(out);
  }) as unknown as typeof fetch;
  const TERMS = { "portal.example": { reviewedOn: "test", note: "test fixture only" } };
  // The fixture portal stands as permitted for every caller (eligibility and the inbox too, C1); pacing (C3) is tested
  // in its own suite, so it is off here.
  policy.useReviewedPortals(TERMS);
  const deps = (over: Record<string, unknown> = {}) => ({ fetchSourceFn, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, portalTerms: TERMS, pace: false, ...over }) as never;
  const prepare = (leadId: string, manual = true, over: Record<string, unknown> = {}) => prep.prepareLead({ leadId, adminId, manual, deps: deps(over) });
  const resetBudget = () => usage.resetMemoryUsage();

  // ── A ──
  section(S.A);
  const before = await migration.preparationsSchemaProblems();
  const stmts = (await import("@/lib/cms/importer/sql-split")).splitSqlStatements(readFileSync(join(process.cwd(), "src/lib/cms/discovery/preparations-schema.sql"), "utf8"));
  const failed = await attempt(() => sql.transaction([...stmts.map((s) => sql.query(s)), sql`SELECT 1 / 0`]));
  const left = (await pg.query("SELECT to_regclass('public.discovery_lead_preparations') AS t")).rows[0] as { t: string | null };
  check("A1 --check before: the table is missing; a failed install leaves nothing behind", before.length === 1 && /is missing/.test(before[0]) && !failed.ok && left.t === null, { before, left });
  const snap = async () => JSON.stringify((await pg.query("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'discovery_lead_preparations' ORDER BY 1, 2")).rows)
    + JSON.stringify((await pg.query("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename <> 'discovery_lead_preparations' ORDER BY 1")).rows);
  const s0 = await snap();
  const inst = await migration.installPreparations();
  const again = await migration.installPreparations();
  check("A2 install: every column, constraint and index as the manifest says; existing tables unchanged; re-run changes nothing",
    inst.problems.length === 0 && inst.statements === 4 && again.problems.length === 0 && (await snap()) === s0, { inst, again });
  const drift: string[][] = [];
  await pg.query("DROP INDEX uq_lead_preps_active"); drift.push(await migration.preparationsSchemaProblems());
  await pg.query("CREATE UNIQUE INDEX uq_lead_preps_active ON discovery_lead_preparations(lead_id) WHERE state = 'READY'"); drift.push(await migration.preparationsSchemaProblems());
  await pg.query("DROP INDEX uq_lead_preps_active"); await pg.query("CREATE UNIQUE INDEX uq_lead_preps_active ON discovery_lead_preparations(lead_id) WHERE state IN ('PREPARING', 'READY')");
  await pg.query("ALTER TABLE discovery_lead_preparations ADD COLUMN extra TEXT"); drift.push(await migration.preparationsSchemaProblems()); await pg.query("ALTER TABLE discovery_lead_preparations DROP COLUMN extra");
  await pg.query("ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_requests_check"); drift.push(await migration.preparationsSchemaProblems());
  await pg.query("ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_requests_check CHECK (ai_requests BETWEEN 0 AND 8)");
  await pg.query("ALTER TABLE discovery_lead_preparations ALTER COLUMN reason TYPE VARCHAR(50)"); drift.push(await migration.preparationsSchemaProblems()); await pg.query("ALTER TABLE discovery_lead_preparations ALTER COLUMN reason TYPE TEXT");
  check("A3 drift is caught (partial index, predicate, extra column, the 8-request check, a type)",
    /uq_lead_preps_active is missing/.test(drift[0].join()) && /uq_lead_preps_active differs/.test(drift[1].join()) && /unexpected column extra/.test(drift[2].join())
    && /lead_preps_requests_check is missing/.test(drift[3].join()) && /reason is character varying, expected text/.test(drift[4].join()) && (await migration.preparationsSchemaProblems()).length === 0, drift);

  // ── B ──
  section(S.B);
  process.env.DISCOVERY_PREPARE = "on"; delete process.env.DISCOVERY_LINKS; state.resetPrepareCheck(); links.resetLinkageCheck();
  const b1 = await state.prepareState();
  const l0 = await lead({ title: "SSC Stenographer Recruitment 2099 – Apply Online", url: "https://portal.example/steno" });
  const b1run = await attempt(() => prepare(l0));
  check("B1 switched on with D2 off: unavailable, D2 named; nothing can be prepared",
    b1.state === "UNAVAILABLE" && /D2 lead linkage is switched off/.test(("problems" in b1 ? b1.problems : []).join()) && !b1run.ok && /unavailable/.test(b1run.ok ? "" : b1run.e.message), b1);
  await linksMigration.installLinks();
  on();
  check("B2 with D2 ready and the table exact: ready", (await state.prepareState()).state === "READY");
  off();
  const offLeads = await listLeads();
  const offRun = await attempt(() => prepare(l0));
  check("B3 switched off: the inbox shows nothing of it and Prepare is refused",
    offLeads.every((l) => l.prepare === undefined && l.preparation === undefined) && !offRun.ok && /not switched on/.test(offRun.ok ? "" : offRun.e.message));
  on();

  // ── C ──
  section(S.C);
  const today = "2099-01-15";
  const get = async (id: string) => (await getLead(id))!;
  const elig = (l: Awaited<ReturnType<typeof get>>, preps: Array<{ state: string; day: string; reasonCode: string | null }> = [], manual = true) =>
    rules.eligibility(l, { today, preparations: preps as never, manual, sourceCount: 1 });
  const nameOnly = await get(await lead({ title: "DHS Madurai Staff Nurse Recruitment 2099", org: null, orgName: "District Health Society, Madurai" }));
  const net = await get(await lead({ title: "NTA UGC NET December 2099 Online Form" }));
  const passed = await get(await lead({ title: "SSC Clerk Online Form 2099 | Last Date : 01/01/2099" }));
  const dup = await get(await lead({ title: "SSC CGL 2099 Online Form", match: "DUPLICATE" }));
  const strong = await get(await lead({ title: "SSC CHSL 2099 Online Form", match: "STRONG" }));
  const cs = [elig(nameOnly), elig(net), elig(passed), elig(dup), elig(strong)].map((e) => (e.ok ? "ok" : e.code));
  check("C1 a name-only organisation is never prepared (it asks for the organisation), nor an eligibility exam, a passed date or a job already in the CMS",
    JSON.stringify(cs) === JSON.stringify(["NEEDS_ORGANISATION", "NOT_A_RECRUITMENT", "LAST_DATE_PASSED", "ALREADY_A_JOB", "ALREADY_A_JOB"]), cs);
  const jobU = (await pg.query<{ id: string }>("INSERT INTO recruitments (slug, organization_id, organization_name, title_text, identity) VALUES ('d3-u', 'ssc', 'SSC', 'SSC JE 2099', $1) RETURNING id", [JSON.stringify({ title: { value: "SSC JE 2099" } })])).rows[0].id;
  const upd = await lead({ kind: "UPDATE", title: "SSC JE 2099 Admit Card", url: "https://portal.example/je-admit" });
  const updNo = elig(await get(upd));
  await sql.transaction(links.confirmByAdminStatements({ leadId: upd, recruitmentId: jobU, kind: "UPDATE_OF", adminId }));
  const updYes = elig(await get(upd));
  check("C2 an update is prepared only into the job its confirmed link names",
    !updNo.ok && updNo.code === "NO_CONFIRMED_JOB" && updYes.ok && updYes.mode === "EXISTING" && "recruitmentId" in updYes && updYes.recruitmentId === jobU, { updNo, updYes });
  const plain = await get(await lead({ title: "SSC MTS Recruitment 2099" }));
  const disc = [{ state: "DISCARDED", day: "2099-01-10", reasonCode: null }];
  const fail = [{ state: "FAILED", day: today, reasonCode: "AI_FAILED" }];
  const c3 = [elig(plain, disc, false), elig(plain, disc, true), elig(plain, fail, true), elig(plain, [{ state: "FAILED", day: "2099-01-14", reasonCode: "AI_FAILED" }], true)].map((e) => (e.ok ? "ok" : e.code));
  check("C3 a discarded preparation is skipped by a batch but may be prepared by hand; a failure today waits for tomorrow", JSON.stringify(c3) === JSON.stringify(["DISCARDED", "ok", "FAILED_TODAY", "ok"]), c3);
  const o1 = await get(await lead({ title: "SSC A 2099 | Last Date : 20/03/2099" })), o2 = await get(await lead({ title: "SSC B 2099 | Last Date : 01/02/2099" })), o3 = await get(await lead({ title: "SSC C 2099", official: true })), o4 = await get(await lead({ title: "SSC D 2099" }));
  const order = rules.priorityOrder([o4, o1, o3, o2], today).map((l) => l.title.slice(0, 5));
  check("C4 order: nearest known last date first, then official links, more portals, oldest", JSON.stringify(order) === JSON.stringify(["SSC B", "SSC A", "SSC C", "SSC D"]), order);

  // ── D ──
  section(S.D);
  const pf = (over: Record<string, unknown> = {}) => policy.policyFetcher({ fetchSourceFn, sleep: async () => {}, gapMs: 0, portalTerms: {}, ...over } as never);
  fetched.length = 0;
  const d1 = await pf().fetchUrl("https://portal.example/job-1");
  check("D1 a portal whose terms are not recorded as reviewed is never fetched", !d1.ok && /site terms are not recorded as reviewed/.test(d1.record.why ?? "") && fetched.length === 0, d1.record);
  WEB["https://portal.example/private/x"] = { type: "text/html", body: "<p>x</p>" };
  WEB["https://ssc.gov.in/a.pdf"] = { type: "application/pdf", body: PDF_SHORT };
  WEB["https://bad.gov.in/robots.txt"] = { error: "The site's security certificate could not be verified (CERT_HAS_EXPIRED), so it was not read." };
  WEB["https://exam.gov.in/notice.pdf"] = { type: "application/pdf", body: PDF_SHORT };
  const d2a = await pf({ portalTerms: TERMS }).fetchUrl("https://portal.example/private/x");
  const d2b = await pf().fetchUrl("https://bad.gov.in/notice.pdf");
  const d2c = await pf().fetchUrl("https://exam.gov.in/notice.pdf");
  check("D2 robots.txt for the exact path refuses; an unreadable robots.txt refuses; none there allows",
    !d2a.ok && /robots\.txt/.test(d2a.record.why ?? "") && !d2b.ok && /robots\.txt could not be read.*CERT_HAS_EXPIRED/.test(d2b.record.why ?? "") && d2c.ok, [d2a.record.why, d2b.record.why, d2c.ok]);
  const redirecting = async (url: string) => (url.endsWith("robots.txt") ? fetchSourceFn(url) : { ok: true as const, finalUrl: "https://elsewhere.example/landing", contentType: "text/html", bytes: Buffer.from("<p>x</p>") });
  const d3a = await pf({ fetchSourceFn: redirecting }).fetchUrl("https://ssc.gov.in/b.pdf");
  const d3b = await policy.policyFetcher({ sleep: async () => {}, gapMs: 0, portalTerms: { "10.0.0.1": { reviewedOn: "test", note: "" } } }).fetchUrl("http://10.0.0.1/jobs");
  check("D3 a redirect to another host is refused; an internal address is refused by the safe fetch",
    !d3a.ok && /redirected to another site/.test(d3a.record.why ?? "") && !d3b.ok && /private|non-public|not public|refused|could not/i.test(d3b.record.why ?? ""), [d3a.record.why, d3b.record.why]);
  const waits: number[] = [];
  let clock = 0;
  const gapper = pf({ portalTerms: TERMS, gapMs: 5000, now: () => clock, sleep: async (ms: number) => { waits.push(ms); clock += ms; } });
  WEB["https://portal.example/g1"] = { type: "text/html", body: "<p>1</p>" }; WEB["https://portal.example/g2"] = { type: "text/html", body: "<p>2</p>" };
  await gapper.fetchUrl("https://portal.example/g1"); await gapper.fetchUrl("https://portal.example/g2");
  check("D4 a gap is kept between two fetches of one host", waits.length >= 1 && waits.every((w) => w > 0 && w <= 5000), waits);

  // ── E ──
  section(S.E);
  const e1 = budget.openBudget({ VERCEL: "1" } as never);
  check("E1 without a trusted counter (Vercel, no Redis) automatic preparation does not run", !e1.ok && e1.code === "UNCERTAIN" && /no shared AI usage counter/.test(e1.why), e1);
  resetBudget();
  const b = (budget.openBudget({} as never) as { budget: import("@/lib/cms/discovery/prepare-budget").Budget }).budget;
  const leadE = await lead({ title: "SSC Budget 2099" });
  const prepE = (await pg.query<{ id: string }>("INSERT INTO discovery_lead_preparations (lead_id, mode, state, prev_status, lease_until, day, created_by) VALUES ($1, 'NEW', 'PREPARING', 'NEW', now() + interval '5 minutes', CURRENT_DATE, $2) RETURNING id", [leadE, adminId])).rows[0].id;
  // Inside a preparation, Smart intake's reservation of each send is reserveSend (strict, atomic on the site's total).
  const attemptOnce = () => budget.reserveSend(b, prepE, "import");
  const twenty = await Promise.all(Array.from({ length: 20 }, () => attemptOnce()));
  const row = (await pg.query<{ ai_requests: number }>("SELECT ai_requests FROM discovery_lead_preparations WHERE id = $1", [prepE])).rows[0];
  const ninth = await attempt(() => pg.query("UPDATE discovery_lead_preparations SET ai_requests = 9 WHERE id = $1", [prepE]));
  const day0 = await b.store.read(b.day);
  check("E2 the per-lead limit of 8 holds under 20 attempts at once, and the database refuses a 9th",
    twenty.filter((x) => x.ok).length === 8 && row.ai_requests === 8 && !ninth.ok && /lead_preps_requests_check/.test(ninth.ok ? "" : ninth.e.message) && day0["d3:requests"] === 8 && day0.total === 8, { ok: twenty.filter((x) => x.ok).length, row, day0 });
  resetBudget();
  await pg.query("UPDATE discovery_lead_preparations SET ai_requests = 0 WHERE id = $1", [prepE]);
  await b.store.increment(b.day, "d3:requests", 119);
  const e3a = await attemptOnce(), e3b = await attemptOnce();
  const day3 = await b.store.read(b.day);
  check("E3 the daily 120 holds; a refused attempt is taken back off every count",
    e3a.ok && !e3b.ok && e3b.code === "BUDGET" && day3["d3:requests"] === 120 && day3.total === 1 && (await pg.query<{ ai_requests: number }>("SELECT ai_requests FROM discovery_lead_preparations WHERE id = $1", [prepE])).rows[0].ai_requests === 1, day3);
  resetBudget();
  await pg.query("UPDATE discovery_lead_preparations SET ai_requests = 0 WHERE id = $1", [prepE]);
  await b.store.increment(b.day, "total", b.cap - 31); await b.store.increment(b.day, "assist", b.cap - 31); // other CMS use today
  const e4a = await attemptOnce(), e4b = await attemptOnce();
  check("E4 the last 30 of the site's cap stay for other CMS use, counting what other features used",
    e4a.ok && !e4b.ok && /last 30 are kept for you/.test(e4b.ok ? "" : e4b.why) && (await b.store.read(b.day)).total === b.cap - 30, { e4a, e4b, total: (await b.store.read(b.day)).total, cap: b.cap });
  const broken = { ...b, store: { increment: async () => { throw new Error("store down"); }, read: async () => { throw new Error("store down"); } } };
  const e5 = await budget.reserveSend(broken as never, prepE, "import");
  check("E5 a counter that fails means no request is sent", !e5.ok && e5.code === "UNCERTAIN", e5);
  resetBudget();
  const e6 = await Promise.all(Array.from({ length: 17 }, () => budget.reserveLead(b, false)));
  check("E6 the daily limit of 15 leads", e6.filter((x) => x.ok).length === 15 && (await b.store.read(b.day))["d3:leads"] === 15);
  resetBudget();
  // E7: other CMS use has taken the site to cap − 40. Thirty D3 sends (over three leads) and twenty manual requests at once.
  await b.store.increment(b.day, "total", b.cap - 40);
  const preps3 = [];
  for (let i = 0; i < 3; i++) {
    const l = await lead({ title: `SSC Mixed ${i} 2099` });
    preps3.push((await pg.query<{ id: string }>("INSERT INTO discovery_lead_preparations (lead_id, mode, state, prev_status, lease_until, day, created_by) VALUES ($1, 'NEW', 'PREPARING', 'NEW', now() + interval '5 minutes', CURRENT_DATE, $2) RETURNING id", [l, adminId])).rows[0].id);
  }
  const mixed = await Promise.all([
    ...Array.from({ length: 30 }, (_, i) => budget.reserveSend(b, preps3[i % 3], "import").then((r) => ({ who: "d3", r }))),
    ...Array.from({ length: 20 }, () => usage.reserveAiRequest("assist", { store: b.store, cap: b.cap }).then((r) => ({ who: "manual", r }))),
  ]);
  const d3ok = mixed.filter((m) => m.who === "d3" && (m.r as { ok: boolean }).ok);
  const manualOk = mixed.filter((m) => m.who === "manual" && (m.r as { allowed: boolean }).allowed);
  const totalE7 = (await b.store.read(b.day)).total;
  console.log(`  (mixed use: site at cap − 40 = ${b.cap - 40}; 30 D3 sends and 20 manual requests at once: ${d3ok.length} D3 and ${manualOk.length} manual allowed; total ${totalE7} of ${b.cap})`);
  check("E7 D3 and manual CMS use at once against one daily cap: D3 never past cap − 30, the total never past the cap",
    d3ok.length <= 10 && d3ok.every((m) => (m.r as { siteTotal: number }).siteTotal <= b.cap - 30) && totalE7 <= b.cap && totalE7 === b.cap - 40 + d3ok.length + manualOk.length,
    { d3: d3ok.length, manual: manualOk.length, total: totalE7, cap: b.cap });
  resetBudget();
  // E7b: room for D3 this time. Site at cap − 50; 30 D3 sends (three fresh leads) and 5 manual at once, then 40 more manual.
  await b.store.increment(b.day, "total", b.cap - 50);
  await pg.query("UPDATE discovery_lead_preparations SET ai_requests = 0 WHERE id = ANY($1::uuid[])", [preps3]);
  const mixed2 = await Promise.all([
    ...Array.from({ length: 30 }, (_, i) => budget.reserveSend(b, preps3[i % 3], "import").then((r) => ({ who: "d3", r }))),
    ...Array.from({ length: 5 }, () => usage.reserveAiRequest("assist", { store: b.store, cap: b.cap }).then((r) => ({ who: "manual", r }))),
  ]);
  const d3ok2 = mixed2.filter((m) => m.who === "d3" && (m.r as { ok: boolean }).ok);
  const afterD3 = (await b.store.read(b.day)).total;
  const later = await Promise.all(Array.from({ length: 40 }, () => usage.reserveAiRequest("assist", { store: b.store, cap: b.cap })));
  const finalTotal = (await b.store.read(b.day)).total;
  console.log(`  (mixed use 2: site at ${b.cap - 50}; 30 D3 + 5 manual at once: ${d3ok2.length} D3 allowed, total ${afterD3}; then 40 manual: ${later.filter((r) => r.allowed).length} allowed, total ${finalTotal} of ${b.cap})`);
  check("E7b with room: D3 is granted up to cap − 30 and no further; manual use then reaches the cap and no further",
    d3ok2.length > 0 && d3ok2.every((m) => (m.r as { siteTotal: number }).siteTotal <= b.cap - 30) && afterD3 <= b.cap - 30 + 5 && finalTotal === b.cap && later.some((r) => !r.allowed),
    { d3: d3ok2.length, afterD3, final: finalTotal });
  resetBudget();
  let baseCalls = 0;
  const g = prep.sendGuard((async () => { baseCalls++; return new Response("{}"); }) as unknown as typeof fetch);
  const blockedSend = await attempt(() => g.fetch("https://example.invalid/ai"));
  g.reserved();
  const allowedSend = await attempt(() => g.fetch("https://example.invalid/ai"));
  const second = await attempt(() => g.fetch("https://example.invalid/ai"));
  check("E8 the send guard: no request leaves without a reservation",
    !blockedSend.ok && allowedSend.ok && !second.ok && baseCalls === 1 && g.blocked() === 2 && g.sent() === 1, { baseCalls, blocked: g.blocked(), sent: g.sent() });
  const failing = { increment: async () => { throw new Error("store down"); }, read: async () => { throw new Error("store down"); } };
  const outside = await usage.reserveAiRequest("assist", { store: failing as never, cap: 150 });
  const inside = await usage.withStrictAiReservation(async () => ({ allowed: false, usedToday: 0, cap: 150 }), () => usage.reserveAiRequest("import", { store: failing as never, cap: 150 }));
  const strictReal = await usage.withStrictAiReservation(async () => { const r = await budget.reserveSend({ ...b, store: failing } as never, prepE, "import"); return { allowed: r.ok, usedToday: 0, cap: 150 }; },
    () => usage.reserveAiRequest("import", { cap: 150 }));
  check("E9 interactive use is unchanged outside a preparation (still allowed when the counter fails); inside one it fails closed",
    outside.allowed === true && inside.allowed === false && strictReal.allowed === false && usage.insideStrictReservation() === false, { outside, inside, strictReal });
  resetBudget();

  // ── F ──
  section(S.F);
  WEB["https://portal.example/ssc-je-2099"] = { type: "text/html", body: page("SSC Junior Engineer 2099", "https://ssc.gov.in/je-2099-notice.pdf") };
  WEB["https://ssc.gov.in/je-2099-notice.pdf"] = { type: "application/pdf", body: PDF_SHORT };
  const leadF = await lead({ title: "SSC Junior Engineer Recruitment 2099 – Apply Online", url: "https://portal.example/ssc-je-2099" });
  const c0 = await counts();
  aiCalls = 0; fetched.length = 0;
  const f1 = await prepare(leadF);
  const fRow = (await prepRows(leadF))[0];
  const imp = f1.state === "READY" ? await service.getImport(f1.importId) : null;
  const meta = (imp?.proposal as { meta?: Record<string, unknown> } | undefined)?.meta ?? {};
  const retr = imp ? (await pg.query<{ declared_kind: string; authenticity: string }>("SELECT r.declared_kind, r.authenticity FROM recruitment_source_retrievals r WHERE r.import_id = $1", [f1.importId])).rows : [];
  check("F1 a lead is prepared: one stored preview, its sources research (the official-looking notice never verified), the lead recorded, its status back",
    f1.state === "READY" && imp?.status === "PREVIEWED" && meta.leadId === leadF && !!meta.prepared && (await statusOf(leadF)) === "NEW"
    && retr.length === 2 && retr.every((r) => r.declared_kind === "RESEARCH" && r.authenticity === "NOT_APPLICABLE")
    && fRow.state === "READY" && (fRow.sources as Array<{ url: string; officialLookingHost: boolean }>).some((s) => s.url === "https://ssc.gov.in/je-2099-notice.pdf" && s.officialLookingHost), { f1, retr, sources: fRow.sources });
  const c1 = await counts();
  const day1 = await (budget.openBudget({} as never) as { budget: import("@/lib/cms/discovery/prepare-budget").Budget }).budget.store.read(b.day);
  console.log(`  (saved fixtures: ${aiCalls} AI requests for one lead with 2 sources; ${fetched.length} fetches: ${fetched.join(", ")})`);
  check("F2 nothing is saved to a job, linked or published, and the AI requests counted equal the attempts sent",
    JSON.stringify(c1) === JSON.stringify(c0) && fRow.ai_requests === aiCalls && day1["d3:requests"] === aiCalls && day1.total === aiCalls && aiCalls <= 8 && aiCalls > 0, { c0, c1, aiCalls, counted: fRow.ai_requests, day: day1 });
  WEB["https://portal.example/ssc-x-2099"] = { type: "text/html", body: page("SSC Retry 2099", null) };
  const leadR = await lead({ title: "SSC Retry Recruitment 2099", url: "https://portal.example/ssc-x-2099" });
  aiCalls = 0; aiMode = "503-once"; failedOnce = false;
  const fR = await prepare(leadR);
  aiMode = "ok";
  const rRow = (await prepRows(leadR))[0];
  check("F3 every actual attempt is counted, a resend included", aiCalls >= 2 && rRow.ai_requests === aiCalls, { aiCalls, counted: rRow.ai_requests, state: fR.state });
  resetBudget();
  WEB["https://portal.example/ssc-quota"] = { type: "text/html", body: page("SSC Quota 2099", null) };
  const leadQ = await lead({ title: "SSC Quota Recruitment 2099", url: "https://portal.example/ssc-quota" });
  aiCalls = 0; aiMode = "429-daily";
  const fQ = await prepare(leadQ);
  aiMode = "ok";
  const qRow = (await prepRows(leadQ))[0];
  const qDay = await (budget.openBudget({} as never) as { budget: import("@/lib/cms/discovery/prepare-budget").Budget }).budget.store.read(b.day);
  check("F3b a request Gemini refused (its daily quota) stays counted: refunds only for requests never sent",
    aiCalls > 0 && qRow.ai_requests === aiCalls && qDay["d3:requests"] === aiCalls && qDay.total === aiCalls && fQ.state === "FAILED", { aiCalls, counted: qRow.ai_requests, day: qDay, state: fQ.state });
  WEB["https://portal.example/ssc-twice"] = { type: "text/html", body: page("SSC Twice 2099", null) };
  const leadT = await lead({ title: "SSC Twice Recruitment 2099", url: "https://portal.example/ssc-twice" });
  const both = await Promise.all([prepare(leadT), prepare(leadT)]);
  check("F4 two preparations of one lead at once: one runs, the other finds it",
    both.filter((x) => x.state === "READY").length === 1 && both.some((x) => x.state === "SKIPPED" && x.code === "ACTIVE") && (await prepRows(leadT)).length === 1, both.map((x) => x.state));
  WEB["https://portal.example/ssc-crash"] = { type: "text/html", body: page("SSC Crash 2099", null) };
  const leadX = await lead({ title: "SSC Crash Recruitment 2099", url: "https://portal.example/ssc-crash", status: "NEEDS_SOURCE" });
  const crash = await attempt(() => prepare(leadX, true, { crashAfterClaim: true }));
  const midStatus = await statusOf(leadX);
  await pg.query("UPDATE discovery_lead_preparations SET lease_until = now() - interval '1 minute' WHERE lead_id = $1", [leadX]);
  const rec = await read.recoverPreparations();
  const xRow = (await prepRows(leadX))[0];
  check("F5 a crash leaves no lead stuck: its lease runs out and the lead gets its status back, with nothing kept",
    !crash.ok && midStatus === "PROCESSING" && rec.interrupted === 1 && xRow.state === "FAILED" && xRow.reason_code === "INTERRUPTED" && xRow.import_id === null && (await statusOf(leadX)) === "NEEDS_SOURCE", { midStatus, rec, xRow });
  WEB["https://portal.example/ssc-long"] = { type: "text/html", body: page("SSC Long 2099", "https://ssc.gov.in/long-notice.pdf") };
  WEB["https://ssc.gov.in/long-notice.pdf"] = { type: "application/pdf", body: PDF_LONG };
  const leadL = await lead({ title: "SSC Long Notice Recruitment 2099", url: "https://portal.example/ssc-long" });
  aiCalls = 0;
  const fL = await prepare(leadL);
  check("F6 a long PDF is left for the admin; nothing is sent", fL.state === "FAILED" && fL.code === "LONG_NOTICE" && aiCalls === 0 && /Smart intake/.test(fL.why), fL);
  resetBudget();
  const bb = (budget.openBudget({} as never) as { budget: import("@/lib/cms/discovery/prepare-budget").Budget }).budget;
  await bb.store.increment(bb.day, "d3:requests", 118);
  WEB["https://portal.example/ssc-budget"] = { type: "text/html", body: page("SSC Budget Out 2099", "https://ssc.gov.in/je-2099-notice.pdf") };
  const leadB2 = await lead({ title: "SSC Budget Out Recruitment 2099", url: "https://portal.example/ssc-budget" });
  aiCalls = 0;
  const fB = await prepare(leadB2);
  const bRow = (await prepRows(leadB2))[0];
  const bImp = bRow?.import_id ? (await pg.query<{ status: string }>("SELECT status FROM recruitment_imports WHERE import_id = $1", [bRow.import_id])).rows[0]?.status : null;
  check("F7 the budget running out mid-reading: nothing half-made is kept",
    fB.state === "FAILED" && fB.code === "BUDGET" && aiCalls === 2 && (bImp === null || bImp === "DISCARDED") && (await bb.store.read(bb.day))["d3:requests"] === 120 && (await statusOf(leadB2)) === "NEW", { fB, aiCalls, bImp });
  resetBudget();
  WEB["https://portal.example/ssc-ai-fail"] = { type: "text/html", body: page("SSC AI Fail 2099", null) };
  const leadA = await lead({ title: "SSC AI Fail Recruitment 2099", url: "https://portal.example/ssc-ai-fail" });
  aiMode = "400";
  const fA = await prepare(leadA);
  aiMode = "ok";
  const aRow = (await prepRows(leadA))[0];
  const aImp = aRow?.import_id ? (await pg.query<{ status: string }>("SELECT status FROM recruitment_imports WHERE import_id = $1", [aRow.import_id])).rows[0]?.status : null;
  check("F8 an AI failure: nothing kept, said why", fA.state === "FAILED" && (fA.code === "AI_FAILED" || fA.code === "NOTHING_READ") && (aImp === null || aImp === "DISCARDED"), { fA, aImp });
  const leadN = await lead({ title: "SSC No Source Recruitment 2099", url: "https://unreviewed-portal.example/job" });
  aiCalls = 0;
  const fN = await prepare(leadN);
  // C1 (28 Nov 2026): a lead whose only address may not be fetched is not prepared at all: no claim, no lead slot.
  check("F9 no fetchable source: said why, nothing sent", fN.state === "SKIPPED" && fN.code === "NO_FETCHABLE_SOURCE" && /not read automatically/.test(fN.why) && aiCalls === 0 && (await prepRows(leadN)).length === 0, fN);
  WEB["https://portal.example/je-admit"] = { type: "text/html", body: page("SSC JE 2099 Admit Card", null) };
  const fU = await prepare(upd);
  const uImp = fU.state === "READY" ? await service.getImport(fU.importId) : null;
  check("F10 an update lead is prepared into its confirmed job", fU.state === "READY" && uImp?.mode === "EXISTING" && uImp.recruitmentId === jobU, { fU });

  // ── G ──
  section(S.G);
  const items = (imp!.proposal as unknown as { items: Array<{ id: string; defaultTicked: boolean }> }).items;
  const saved = await service.applyImportFlow({ importId: (f1 as { importId: string }).importId, adminId, selected: items.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null } as never);
  const gLink = (await pg.query<{ state: string; recruitment_id: string }>("SELECT state, recruitment_id FROM discovery_lead_links WHERE lead_id = $1", [leadF])).rows;
  check("G1 saving a prepared import: the job, its D2 link and the preparation USED in one transaction",
    !!saved.recruitmentId && gLink.length === 1 && gLink[0].state === "CONFIRMED" && gLink[0].recruitment_id === saved.recruitmentId && (await prepRows(leadF))[0].state === "USED" && (await statusOf(leadF)) === "READY_FOR_REVIEW", { gLink });
  const tImport = (await prepRows(leadT)).find((r) => r.state === "READY")!.import_id!;
  await service.discardImport(tImport);
  const tAfter = (await prepRows(leadT))[0];
  check("G2 discarding it: DISCARDED in the same transaction", tAfter.state === "DISCARDED");
  const rImport = (await prepRows(leadR))[0];
  if (rImport.state === "READY") await pg.query("UPDATE recruitment_imports SET status = 'EXPIRED' WHERE import_id = $1", [rImport.import_id]);
  WEB["https://portal.example/ssc-age"] = { type: "text/html", body: page("SSC Age 2099", null) };
  const leadAge = await lead({ title: "SSC Old Preview Recruitment 2099", url: "https://portal.example/ssc-age" });
  const fAge = await prepare(leadAge);
  // Eight days passing: the import guard forbids changing an import's time, so it is set aside for this one step on the test database.
  await pg.query("ALTER TABLE recruitment_imports DISABLE TRIGGER trg_imports_guard");
  if (fAge.state === "READY") await pg.query("UPDATE recruitment_imports SET created_at = now() - interval '8 days' WHERE import_id = $1", [fAge.importId]);
  await pg.query("ALTER TABLE recruitment_imports ENABLE TRIGGER trg_imports_guard");
  const g3 = await read.recoverPreparations();
  check("G3 an expired preview: the preparation follows it, also by age",
    (rImport.state !== "READY" || (await prepRows(leadR))[0].state === "EXPIRED") && fAge.state === "READY" && (await prepRows(leadAge))[0].state === "EXPIRED" && g3.expired >= 1, { g3, r: (await prepRows(leadR))[0].state });
  WEB["https://portal.example/ssc-offsave"] = { type: "text/html", body: page("SSC Off Save 2099", null) };
  const leadO = await lead({ title: "SSC Off Save Recruitment 2099", url: "https://portal.example/ssc-offsave" });
  const fO = await prepare(leadO);
  off();
  if (fO.state === "READY") await service.discardImport(fO.importId);
  const stillReady = (await prepRows(leadO))[0].state;
  on();
  await read.recoverPreparations();
  check("G4 a save or discard made while preparation was off is caught up afterwards", fO.state === "READY" && stillReady === "READY" && (await prepRows(leadO))[0].state === "DISCARDED");

  // ── H ──
  section(S.H);
  WEB["https://portal.example/ssc-card"] = { type: "text/html", body: page("SSC Card 2099", null) };
  const leadC = await lead({ title: "SSC Card Recruitment 2099", url: "https://portal.example/ssc-card" });
  await prepare(leadC);
  const all = await listLeads();
  const html = (id: string) => renderToStaticMarkup(React.createElement(LeadCard, { lead: all.find((l) => l.id === id)!, onAction: () => {} }));
  const ready = html(leadC), can = html(plain.id), cannot = html(nameOnly.id), running = html(leadE);
  check("H1 the lead card: ready opens Smart intake on the preview; otherwise Prepare, or why not",
    /data-lead-prepare="READY"/.test(ready) && /prepared=/.test(ready) && /research until you check the official notice/.test(ready)
    && /data-prepare=/.test(can) && /data-lead-prepare-why="NEEDS_ORGANISATION"/.test(cannot) && /Choose the organisation/.test(cannot) && /data-lead-prepare="PREPARING"/.test(running),
    { ready: /data-lead-prepare="READY"/.test(ready), can: /data-prepare=/.test(can), cannot: /NEEDS_ORGANISATION/.test(cannot), running: /PREPARING/.test(running) });
  const nxt = await prep.nextToPrepare(9);
  const ov = await prep.preparationOverview();
  check("H2 the inbox lists the next leads (at most 5) and today's budget",
    nxt.length <= 5 && nxt.length > 0 && ov.state === "READY" && !!ov.budget && ov.budget.limits.leadsPerDay === 15 && ov.budget.limits.headroom === 30
    && /Stop after this lead/.test(readFileSync(join(process.cwd(), "src/app/admin/cms/discovery/PreparePanel.tsx"), "utf8")), { nxt: nxt.length, ov: ov.state });

  // ── I ──
  section(S.I);
  const histBefore = JSON.stringify((await pg.query("SELECT id, state, history FROM discovery_lead_preparations ORDER BY id")).rows);
  off();
  const offAll = await listLeads();
  const plainP = await service.previewImport({ adminId, apiKey: undefined, fetchFn: aiFetch, fetchSourceFn: async () => ({ ok: false as const, error: "no network" }), mode: "NEW",
    newJob: { organizationId: "d3-roll", organizationName: "D3 Roll", recruitmentYear: 2099, title: "TEST RECORD D3 rollback", govType: "State Govt" },
    sources: [{ declaredKind: "RESEARCH", method: "paste", text: `TEST RECORD D3 2099 — summary prepared by ChatGPT\n${AGE}\n${FEE}`, prepared: true }] } as never);
  const plainItems = (plainP.proposal as unknown as { items: Array<{ id: string; defaultTicked: boolean }> }).items;
  const plainSaved = await service.applyImportFlow({ importId: plainP.importId, adminId, selected: plainItems.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null } as never);
  check("I1 switched off: the CMS as before; the table and its history kept",
    offAll.every((l) => l.prepare === undefined) && !!plainSaved.recruitmentId && JSON.stringify((await pg.query("SELECT id, state, history FROM discovery_lead_preparations ORDER BY id")).rows) === histBefore
    && (await migration.preparationsSchemaProblems()).length === 0);

  delete process.env.DISCOVERY_PREPARE; delete process.env.DISCOVERY_LINKS;
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });
