// ═══════════════════════════════════════════════════════════
// S3 + M3: long official notices read across runs (owner decision, 28 Nov 2026)
//
// M3 through its real functions on the in-memory test database (an isolated, disposable database: nothing else is
// touched), then the preparation flow: a long official notice is read in Smart intake's own reading job, across calls,
// within its own allowance (its estimate plus a margin, at most 20), under the day's budget; READY at the end, or
// NEEDS_REVIEW with the reading kept; a crash resumes the reading; M2 behaves as before. Synthetic PDFs, a stand-in
// fetch and a stand-in AI. No outside network.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/r4-s3-long-notices.test.ts
// ═══════════════════════════════════════════════════════════

/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are read loosely in this test */
import { boot, check, expectChecks, section, summary } from "./boot";
import { makePdf } from "./pdf-fixture";

const S = { M: "M3: the migration", L: "S3: reading long official notices" };
expectChecks(S.M, [
  "M1 on the M2 shape, preparation is ready without long reading; the M3 check reports what is missing",
  "M2 an upgrade that fails part-way changes nothing (one transaction)",
  "M3 the upgrade: exactly the M3 shape; every other table unchanged; long reading on; a re-run changes nothing",
  "M4 the database holds the hard maximum: an allowance over 20, requests over the allowance, READING without a reading job, a second active preparation are refused",
  "M5 rollback is refused while a row needs M3, and otherwise restores exactly M2; the upgrade then runs again",
]);
expectChecks(S.L, [
  "L1 on M2, a long official notice is left for the admin as before (nothing read, no reading job)",
  "L2 on M3, a long official notice starts a reading job: research source, the lead and preparation recorded, allowance from its estimate (not simply 20)",
  "L3 the reading carries on across calls and ends READY: a prepared preview, every AI request counted, within the allowance",
  "L4 two callers at once: one carries the reading on, the other finds it taken",
  "L5 the day's budget running out mid-reading: it waits as READING, and carries on the next day to READY",
  "L6 a crash mid-step: recovery puts it back to READING (nothing lost), and it finishes",
  "L7 the allowance running out: NEEDS_REVIEW, the reading kept for the admin, nothing invented",
  "L8 a notice needing more than 20 requests is left for the admin; its reading job is cancelled; nothing is sent",
  "L9 a long PDF that is not on an official site is not read automatically",
  "L10 saving the prepared preview: the job, its lead link and the preparation USED; nothing published",
]);

const LAST = "Last date to apply online: 09.02.2099";
const FEE = "Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100";
// About 3,600 characters a page (45 lines), so a 30-page notice is read in several batches and a 130-page one needs
// more requests than a lead may use.
const longPdf = (pages: number, tag: string) => makePdf(Array.from({ length: pages }, (_, i) =>
  [`${tag} Official Notice 2099, page ${i + 1}.`, ...(i === 0 ? [LAST, FEE] : []),
    ...Array.from({ length: 45 }, (_, k) => `Line ${k + 1}: eligibility, selection and service conditions for the posts are as follows here.`)].join("\n")));

