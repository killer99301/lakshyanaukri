// ═══════════════════════════════════════════════════════════
// The morning attention cron, isolated from D4 (owner fix 2, 22 Nov 2026)
//
// Through the real attention route on the in-memory database. A Node module hook watches every module the process
// loads: with D4 switched off, no D4 module may be loaded at all; with it on, D4's code is made to fail to load, and
// the step it calls is made to fail, time out or answer wrongly, and the cron's own work and answer must stand.
// Nothing is fetched live and no message is really sent (the local stack blanks Telegram).
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/attention-d4-isolation.test.ts
// ═══════════════════════════════════════════════════════════

import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { boot, check, expectChecks, section, summary } from "./boot";

// Every D4 module load is recorded; while `poison` is set, loading D4's run module fails, as a broken deploy would.
const D4_MODULE = /[\\/]lib[\\/]cms[\\/]discovery[\\/](d4-run|d4-store|d4-digest|prepare|collector)\.ts/;
const loaded: string[] = [];
let poison = false;
registerHooks({
  load(url, context, next) {
    if (D4_MODULE.test(url)) {
      loaded.push(url.replace(/^.*[\\/]/, ""));
      if (poison && /d4-run\.ts/.test(url)) throw new Error("injected: D4's code failed to load");
    }
    return next(url, context);
  },
});

const S = { A: "A: D4 off", B: "B: D4 on, its code fails to load", C: "C: D4 on, its start fails", D: "D: schedule, authentication, answer" };
const PRE_D4_KEYS = ["jobsNeedingAttention", "liveCount", "readingsCleanup", "sent", "today"];
expectChecks(S.A, [
  "A1 off: the digest and clean-up run, the answer has exactly the keys it had before D4",
  "A2 off: no D4 module is loaded and nothing calls the discovery step",
  "A3 a value other than dry/on (e.g. 'yes', 'ON') is off",
]);
expectChecks(S.B, ["B1 D4's code failing to load leaves the digest, clean-up and status untouched; it says so under 'discovery'"]);
expectChecks(S.C, [
  "C1 the step answering 500 does not change the cron's work or status",
  "C2 the step not answering (a network failure) does not change the cron's work or status",
  "C3 the step being slow is cut off by the acknowledgement timeout",
  "C4 with the step accepting, the cron reports started; the secret goes in a header only",
]);
expectChecks(S.D, [
  "D1 the schedule is unchanged: one cron, /api/cron/attention at 30 2 * * *, vercel.json not modified",
  "D2 authentication unchanged: no secret, a wrong secret, and no CRON_SECRET set are refused before any work or D4 load",
]);

