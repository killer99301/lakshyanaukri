// ═══════════════════════════════════════════════════════════
// D4: the daily discovery run, in resumable steps (owner-approved, 22 Nov 2026)
//
// Through the real run (d4-run.ts), collector (fixture mode: saved pages), D3 preparation, D2 links, step route,
// admin status route and attention cron on the in-memory database. The store is an in-memory stand-in on a clock the
// test moves; the AI, Telegram and the hand-off to a fresh invocation are counting stand-ins. Nothing is fetched live
// and no message is really sent.
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/d4-daily.test.ts
// ═══════════════════════════════════════════════════════════

import { cpSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NextRequest } from "next/server";
import { boot, check, expectChecks, section, summary } from "./boot";

const S = {
  A: "A: switched off", B: "B: not ready", C: "C: a normal day", D: "D: duplicates", E: "E: acknowledged chaining", F: "F: lost continuation and resume",
  G: "G: crashes and failures", H: "H: the message, once", I: "I: dry run, kill switch, budget, portals", J: "J: security and the attention cron", K: "K: rollback", L: "L: the lease, owned and released atomically",
};
expectChecks(S.A, ["A1 off: nothing runs, nothing is stored, the attention cron is exactly as before"]);
expectChecks(S.B, ["B1 a missing prerequisite: the run is BLOCKED and says why, once; nothing is fetched or prepared"]);
expectChecks(S.C, [
  "C1 collect, plan, prepare (at most 5), message: every step recorded, the run DONE",
  "C2 prepared on schedule under the owner's admin, marked SCHEDULE; nothing saved, linked or published",
]);
expectChecks(S.D, ["D1 a second trigger the same day does nothing more: no step twice, no second message"]);
expectChecks(S.E, ["E1 out of time: the rest is handed to a fresh invocation that acknowledged; it finishes the day; one message"]);
expectChecks(S.F, [
  "F1 an unacknowledged hand-off: INCOMPLETE, said so, no message claimed; a later automatic trigger does not pretend to finish it",
  "F2 the admin resumes it: it finishes, one message, the incomplete stretch recorded",
  "F3 the next day's message reports yesterday's incomplete run",
]);
expectChecks(S.G, [
  "G1 an invocation that dies mid-step holds its lease: a resume is refused until it runs out, then continues without a step done twice",
  "G2 a step that fails is recorded FAILED and the day goes on",
  "G3 the day's step limit or 2-hour window stops an automatic run, which then waits for the admin",
]);
expectChecks(S.H, [
  "H1 the message is claimed once: a step run again finds it sent and sends nothing",
  "H2 a send that may have failed is recorded and never retried",
]);
expectChecks(S.I, [
  "I1 dry run: no preparation, no AI request; the message lists what would be prepared",
  "I2 the kill switch stops the run at the next step; nothing more is sent",
  "I3 today's AI budget used up: the remaining preparations are skipped, said",
  "I4 every portal failing: leads found earlier are still prepared, and the message says no portal was read",
]);
expectChecks(S.J, [
  "J1 the hand-off carries the secret in a header only, never in the address",
  "J2 the step route refuses a wrong secret, and a wrong or stale run token",
  "J3 the attention cron's digest and clean-up are unaffected when the discovery start fails",
]);
expectChecks(S.K, ["K1 switched off again: nothing runs; the days' records and the preparations are kept"]);
expectChecks(S.L, [
  "L1 A's lease expires, B takes the day, A releases: B's lease stays intact",
  "L2 A's late refresh does not extend or overwrite B's lease",
  "L3 ordinary release frees the lease; a repeated release changes nothing; an expired lease is not released",
  "L4 competing workers: exactly one holds the lease at a time",
  "L5 the Redis store sends one atomic compare-and-delete (and compare-and-refresh) script with the lease token",
  "L6 in a real run: a worker that lost its lease mid-run stops, and leaves the newer worker's lease in place",
]);

const LAST = "Last date to apply online: 09.02.2099";
const FEE = "Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100";
const page = (title: string) => `<html><body><h1>${title}</h1><p>${LAST}</p><p>${FEE}</p></body></html>`;