(async () => {
  const { pg, adminId } = await boot();
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  await setImporterEnabled(true);
  process.env.DISCOVERY_LINKS = "on"; process.env.DISCOVERY_PREPARE = "on";
  const links = await import("@/lib/cms/discovery/links");
  const linksMigration = await import("@/lib/cms/discovery/links-migration");
  const mig = await import("@/lib/cms/discovery/preparations-migration");
  const state = await import("@/lib/cms/discovery/prepare-state");
  const prep = await import("@/lib/cms/discovery/prepare");
  const read = await import("@/lib/cms/discovery/preparations-read");
  const usage = await import("@/lib/ai-usage");
  const service = await import("@/lib/cms/importer/service");
  const { PREPARE_LIMITS } = await import("@/lib/cms/discovery/prepare-rules");
  await linksMigration.installLinks(); await mig.installPreparations();
  const reset = () => { state.resetPrepareCheck(); links.resetLinkageCheck(); };
  const attempt = async <T>(f: () => Promise<T>) => { try { return { ok: true as const, v: await f() }; } catch (e) { return { ok: false as const, e: e as Error }; } };
  const tablesSnapshot = async () => JSON.stringify((await pg.query(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'discovery_lead_preparations' ORDER BY 1, 2`)).rows);

  // ── M ──
  section(S.M);
  reset();
  const st0 = await state.prepareState();
  const m3before = await mig.m3Problems();
  check("M1 on the M2 shape, preparation is ready without long reading; the M3 check reports what is missing",
    st0.state === "READY" && st0.longReading === false && (await mig.preparationsSchemaShape()).shape === "M2" && m3before.some((p) => /import_job_id is missing/.test(p)), { st0, m3before });
  await pg.query("ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_reading_job CHECK (true)"); // in the way: the upgrade's last constraint fails
  const failed = await attempt(() => mig.upgradeToM3());
  const shapeAfterFail = (await mig.preparationsSchemaShape()).shape;
  const cols = (await pg.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'discovery_lead_preparations' AND column_name IN ('import_job_id', 'ai_request_limit')")).rows[0].n;
  await pg.query("ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_reading_job");
  check("M2 an upgrade that fails part-way changes nothing (one transaction)", (!failed.ok || !!failed.v.refused) && cols === 0 && (await mig.preparationsSchemaShape()).shape === "M2", { failed: failed.ok ? failed.v : failed.e.message, shapeAfterFail, cols });
  const others = await tablesSnapshot();
  const up = await mig.upgradeToM3();
  const again = await mig.upgradeToM3();
  reset();
  const st1 = await state.prepareState();
  check("M3 the upgrade: exactly the M3 shape; every other table unchanged; long reading on; a re-run changes nothing",
    up.ran > 0 && up.problems.length === 0 && (await mig.m3Problems()).length === 0 && (await tablesSnapshot()) === others && st1.state === "READY" && st1.longReading === true && again.already && again.ran === 0, { up, again, st1 });
  let n = 0;
  const lead = async (title: string, url: string) => {
    const id = (await pg.query<{ id: string }>(`INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind, status) VALUES ($1, 'NEW', $2, 'ssc', 'Staff Selection Commission', 'NONE', 'NEW') RETURNING id`, [`s3:${n++}`, title])).rows[0].id;
    await pg.query(`INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, 's3', 'Official list (test)', 3, 'https://ssc.gov.in/r4/notices', $2, $3, $4, true)`, [id, url, `s3fp-${n}`, title]);
    return id;
  };
  const leadM = await lead("SSC Constraint Check Recruitment 2099", "https://ssc.gov.in/r4/m.pdf");
  const over20 = await attempt(() => pg.query(`INSERT INTO discovery_lead_preparations (lead_id, mode, state, reason_code, prev_status, day, created_by, ai_request_limit) VALUES ($1, 'NEW', 'FAILED', 'ERROR', 'NEW', CURRENT_DATE, $2, 21)`, [leadM, adminId]));
  const overAllow = await attempt(() => pg.query(`INSERT INTO discovery_lead_preparations (lead_id, mode, state, reason_code, prev_status, day, created_by, ai_request_limit, ai_requests) VALUES ($1, 'NEW', 'FAILED', 'ERROR', 'NEW', CURRENT_DATE, $2, 9, 10)`, [leadM, adminId]));
  const readingNoJob = await attempt(() => pg.query(`INSERT INTO discovery_lead_preparations (lead_id, mode, state, prev_status, day, created_by) VALUES ($1, 'NEW', 'READING', 'NEW', CURRENT_DATE, $2)`, [leadM, adminId]));
  const jobRow = (await pg.query<{ job_id: string }>(`INSERT INTO recruitment_import_jobs (job_id, created_by, mode, sources) VALUES (gen_random_uuid(), $1, 'NEW', '[]'::jsonb) RETURNING job_id`, [adminId])).rows[0].job_id;
  const readingOk = await attempt(() => pg.query(`INSERT INTO discovery_lead_preparations (lead_id, mode, state, prev_status, day, created_by, import_job_id) VALUES ($1, 'NEW', 'READING', 'NEW', CURRENT_DATE, $2, $3)`, [leadM, adminId, jobRow]));
  const secondActive = await attempt(() => pg.query(`INSERT INTO discovery_lead_preparations (lead_id, mode, state, prev_status, lease_until, day, created_by) VALUES ($1, 'NEW', 'PREPARING', 'NEW', now() + interval '1 minute', CURRENT_DATE, $2)`, [leadM, adminId]));
  check("M4 the database holds the hard maximum: an allowance over 20, requests over the allowance, READING without a reading job, a second active preparation are refused",
    !over20.ok && /lead_preps_limit_check/.test(over20.ok ? "" : over20.e.message) && !overAllow.ok && /lead_preps_requests_check/.test(overAllow.ok ? "" : overAllow.e.message)
    && !readingNoJob.ok && /lead_preps_reading_job/.test(readingNoJob.ok ? "" : readingNoJob.e.message) && readingOk.ok && !secondActive.ok && /uq_lead_preps_active/.test(secondActive.ok ? "" : secondActive.e.message),
    { over20: over20.ok, overAllow: overAllow.ok, readingNoJob: readingNoJob.ok, readingOk: readingOk.ok ? "ok" : readingOk.e.message, secondActive: secondActive.ok });
  const refusedRollback = await mig.rollbackM3();
  await pg.query("DELETE FROM discovery_lead_preparations WHERE lead_id = $1", [leadM]);
  await pg.query("DELETE FROM recruitment_import_jobs WHERE job_id = $1", [jobRow]);
  const rolled = await mig.rollbackM3();
  const shapeRolled = (await mig.preparationsSchemaShape()).shape;
  const reUp = await mig.upgradeToM3();
  check("M5 rollback is refused while a row needs M3, and otherwise restores exactly M2; the upgrade then runs again",
    !!refusedRollback.refused && rolled.ran > 0 && rolled.problems.length === 0 && shapeRolled === "M2" && reUp.problems.length === 0 && (await mig.preparationsSchemaShape()).shape === "M3",
    { refusedRollback, rolled, shapeRolled, reUp });

  // ── L ──
  section(S.L);
  const WEB: Record<string, Buffer> = {
    "https://ssc.gov.in/r4/long-a.pdf": longPdf(30, "ALPHA"),
    "https://ssc.gov.in/r4/long-b.pdf": longPdf(30, "BETA"),
    "https://ssc.gov.in/r4/long-c.pdf": longPdf(30, "GAMMA"),
    "https://ssc.gov.in/r4/long-d.pdf": longPdf(30, "DELTA"),
    "https://ssc.gov.in/r4/long-e.pdf": longPdf(30, "EPSILON"),
    "https://ssc.gov.in/r4/huge.pdf": longPdf(130, "HUGE"),
    "https://portal-ok.example/long.pdf": longPdf(30, "PORTAL"),
  };
  const fetched: string[] = [];
  const fetchSourceFn = async (url: string) => {
    fetched.push(url);
    if (url.endsWith("/robots.txt")) return { ok: false as const, error: "The site answered HTTP 404" };
    const b = WEB[url];
    return b ? { ok: true as const, finalUrl: url, contentType: "application/pdf", bytes: b } : { ok: false as const, error: "The site answered HTTP 404" };
  };
  let ai = 0;
  let aiMode: "ok" | "503" = "ok";
  const aiFetch = (async (_u: unknown, init?: RequestInit) => {
    ai++;
    if (aiMode === "503") return new Response("{}", { status: 503 });
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
    const out: Record<string, unknown> = {};
    if (prompt.includes(LAST)) out.dates = { applicationCloseDate: { value: "2099-02-09", quote: LAST } };
    if (prompt.includes(FEE)) out.feeGeneral = { value: 600, quote: FEE };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  const deps = (over: Record<string, unknown> = {}) => ({ fetchSourceFn, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, pace: false, retryBackoffMs: [1, 1], ...over }) as never;
  const prepRow = async (leadId: string) => (await pg.query<{ id: string; state: string; reason_code: string | null; reason: string | null; ai_requests: number; ai_request_limit: number; import_job_id: string | null; import_id: string | null; lease_until: string | null }>(
    "SELECT * FROM discovery_lead_preparations WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 1", [leadId])).rows[0];
  const go = (leadId: string, over: Record<string, unknown> = {}) => prep.prepareLead({ leadId, adminId, manual: true, deps: deps(over) });
  const untilDone = async (leadId: string, max = 12) => { let o; for (let i = 0; i < max; i++) { o = await go(leadId); if (o.state !== "READING") break; } return o!; };

  // L1: M2 behaves as before.
  await mig.rollbackM3(); reset();
  const leadA0 = await lead("SSC Alpha Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-a.pdf");
  ai = 0; usage.resetMemoryUsage();
  const l1 = await go(leadA0);
  const jobs0 = (await pg.query("SELECT count(*)::int AS n FROM recruitment_import_jobs")).rows[0].n;
  check("L1 on M2, a long official notice is left for the admin as before (nothing read, no reading job)", l1.state === "FAILED" && l1.code === "LONG_NOTICE" && ai === 0 && jobs0 === 0, l1);
  await mig.upgradeToM3(); reset();

  // L2/L3: start, then carry on across calls.
  const leadA = await lead("SSC Beta Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-b.pdf");
  ai = 0; usage.resetMemoryUsage();
  const l2 = await go(leadA, { readingStepMs: 0 }); // set up only; nothing read in this call
  const rowA = await prepRow(leadA);
  const job = rowA?.import_job_id ? (await pg.query("SELECT created_by, new_job, sources, estimate, state FROM recruitment_import_jobs WHERE job_id = $1", [rowA.import_job_id])).rows[0] as Record<string, any> : null;
  check("L2 on M3, a long official notice starts a reading job: research source, the lead and preparation recorded, allowance from its estimate (not simply 20)",
    l2.state === "READING" && rowA.state === "READING" && !!job && job.created_by === adminId && job.state === "READING" && job.sources[0].declaredKind === "RESEARCH"
    && job.new_job?._lead?.id === leadA && job.new_job?._prepared?.preparationId === rowA.id && rowA.ai_request_limit === Math.max(8, Number(job.estimate) + 2) && rowA.ai_request_limit < 20 && ai === 0,
    { l2, rowA, job: job && { estimate: job.estimate, state: job.state, kind: job.sources?.[0]?.declaredKind } });
  const l3 = await untilDone(leadA);
  const rowA2 = await prepRow(leadA);
  const imp = rowA2.import_id ? await service.getImport(rowA2.import_id) : null;
  const meta = (imp?.proposal as { meta?: Record<string, any> } | undefined)?.meta ?? {};
  const day = await usage.memoryStore.read(usage.usageDay());
  check("L3 the reading carries on across calls and ends READY: a prepared preview, every AI request counted, within the allowance",
    l3.state === "READY" && rowA2.state === "READY" && imp?.status === "PREVIEWED" && meta.prepared?.preparationId === rowA2.id && meta.leadId === leadA
    && ai > 0 && rowA2.ai_requests === ai && rowA2.ai_requests <= rowA2.ai_request_limit && day["d3:requests"] === ai && day.total === ai,
    { l3: l3.state, row: { state: rowA2.state, used: rowA2.ai_requests, limit: rowA2.ai_request_limit }, ai, day, prepared: meta.prepared });

  // L4: two callers at once.
  const leadB = await lead("SSC Gamma Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-c.pdf");
  await go(leadB, { readingStepMs: 0 });
  const both = await Promise.all([go(leadB, { readingStepMs: 0 }), go(leadB, { readingStepMs: 0 })]);
  check("L4 two callers at once: one carries the reading on, the other finds it taken",
    both.filter((x) => x.state === "SKIPPED" && x.code === "ACTIVE").length === 1 && both.some((x) => x.state === "READING") && (await prepRow(leadB)).state === "READING", both.map((x) => x.state));

  // L5: the day's budget runs out mid-reading, then the next day.
  const leadC = await lead("SSC Delta Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-d.pdf");
  usage.resetMemoryUsage(); ai = 0;
  await go(leadC, { readingStepMs: 0 });
  await usage.memoryStore.increment(usage.usageDay(), "d3:requests", PREPARE_LIMITS.requestsPerDay - 2); // two left today
  const l5a = await go(leadC);
  const rowC = await prepRow(leadC);
  const jobC = (await pg.query("SELECT state, state_note FROM recruitment_import_jobs WHERE job_id = $1", [rowC.import_job_id])).rows[0] as Record<string, any>;
  usage.resetMemoryUsage(); // the next day
  const l5b = await untilDone(leadC);
  check("L5 the day's budget running out mid-reading: it waits as READING, and carries on the next day to READY",
    l5a.state === "READING" && rowC.state === "READING" && rowC.ai_requests === 2 && /allowance|quota/i.test(String(jobC.state_note ?? "")) && l5b.state === "READY" && (await prepRow(leadC)).state === "READY",
    { l5a: l5a.state === "READING" ? l5a.why : l5a, rowC: { state: rowC.state, used: rowC.ai_requests }, jobC, l5b: l5b.state });

  // L6: a crash mid-step.
  const leadD = await lead("SSC Epsilon Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-e.pdf");
  usage.resetMemoryUsage();
  await go(leadD, { readingStepMs: 0 });
  const crash = await attempt(() => go(leadD, { crashAfterClaim: true }));
  const mid = (await prepRow(leadD)).state;
  await pg.query("UPDATE discovery_lead_preparations SET lease_until = now() - interval '1 minute' WHERE lead_id = $1 AND state = 'PREPARING'", [leadD]);
  await read.recoverPreparations();
  const recovered = await prepRow(leadD);
  const l6 = await untilDone(leadD);
  check("L6 a crash mid-step: recovery puts it back to READING (nothing lost), and it finishes",
    !crash.ok && mid === "PREPARING" && recovered.state === "READING" && recovered.import_job_id !== null && l6.state === "READY", { mid, recovered: recovered.state, l6: l6.state });

  // L7: the allowance runs out (every request fails and is resent).
  delete WEB["https://ssc.gov.in/r4/long-a.pdf"]; WEB["https://ssc.gov.in/r4/long-f.pdf"] = longPdf(30, "ZETA");
  const leadE = await lead("SSC Zeta Long Notice Recruitment 2099", "https://ssc.gov.in/r4/long-f.pdf");
  usage.resetMemoryUsage(); ai = 0; aiMode = "503";
  const l7 = await untilDone(leadE);
  aiMode = "ok";
  const rowE = await prepRow(leadE);
  const jobE = (await pg.query("SELECT state FROM recruitment_import_jobs WHERE job_id = $1", [rowE.import_job_id])).rows[0] as Record<string, any> | undefined;
  check("L7 the allowance running out: NEEDS_REVIEW, the reading kept for the admin, nothing invented",
    l7.state === "FAILED" && l7.code === "NEEDS_REVIEW" && rowE.state === "FAILED" && rowE.reason_code === "NEEDS_REVIEW" && rowE.import_id === null && !!jobE && jobE.state !== "CANCELLED"
    && rowE.ai_requests <= rowE.ai_request_limit && /Smart intake/.test(rowE.reason ?? ""), { l7, rowE: { state: rowE.state, code: rowE.reason_code, used: rowE.ai_requests, limit: rowE.ai_request_limit }, jobE });

  // L8: too long for the maximum.
  const leadF = await lead("SSC Huge Notice Recruitment 2099", "https://ssc.gov.in/r4/huge.pdf");
  usage.resetMemoryUsage(); ai = 0;
  const l8 = await go(leadF);
  const jobF = (await pg.query("SELECT state FROM recruitment_import_jobs WHERE new_job->'_lead'->>'id' = $1", [leadF])).rows[0] as Record<string, any> | undefined;
  check("L8 a notice needing more than 20 requests is left for the admin; its reading job is cancelled; nothing is sent",
    l8.state === "FAILED" && l8.code === "LONG_NOTICE" && /more than the 20/.test(l8.why) && ai === 0 && (!jobF || jobF.state === "CANCELLED"), { l8, jobF });

  // L9: a long PDF on a (permitted) portal, not an official site.
  const policy = await import("@/lib/cms/discovery/fetch-policy");
  policy.useReviewedPortals({ "portal-ok.example": { reviewedOn: "test", note: "test only" } });
  const idP = (await pg.query<{ id: string }>(`INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind, status) VALUES ('s3:portal', 'NEW', 'SSC Portal Long Recruitment 2099', 'ssc', 'Staff Selection Commission', 'NONE', 'NEW') RETURNING id`)).rows[0].id;
  await pg.query(`INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, 'p', 'Portal', 5, 'https://portal-ok.example/', 'https://portal-ok.example/long.pdf', 'pfp', 'x', false)`, [idP]);
  ai = 0;
  const l9 = await go(idP, { portalTerms: { "portal-ok.example": {} } });
  policy.useReviewedPortals(null);
  check("L9 a long PDF that is not on an official site is not read automatically", l9.state === "FAILED" && l9.code === "LONG_NOTICE" && ai === 0, l9);

  // L10: save it.
  const items = (imp!.proposal as unknown as { items: Array<{ id: string; defaultTicked: boolean }> }).items;
  const saved = await service.applyImportFlow({ importId: rowA2.import_id!, adminId, selected: items.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null } as never);
  const linkA = (await pg.query("SELECT state, recruitment_id FROM discovery_lead_links WHERE lead_id = $1", [leadA])).rows;
  const job10 = (await pg.query("SELECT draft_state FROM recruitments WHERE id = $1", [saved.recruitmentId])).rows[0] as Record<string, any>;
  const published = (await pg.query("SELECT count(*)::int AS n FROM published_recruitments")).rows[0].n;
  check("L10 saving the prepared preview: the job, its lead link and the preparation USED; nothing published",
    !!saved.recruitmentId && linkA.length === 1 && linkA[0].state === "CONFIRMED" && (await prepRow(leadA)).state === "USED" && job10.draft_state !== "PUBLISHED" && published === 0,
    { linkA, draft: job10.draft_state, published });

  delete process.env.DISCOVERY_LINKS; delete process.env.DISCOVERY_PREPARE;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