(async () => {
  await boot();
  const before = [...loaded];
  const attention = await import("@/app/api/cron/attention/route");
  const realFetch = globalThis.fetch;
  const calls: Array<{ url: string; auth: string | null }> = [];
  let stepAnswer: (() => Promise<Response>) | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/api/cron/discovery-step")) {
      calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
      if (!stepAnswer) throw new Error("no step answer set");
      const signal = init?.signal;
      return await Promise.race([stepAnswer(), new Promise<Response>((_, rej) => signal?.addEventListener("abort", () => rej(signal.reason)))]);
    }
    return realFetch(input as never, init);
  }) as typeof fetch;

  process.env.CRON_SECRET = "test-cron-secret-not-real";
  const get = (auth: string | null = "Bearer test-cron-secret-not-real") =>
    attention.GET(new NextRequest("http://127.0.0.1:9/api/cron/attention", { headers: auth ? { authorization: auth } : {} }));
  const call = async (auth?: string | null) => { const res = await get(auth); return { status: res.status, body: await res.json() as Record<string, unknown> }; };
  const cronWorkOk = (r: { status: number; body: Record<string, unknown> }) =>
    r.status === 200 && PRE_D4_KEYS.every((k) => k in r.body) && typeof r.body.liveCount === "number" && typeof r.body.today === "string";

  // ── A ──
  section(S.A);
  delete process.env.DISCOVERY_SCHEDULE;
  const a1 = await call();
  check("A1 off: the digest and clean-up run, the answer has exactly the keys it had before D4",
    cronWorkOk(a1) && JSON.stringify(Object.keys(a1.body).sort()) === JSON.stringify(PRE_D4_KEYS), a1);
  check("A2 off: no D4 module is loaded and nothing calls the discovery step",
    before.length === 0 && loaded.length === 0 && calls.length === 0, { before, loaded, calls });
  let a3 = true;
  for (const v of ["yes", "ON", "true", "1", ""]) {
    process.env.DISCOVERY_SCHEDULE = v;
    const r = await call();
    a3 &&= cronWorkOk(r) && !("discovery" in r.body);
  }
  check("A3 a value other than dry/on (e.g. 'yes', 'ON') is off", a3 && loaded.length === 0 && calls.length === 0, { loaded, calls });

  // ── B ──
  section(S.B);
  process.env.DISCOVERY_SCHEDULE = "dry";
  poison = true;
  const b1 = await call();
  poison = false;
  const bDiscovery = b1.body.discovery as { started?: boolean; why?: string } | undefined;
  check("B1 D4's code failing to load leaves the digest, clean-up and status untouched; it says so under 'discovery'",
    cronWorkOk(b1) && bDiscovery?.started === false && /could not be loaded/.test(bDiscovery?.why ?? "") && loaded.includes("d4-run.ts") && calls.length === 0, { b1, loaded, calls });

  // ── C ──
  section(S.C);
  process.env.DISCOVERY_SCHEDULE = "on";
  stepAnswer = async () => new Response(JSON.stringify({ error: "boom" }), { status: 500 });
  const c1 = await call();
  check("C1 the step answering 500 does not change the cron's work or status",
    cronWorkOk(c1) && (c1.body.discovery as { started: boolean }).started === false, c1);
  stepAnswer = async () => { throw new TypeError("fetch failed"); };
  const c2 = await call();
  check("C2 the step not answering (a network failure) does not change the cron's work or status",
    cronWorkOk(c2) && (c2.body.discovery as { started: boolean }).started === false, c2);
  stepAnswer = () => new Promise<Response>(() => {});
  const t0 = Date.now();
  const c3 = await call();
  const waited = Date.now() - t0;
  check("C3 the step being slow is cut off by the acknowledgement timeout",
    cronWorkOk(c3) && (c3.body.discovery as { started: boolean }).started === false && waited >= 7_500 && waited < 20_000, { c3, waited });
  calls.length = 0;
  stepAnswer = async () => new Response(JSON.stringify({ accepted: true }), { status: 202 });
  const c4 = await call();
  check("C4 with the step accepting, the cron reports started; the secret goes in a header only",
    cronWorkOk(c4) && (c4.body.discovery as { started: boolean }).started === true && calls.length === 1
    && !calls[0].url.includes("test-cron-secret") && calls[0].auth === "Bearer test-cron-secret-not-real", { c4, calls });

  // ── D ──
  section(S.D);
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: Array<{ path: string; schedule: string }> };
  const vercelDiff = execFileSync("git", ["diff", "--name-only", "HEAD", "--", "vercel.json"], { encoding: "utf8" }).trim();
  check("D1 the schedule is unchanged: one cron, /api/cron/attention at 30 2 * * *, vercel.json not modified",
    vercel.crons.length === 1 && vercel.crons[0].path === "/api/cron/attention" && vercel.crons[0].schedule === "30 2 * * *" && vercelDiff === "", { crons: vercel.crons, vercelDiff });
  const loadsBefore = loaded.length;
  calls.length = 0;
  const none = await call(null), wrong = await call("Bearer wrong"), lower = await call("bearer test-cron-secret-not-real");
  delete process.env.CRON_SECRET;
  const unset = await call();
  check("D2 authentication unchanged: no secret, a wrong secret, and no CRON_SECRET set are refused before any work or D4 load",
    [none, wrong, lower, unset].every((r) => r.status === 401 && JSON.stringify(r.body) === JSON.stringify({ error: "Unauthorized" })) && calls.length === 0 && loaded.length === loadsBefore,
    { none, wrong, lower, unset });

  delete process.env.DISCOVERY_SCHEDULE;
  globalThis.fetch = realFetch;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