(async () => {
  const { pg, adminId } = await boot();
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  await setImporterEnabled(true);
  await (await import("@/lib/cms/discovery/links-migration")).installLinks();
  await (await import("@/lib/cms/discovery/preparations-migration")).installPreparations();
  const d4 = await import("@/lib/cms/discovery/d4-run");
  const { memoryD4Store } = await import("@/lib/cms/discovery/d4-store");
  const links = await import("@/lib/cms/discovery/links");
  const pstate = await import("@/lib/cms/discovery/prepare-state");
  const usage = await import("@/lib/ai-usage");
  const { MULTI_SOURCE_CONFIGS } = await import("@/intelligence/multi-source/source-config");

  // ── The world: fixture pages for the collector, saved item pages for preparation, stand-ins for AI and Telegram ──
  const RUN = mkdtempSync(join(tmpdir(), "d4-"));
  const emptyDir = join(RUN, "empty"), failDir = join(RUN, "fail"), realDir = join(RUN, "real");
  cpSync(join(process.cwd(), "tests/fixtures/discovery"), realDir, { recursive: true });
  for (const d of [emptyDir, failDir]) cpSync(join(process.cwd(), "tests/fixtures/discovery"), d, { recursive: true });
  writeFileSync(join(emptyDir, "blank.html"), "<html><body><p>Nothing new today.</p></body></html>");
  const enabled = MULTI_SOURCE_CONFIGS.filter((c) => c.enabled);
  writeFileSync(join(emptyDir, "manifest.json"), JSON.stringify({ pages: Object.fromEntries(enabled.map((c) => [c.url, { file: "blank.html", type: "text/html" }])) }));
  writeFileSync(join(failDir, "manifest.json"), JSON.stringify({ pages: {} }));

  let clock = Date.parse("2099-01-10T03:00:00Z");
  const now = () => clock;
  const store = memoryD4Store(now);
  const WEB: Record<string, { type: string; body: string }> = { "https://portal.example/robots.txt": { type: "text/plain", body: "User-agent: *\nAllow: /\n" } };
  const fetchSourceFn = async (url: string) => (WEB[url] ? { ok: true as const, finalUrl: url, contentType: WEB[url].type, bytes: Buffer.from(WEB[url].body) } : { ok: false as const, error: "The site answered HTTP 404" });
  let aiCalls = 0, aiTick = 0;
  const answer = (data: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  const aiFetch = (async (_u: unknown, init?: RequestInit) => {
    aiCalls++; clock += aiTick;
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
    const out: Record<string, unknown> = {};
    if (prompt.includes(LAST)) out.dates = { applicationCloseDate: { value: "2099-02-09", quote: LAST } };
    if (prompt.includes(FEE)) out.feeGeneral = { value: 600, quote: FEE };
    return answer(out);
  }) as unknown as typeof fetch;
  const sent: string[] = [];
  let telegram: "sent" | "failed" = "sent";
  const sendDigest = async (t: string) => { sent.push(t); return telegram; };
  const queue: Array<{ day: string; token: string }> = [];
  let ack = true;
  const handoff = async (h: { day: string; token: string }) => { if (!ack) return false; queue.push(h); return true; };
  const TERMS = { "portal.example": { reviewedOn: "test", note: "test fixture only" } };
  (await import("@/lib/cms/discovery/fetch-policy")).useReviewedPortals(TERMS); // the fixture portal stands as permitted (C1)
  const deps = (over: Record<string, unknown> = {}) => ({
    store, now, handoff, sendDigest, adminUrl: "https://lakshyanaukri.in",
    prepare: { fetchSourceFn, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, portalTerms: TERMS, pace: false, now }, ...over,
  }) as never;
  const run = (trigger: "cron" | "continue" | "resume", over: Record<string, unknown> = {}) => d4.runDay({ trigger, deps: deps(over) });
  const drain = async (over: Record<string, unknown> = {}) => { let n = 0; while (queue.length && n++ < 25) { queue.shift(); await run("continue", over); } };
  const env = (o: { mode?: string; dir?: string; prepare?: boolean } = {}) => {
    process.env.DISCOVERY_SCHEDULE = o.mode ?? "on"; process.env.DISCOVERY_FIXTURES_DIR = o.dir ?? emptyDir;
    process.env.DISCOVERY_LINKS = "on"; if (o.prepare === false) delete process.env.DISCOVERY_PREPARE; else process.env.DISCOVERY_PREPARE = "on";
    links.resetLinkageCheck(); pstate.resetPrepareCheck();
  };
  const nextDay = () => { clock += 86_400_000; usage.resetMemoryUsage(); };
  const indiaDay = () => new Date(clock + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const dmy = (iso: string) => iso.split("-").reverse().join("/");
  let n = 0;
  const lead = async (title: string) => {
    const slug = `d4-${n++}`;
    WEB[`https://portal.example/${slug}`] = { type: "text/html", body: page(title) };
    const id = (await pg.query<{ id: string }>("INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind) VALUES ($1, 'NEW', $2, 'ssc', 'Staff Selection Commission', 'NONE') RETURNING id",
      [`d4:${slug}`, `${title} | Last Date : ${dmy(new Date(clock + 5 * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10))}`])).rows[0].id;
    await pg.query("INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, 'test', 'Test portal', 4, 'https://portal.example/', $2, $3, $4, false)",
      [id, `https://portal.example/${slug}`, `fp-${slug}`, title]);
    return id;
  };
  const counts = async () => (await pg.query<{ r: string; l: string; p: string }>("SELECT (SELECT count(*) FROM recruitments) r, (SELECT count(*) FROM discovery_lead_links WHERE state = 'CONFIRMED') l, (SELECT count(*) FROM recruitment_imports WHERE status = 'APPLIED') p")).rows[0];
  const keys = (k: string) => k.split(":")[0];

  // ── A ──
  section(S.A);
  delete process.env.DISCOVERY_SCHEDULE;
  const a1 = await d4.runDay({ trigger: "cron", deps: deps() });
  check("A1 off: nothing runs, nothing is stored, the attention cron is exactly as before",
    a1.state === "DISABLED" && (await d4.loadRun(store, indiaDay())) === null, a1);

  // ── B ──
  section(S.B);
  env({ prepare: false });
  const b1 = await run("cron");
  const b1again = await run("cron");
  check("B1 a missing prerequisite: the run is BLOCKED and says why, once; nothing is fetched or prepared",
    b1.state === "BLOCKED" && "run" in b1 && /D3 preparation is not ready/.test(b1.run.blocked.join()) && sent.length === 1 && /Did not run today/.test(sent[0])
    && b1again.state === "BLOCKED" && sent.length === 1 && aiCalls === 0, { b1: b1.state, sent: sent.length });

  // ── C ──
  section(S.C);
  nextDay(); env();
  const leadsC = [await lead("SSC Normal One 2099"), await lead("SSC Normal Two 2099"), await lead("SSC Normal Three 2099")];
  const c0 = await counts();
  sent.length = 0; aiCalls = 0;
  const c1 = await run("cron");
  const runC = (await d4.loadRun(store, indiaDay()))!;
  const keysC = runC.steps.map((s) => keys(s.key));
  const preps = (await pg.query<{ lead_id: string; state: string; created_by: string; history: Array<{ origin?: string }> }>("SELECT lead_id, state, created_by, history FROM discovery_lead_preparations WHERE lead_id = ANY($1::uuid[])", [leadsC])).rows;
  check("C1 collect, plan, prepare (at most 5), message: every step recorded, the run DONE",
    c1.state === "DONE" && keysC[0] === "COLLECT" && keysC[1] === "PLAN" && keysC.filter((k) => k === "PREPARE").length === 3 && keysC.at(-1) === "DIGEST" && sent.length === 1 && /Ready for your review/.test(sent[0]) && runC.digest.state === "SENT",
    { state: c1.state, keysC, sent: sent.length });
  check("C2 prepared on schedule under the owner's admin, marked SCHEDULE; nothing saved, linked or published",
    preps.length === 3 && preps.every((p) => p.state === "READY" && p.created_by === adminId && p.history[0]?.origin === "SCHEDULE") && JSON.stringify(await counts()) === JSON.stringify(c0) && /prepared on schedule/.test(sent[0]), { preps: preps.map((p) => p.state) });

  // ── D ──
  section(S.D);
  const d1 = await run("cron"), d1b = await run("continue");
  check("D1 a second trigger the same day does nothing more: no step twice, no second message",
    d1.state === "ALREADY_FINISHED" && d1b.state === "ALREADY_FINISHED" && sent.length === 1 && (await d4.loadRun(store, indiaDay()))!.steps.length === runC.steps.length);

  // ── E ──
  section(S.E);
  nextDay(); env();
  for (let i = 0; i < 4; i++) await lead(`SSC Chain ${i} 2099`);
  sent.length = 0; aiTick = 9_000; queue.length = 0;
  const e1 = await run("cron");
  const handed = e1.state === "HANDED_OFF";
  await drain();
  aiTick = 0;
  const runE = (await d4.loadRun(store, indiaDay()))!;
  check("E1 out of time: the rest is handed to a fresh invocation that acknowledged; it finishes the day; one message",
    handed && runE.status === "DONE" && runE.invocations > 1 && sent.length === 1 && runE.steps.filter((s) => s.key.startsWith("PREPARE:")).length === 4 && new Set(runE.steps.map((s) => s.key)).size === runE.steps.length,
    { first: e1.state, invocations: runE.invocations, sent: sent.length });

  // ── F ──
  section(S.F);
  nextDay(); env();
  for (let i = 0; i < 3; i++) await lead(`SSC Lost ${i} 2099`);
  sent.length = 0; aiTick = 9_000; ack = false;
  const f1 = await run("cron");
  const f1auto = await run("cron");
  const runF = (await d4.loadRun(store, indiaDay()))!;
  check("F1 an unacknowledged hand-off: INCOMPLETE, said so, no message claimed; a later automatic trigger does not pretend to finish it",
    f1.state === "INCOMPLETE" && f1auto.state === "INCOMPLETE" && runF.status === "INCOMPLETE" && /not acknowledged/.test(runF.notes.join()) && sent.length === 0 && (await store.get(`d4:digest:${indiaDay()}`)) === null, { f1: f1.state, notes: runF.notes });
  ack = true; aiTick = 0;
  const f2 = await run("resume");
  await drain();
  const runF2 = (await d4.loadRun(store, indiaDay()))!;
  check("F2 the admin resumes it: it finishes, one message, the incomplete stretch recorded",
    (f2.state === "DONE" || f2.state === "HANDED_OFF") && runF2.status === "DONE" && sent.length === 1 && /resumed by the admin/.test(runF2.notes.join()), { f2: f2.state, notes: runF2.notes });
  // Yesterday's incomplete: a new day after a run that never finished.
  nextDay(); env(); ack = false; aiTick = 9_000;
  for (let i = 0; i < 3; i++) await lead(`SSC Unfinished ${i} 2099`);
  await run("cron");
  nextDay(); env(); ack = true; aiTick = 0; sent.length = 0;
  await run("cron"); await drain();
  check("F3 the next day's message reports yesterday's incomplete run", sent.length === 1 && /Yesterday's run .* did not finish: incomplete/.test(sent[0]), sent[0]?.slice(0, 300));

  // ── G ──
  section(S.G);
  nextDay(); env();
  const gLeads = [await lead("SSC Crash A 2099"), await lead("SSC Crash B 2099")];
  sent.length = 0;
  const g1 = await run("cron", { failStep: (k: string) => (k === `PREPARE:${gLeads[1]}` ? "crash" : null) });
  const busy = await run("resume");
  clock += 121_000;
  const g1r = await run("resume");
  await drain();
  const runG = (await d4.loadRun(store, indiaDay()))!;
  check("G1 an invocation that dies mid-step holds its lease: a resume is refused until it runs out, then continues without a step done twice",
    g1.state === "INCOMPLETE" && busy.state === "BUSY" && (g1r.state === "DONE" || g1r.state === "HANDED_OFF") && runG.status === "DONE" && new Set(runG.steps.map((s) => s.key)).size === runG.steps.length && sent.length === 1,
    { g1: g1.state, busy: busy.state, g1r: g1r.state, status: runG.status });
  nextDay(); env();
  const gf = await lead("SSC Fails 2099");
  await lead("SSC After Fail 2099");
  sent.length = 0;
  await run("cron", { failStep: (k: string) => (k === `PREPARE:${gf}` ? "throw" : null) });
  const runG2 = (await d4.loadRun(store, indiaDay()))!;
  check("G2 a step that fails is recorded FAILED and the day goes on",
    runG2.status === "DONE" && runG2.steps.find((s) => s.key === `PREPARE:${gf}`)?.state === "FAILED" && runG2.steps.some((s) => s.key.startsWith("PREPARE:") && s.state === "DONE") && sent.length === 1);
  nextDay(); env(); aiTick = 9_000; ack = true; queue.length = 0;
  for (let i = 0; i < 3; i++) await lead(`SSC Window ${i} 2099`);
  await run("cron");
  clock += 121 * 60_000; aiTick = 0;
  const g3 = await run("continue");
  const runG3 = (await d4.loadRun(store, indiaDay()))!;
  queue.length = 0;
  check("G3 the day's step limit or 2-hour window stops an automatic run, which then waits for the admin",
    g3.state === "INCOMPLETE" && runG3.status === "INCOMPLETE" && /2-hour window/.test(runG3.notes.join()), { g3: g3.state, notes: runG3.notes });

  // ── H ──
  section(S.H);
  nextDay(); env(); await lead("SSC Message 2099");
  sent.length = 0;
  await run("cron");
  const runH = (await d4.loadRun(store, indiaDay()))!;
  runH.steps = runH.steps.filter((s) => s.key !== "DIGEST"); runH.status = "RUNNING";
  await store.set(`d4:run:${indiaDay()}`, JSON.stringify(runH), 3600);
  await run("resume");
  const runH2 = (await d4.loadRun(store, indiaDay()))!;
  check("H1 the message is claimed once: a step run again finds it sent and sends nothing",
    sent.length === 1 && runH2.steps.find((s) => s.key === "DIGEST")?.state === "SKIPPED" && /already sent/.test(runH2.steps.find((s) => s.key === "DIGEST")?.why ?? ""));
  nextDay(); env(); await lead("SSC Telegram Down 2099");
  sent.length = 0; telegram = "failed";
  await run("cron");
  telegram = "sent";
  const runH3 = (await d4.loadRun(store, indiaDay()))!;
  await run("resume");
  check("H2 a send that may have failed is recorded and never retried",
    sent.length === 1 && runH3.digest.state === "FAILED" && /may or may not have arrived/.test(runH3.digest.why ?? "") && (await store.get(`d4:digest:${indiaDay()}`)) === "failed");

  // ── I ──
  section(S.I);
  nextDay(); env({ mode: "dry" }); await lead("SSC Dry 2099");
  sent.length = 0; aiCalls = 0;
  const i1 = await run("cron");
  const runI = (await d4.loadRun(store, indiaDay()))!;
  check("I1 dry run: no preparation, no AI request; the message lists what would be prepared",
    i1.state === "DONE" && aiCalls === 0 && !runI.steps.some((s) => s.key.startsWith("PREPARE:")) && /dry run/.test(sent[0] ?? "") && /Would prepare \(\d+\)/.test(sent[0] ?? "") && /SSC Dry 2099/.test(sent[0] ?? ""), sent[0]?.slice(0, 300));
  nextDay(); env(); await lead("SSC Stop 2099");
  sent.length = 0;
  await store.set(d4.STOP_KEY, "test", 3600);
  const i2 = await run("cron");
  await store.del(d4.STOP_KEY);
  const i2b = await run("cron");
  check("I2 the kill switch stops the run at the next step; nothing more is sent",
    i2.state === "STOPPED" && i2b.state === "STOPPED" && sent.length === 0 && (await d4.loadRun(store, indiaDay()))!.steps.length === 0);
  nextDay(); env();
  const q = [await lead("SSC Budget A 2099"), await lead("SSC Budget B 2099")];
  sent.length = 0;
  const ub = (await import("@/lib/ai-usage")).trustedUsageStore();
  if (ub.store) await ub.store.increment(usage.usageDay(new Date(clock)), "d3:requests", 120);
  await run("cron");
  const runQ = (await d4.loadRun(store, indiaDay()))!;
  check("I3 today's AI budget used up: the remaining preparations are skipped, said",
    runQ.status === "DONE" && q.every((id) => ["SKIPPED", "FAILED"].includes(runQ.steps.find((s) => s.key === `PREPARE:${id}`)?.state ?? "")) && /budget/.test(runQ.notes.join()) && sent.length === 1, { steps: runQ.steps.map((s) => `${s.key.slice(0, 12)} ${s.state}`), notes: runQ.notes });
  nextDay(); env({ dir: failDir }); await lead("SSC Earlier Lead 2099");
  sent.length = 0;
  await run("cron");
  const runP = (await d4.loadRun(store, indiaDay()))!;
  check("I4 every portal failing: leads found earlier are still prepared, and the message says no portal was read",
    runP.status === "DONE" && runP.steps.some((s) => s.key.startsWith("PREPARE:") && s.state === "DONE") && /No portal could be read today/.test(sent[0] ?? "") && /last seen on a portal/.test(sent[0] ?? ""), sent[0]?.slice(0, 400));

  // ── J ──
  section(S.J);
  process.env.CRON_SECRET = "test-cron-secret-not-real";
  let seenUrl = "", seenAuth = "";
  const fakeFetch = (async (url: string, init?: RequestInit) => { seenUrl = String(url); seenAuth = new Headers(init?.headers).get("authorization") ?? ""; return new Response(JSON.stringify({ accepted: true }), { status: 202 }); }) as unknown as typeof fetch;
  const okHand = await d4.httpHandoff("https://lakshyanaukri.example", process.env, fakeFetch)({ day: "2099-01-01", token: "t" });
  check("J1 the hand-off carries the secret in a header only, never in the address",
    okHand && !seenUrl.includes("test-cron-secret") && seenUrl === "https://lakshyanaukri.example/api/cron/discovery-step" && seenAuth === "Bearer test-cron-secret-not-real");
  const step = await import("@/app/api/cron/discovery-step/route");
  const post = (h: Record<string, string>) => step.POST(new NextRequest("http://localhost/api/cron/discovery-step", { method: "POST", headers: h }));
  const noSecret = await post({ authorization: "Bearer wrong" });
  const badToken = await post({ authorization: "Bearer test-cron-secret-not-real", "x-d4-day": new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), "x-d4-token": "not-the-token" });
  check("J2 the step route refuses a wrong secret, and a wrong or stale run token", noSecret.status === 401 && badToken.status === 409, { noSecret: noSecret.status, badToken: badToken.status });
  const attention = await import("@/app/api/cron/attention/route");
  const res = await attention.GET(new NextRequest("http://127.0.0.1:9/api/cron/attention", { headers: { authorization: "Bearer test-cron-secret-not-real" } }));
  const body = await res.json();
  check("J3 the attention cron's digest and clean-up are unaffected when the discovery start fails",
    res.status === 200 && "sent" in body && "readingsCleanup" in body && "jobsNeedingAttention" in body && body.discovery?.started === false, body);

  // ── K ──
  section(S.K);
  delete process.env.DISCOVERY_SCHEDULE;
  const k1 = await run("cron");
  const kept = (await pg.query<{ n: string }>("SELECT count(*) AS n FROM discovery_lead_preparations")).rows[0].n;
  check("K1 switched off again: nothing runs; the days' records and the preparations are kept",
    k1.state === "DISABLED" && (await d4.loadRun(store, indiaDay())) !== null && Number(kept) > 0);
  void readFileSync;

  // ── L ──
  section(S.L);
  const st = await import("@/lib/cms/discovery/d4-store");
  let lclock = 1_000_000;
  const ls = st.memoryD4Store(() => lclock);
  const LK = "d4:lease:test";
  const aGot = await ls.setIfAbsent(LK, "token-A", 120);
  lclock += 121_000; // A's lease runs out
  const bGot = await ls.setIfAbsent(LK, "token-B", 120);
  const aRelease = await ls.deleteIfOwner(LK, "token-A");
  check("L1 A's lease expires, B takes the day, A releases: B's lease stays intact", aGot && bGot && aRelease === false && (await ls.get(LK)) === "token-B");
  const aRefresh = await ls.refreshIfOwner(LK, "token-A", 120);
  lclock += 119_000;
  check("L2 A's late refresh does not extend or overwrite B's lease", aRefresh === false && (await ls.get(LK)) === "token-B");
  const bRelease = await ls.deleteIfOwner(LK, "token-B");
  const again2 = await ls.deleteIfOwner(LK, "token-B");
  const cGot = await ls.setIfAbsent(LK, "token-C", 120);
  lclock += 121_000;
  const cExpiredRelease = await ls.deleteIfOwner(LK, "token-C");
  check("L3 ordinary release frees the lease; a repeated release changes nothing; an expired lease is not released",
    bRelease === true && again2 === false && cGot === true && cExpiredRelease === false && (await ls.get(LK)) === null);
  const race = await Promise.all(Array.from({ length: 10 }, (_, i) => ls.setIfAbsent(LK, `w${i}`, 120).then((ok) => ({ i, ok }))));
  const winner = race.filter((r) => r.ok);
  const losersRelease = await Promise.all(race.filter((r) => !r.ok).map((r) => ls.deleteIfOwner(LK, `w${r.i}`)));
  check("L4 competing workers: exactly one holds the lease at a time",
    winner.length === 1 && losersRelease.every((x) => x === false) && (await ls.get(LK)) === `w${winner[0].i}`);
  const calls: Array<{ script: string; keys: string[]; args: unknown[] }> = [];
  let evalAnswer = 1;
  const fakeClient = { set: async () => "OK", get: async () => null, del: async () => 1, eval: async (script: string, keys: string[], args: unknown[]) => { calls.push({ script, keys, args }); return evalAnswer; } };
  const rs = st.redisD4Store(fakeClient as never);
  const okDel = await rs.deleteIfOwner(LK, "token-Z");
  evalAnswer = 0;
  const notDel = await rs.deleteIfOwner(LK, "token-Z");
  const notRef = await rs.refreshIfOwner(LK, "token-Z", 120);
  check("L5 the Redis store sends one atomic compare-and-delete (and compare-and-refresh) script with the lease token",
    okDel && !notDel && !notRef && calls.length === 3 && calls[0].script === st.DELETE_IF_OWNER && calls[0].keys[0] === LK && calls[0].args[0] === "token-Z"
    && calls[2].script === st.REFRESH_IF_OWNER && calls[2].args[0] === "token-Z" && calls[2].args[1] === "120"
    && st.DELETE_IF_OWNER.includes('redis.call("GET", KEYS[1]) == ARGV[1]') && st.DELETE_IF_OWNER.includes('redis.call("DEL", KEYS[1])')
    && st.REFRESH_IF_OWNER.includes('redis.call("EXPIRE", KEYS[1], ARGV[2])'), calls);
  // In a real run: while worker A prepares a lead, its lease runs out and worker B takes the day.
  process.env.DISCOVERY_SCHEDULE = "on";
  nextDay(); env(); await lead("SSC Lease Loss 2099"); await lead("SSC Lease Loss Two 2099");
  let stolen = false;
  const stealingAi = (async (u: unknown, init?: RequestInit) => {
    if (!stolen) { stolen = true; clock += 121_000; await store.setIfAbsent(`d4:lease:${indiaDay()}`, "token-B", 120); }
    return aiFetch(u as never, init);
  }) as unknown as typeof fetch;
  sent.length = 0;
  const l6 = await run("cron", { prepare: { fetchSourceFn, aiFetch: stealingAi, apiKey: "test-key", sleep: async () => {}, gapMs: 0, portalTerms: TERMS, pace: false, now } });
  const runL = (await d4.loadRun(store, indiaDay()))!;
  check("L6 in a real run: a worker that lost its lease mid-run stops, and leaves the newer worker's lease in place",
    stolen && /lost its turn/.test(runL.notes.join()) && (await store.get(`d4:lease:${indiaDay()}`)) === "token-B" && sent.length === 0, { l6: l6.state, notes: runL.notes, lease: await store.get(`d4:lease:${indiaDay()}`) });

  for (const k of ["DISCOVERY_SCHEDULE", "DISCOVERY_FIXTURES_DIR", "DISCOVERY_LINKS", "DISCOVERY_PREPARE", "CRON_SECRET"]) delete process.env[k];
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });
