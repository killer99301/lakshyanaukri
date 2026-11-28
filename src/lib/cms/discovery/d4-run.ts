// ═══════════════════════════════════════════════════════════
// Discovery D4: the daily run, in resumable steps (owner-approved, 22 Nov 2026)
// ═══════════════════════════════════════════════════════════
//
// Server only. Once a day the existing attention cron starts it (nothing more is scheduled). The run is a list of
// steps: COLLECT (the portal check, D1), PLAN (the leads to prepare, D3 order), PREPARE:<lead> (one lead each, D3,
// marked SCHEDULE under the owner's admin), DIGEST (one private message). Each step's outcome is stored in the day's
// record (Redis), so a run picks up where it stopped:
//   • one invocation works on a day at a time, holding an expiring lease, extended and released only while it is still
//     its own (atomic compare-and-refresh / compare-and-delete); a crashed one frees itself when its lease runs out,
//     so a duplicate trigger never blocks recovery for long. A step whose outcome is recorded is never started again.
//     A step whose invocation died before recording it MAY run again, and its external actions (an AI request, a
//     fetch) may then repeat: this is not exactly-once. Repeats are bounded by D3's one-active-preparation-per-lead
//     claim (a second preparation of the same lead finds the first) and by the digest's at-most-once claim;
//   • an invocation works within a conservative time budget, then hands the rest to a fresh invocation and WAITS for
//     it to acknowledge (it answers only after checking the day's run and its token, and does the work in its own
//     lifetime, Next's after()). An unacknowledged hand-off is retried, then recorded: the run is INCOMPLETE, shown on
//     the admin status and in the next digest, and can be resumed by the admin. Nothing claims it finished;
//   • the digest is claimed once (set-if-absent) and never sent twice; a send that may have failed is recorded, not
//     retried, so a message is never doubled;
//   • the kill switch (d4:stop), the D3 budget, the step cap (20 invocations) and the 2-hour window stop it.
// It never saves into a job, publishes, posts publicly or confirms a link; every prepared import waits for the owner.

import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { trustedD4Store, KEEP_SECONDS, type D4Store } from "@/lib/cms/discovery/d4-store";
import { buildD4Digest } from "@/lib/cms/discovery/d4-digest";
import { checkPortalsNow, runMode, RunError, type RunSummary } from "@/lib/cms/discovery/run";
import { nextToPrepare, prepareLead, preparationOverview, PrepareError, type PrepareDeps, type PrepareOutcome } from "@/lib/cms/discovery/prepare";
import { prepareState } from "@/lib/cms/discovery/prepare-state";
import { linkage } from "@/lib/cms/discovery/links";
import { listLeads } from "@/lib/cms/discovery/repository";
import { parsePublishers } from "@/lib/cms/publication-policy";
import { adminChatConfigured, sendToAdmin } from "@/lib/telegram";
import { todayInIndia } from "@/lib/cms/importer/discover";

export const D4_LIMITS = {
  preparePerDay: 5,          // owner decision 3 (within D3's 15)
  invocationsPerDay: 20,
  windowMinutes: 120,
  budgetMs: 45_000,          // per invocation: the time in which steps may start (the step route allows 120 s)
  collectNeedsMs: 40_000,
  // A paced preparation (C3, 28 Nov 2026: automatic AI requests at least 6 s apart) takes up to about a minute, so a
  // PREPARE step starts only at the start of an invocation, and runs alone in it.
  prepareNeedsMs: 45_000,
  leaseSeconds: 120,         // longer than one invocation can run, so a live one is never overtaken
  ackTimeoutMs: 8_000,
  ackTries: 2,
} as const;

export type D4Mode = "off" | "dry" | "on";
export const d4Mode = (env: NodeJS.ProcessEnv = process.env): D4Mode => (env.DISCOVERY_SCHEDULE === "on" ? "on" : env.DISCOVERY_SCHEDULE === "dry" ? "dry" : "off");

export type StepKey = "COLLECT" | "PLAN" | `PREPARE:${string}` | "DIGEST";
export interface StepRecord { key: StepKey; state: "DONE" | "FAILED" | "SKIPPED"; at: string; result?: unknown; why?: string }
export interface RunRecord {
  day: string; mode: "dry" | "on"; status: "RUNNING" | "DONE" | "INCOMPLETE" | "STOPPED" | "BLOCKED";
  token: string; createdAt: string; updatedAt: string; invocations: number;
  steps: StepRecord[]; plan: Array<{ id: string; title: string }> | null; blocked: string[]; notes: string[];
  digest: { state: "SENT" | "FAILED" | "SKIPPED" | "NONE"; at?: string; why?: string };
  previous: { day: string; status: string; notes: string[] } | null;
}
export type RunResult =
  | { state: "DISABLED" | "NO_STORE"; why: string }
  | { state: "ALREADY_FINISHED" | "BUSY" | "STOPPED" | "DONE" | "HANDED_OFF" | "INCOMPLETE" | "BLOCKED"; run: RunRecord };

export interface D4Deps {
  env?: NodeJS.ProcessEnv;
  store?: D4Store;
  now?: () => number;
  /** Hand the rest of the run to a fresh invocation; true only when it acknowledged. */
  handoff?: (h: { day: string; token: string }) => Promise<boolean>;
  sendDigest?: (text: string) => Promise<"sent" | "skipped" | "failed">;
  prepare?: PrepareDeps;
  /** Tests: a failure injected into one step, as a crash or an error would be. */
  failStep?: (key: StepKey) => "throw" | "crash" | null;
  adminUrl?: string;
}

const runKey = (day: string) => `d4:run:${day}`;
const leaseKey = (day: string) => `d4:lease:${day}`;
const digestKey = (day: string) => `d4:digest:${day}`;
export const STOP_KEY = "d4:stop";
const yesterdayOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export async function loadRun(store: D4Store, day: string): Promise<RunRecord | null> {
  const v = await store.get(runKey(day));
  return v ? (JSON.parse(v) as RunRecord) : null;
}
async function saveRun(store: D4Store, run: RunRecord, now: number) {
  run.updatedAt = new Date(now).toISOString();
  await store.set(runKey(run.day), JSON.stringify(run), KEEP_SECONDS);
}

/** Why today's run cannot run, if anything (fail closed). */
async function readiness(mode: "dry" | "on", env: NodeJS.ProcessEnv, deps: D4Deps): Promise<string[]> {
  const why: string[] = [];
  const rm = runMode(env);
  if (rm === "off") why.push("portal checks are not enabled (DISCOVERY_LIVE_SCAN)");
  if ((await prepareState(env)).state !== "READY") why.push("D3 preparation is not ready (DISCOVERY_PREPARE, its table)");
  if ((await linkage(env)).state !== "READY") why.push("D2 lead linkage is not ready (DISCOVERY_LINKS, its table)");
  if (mode === "on" && !(await ownerAdmin(env))) why.push("the owner's admin cannot be identified (exactly one admin in CMS_PUBLISHERS)");
  if (!deps.sendDigest && !adminChatConfigured(env)) why.push("the owner's Telegram chat is not configured");
  return why;
}
/** The owner's admin: the one publisher (owner decision 2). None when CMS_PUBLISHERS names none or several. */
async function ownerAdmin(env: NodeJS.ProcessEnv): Promise<string | null> {
  const ids = [...parsePublishers(env.CMS_PUBLISHERS)];
  if (ids.length !== 1) return null;
  const rows = await sql`SELECT id FROM admins WHERE id = ${ids[0]}::uuid`.catch(() => []);
  return rows.length ? String(rows[0].id) : null;
}

/** The step the run is at: COLLECT, PLAN, each planned PREPARE, then DIGEST. Null when all are recorded. */
export function nextStep(run: RunRecord): StepKey | null {
  const done = new Set(run.steps.map((s) => s.key));
  if (run.status === "BLOCKED") return done.has("DIGEST") ? null : "DIGEST";
  for (const k of ["COLLECT", "PLAN"] as const) if (!done.has(k)) return k;
  if (run.mode === "on") for (const p of run.plan ?? []) { const k = `PREPARE:${p.id}` as StepKey; if (!done.has(k)) return k; }
  return done.has("DIGEST") ? null : "DIGEST";
}

/** One invocation's work on today's run. Never throws: the result says what it did. */
export async function runDay(o: { trigger: "cron" | "continue" | "resume"; deps?: D4Deps }): Promise<RunResult> {
  const deps = o.deps ?? {};
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => Date.now());
  const mode = d4Mode(env);
  if (mode === "off") return { state: "DISABLED", why: "the daily run is switched off (DISCOVERY_SCHEDULE)" };
  const trusted = deps.store ? { store: deps.store } : trustedD4Store(env);
  if (!trusted.store) return { state: "NO_STORE", why: "why" in trusted ? trusted.why : "no store" };
  const store = trusted.store;
  const day = todayInIndia(now());
  const started = now();

  // The day's record: made once (set-if-absent), so two triggers agree on one run.
  let run = await loadRun(store, day);
  if (!run) {
    const prev = await loadRun(store, yesterdayOf(day));
    const fresh: RunRecord = {
      day, mode, status: "RUNNING", token: randomUUID(), createdAt: new Date(started).toISOString(), updatedAt: new Date(started).toISOString(),
      invocations: 0, steps: [], plan: null, blocked: [], notes: [], digest: { state: "NONE" },
      previous: prev && prev.status !== "DONE" ? { day: prev.day, status: prev.status, notes: prev.notes } : null,
    };
    const blocked = await readiness(mode, env, deps);
    if (blocked.length) { fresh.status = "BLOCKED"; fresh.blocked = blocked; }
    await store.setIfAbsent(runKey(day), JSON.stringify(fresh), KEEP_SECONDS);
    run = (await loadRun(store, day))!;
  }
  if (run.status === "DONE") return { state: "ALREADY_FINISHED", run };
  if (run.status === "STOPPED") return { state: "STOPPED", run };
  if (await store.get(STOP_KEY)) { run.status = "STOPPED"; run.notes.push("stopped by the kill switch"); await saveRun(store, run, now()); return { state: "STOPPED", run }; }
  if (o.trigger !== "resume") {
    if (run.invocations >= D4_LIMITS.invocationsPerDay || now() - Date.parse(run.createdAt) > D4_LIMITS.windowMinutes * 60_000) {
      if (run.status === "RUNNING") { run.status = "INCOMPLETE"; run.notes.push("the day's step limit or 2-hour window ran out"); await saveRun(store, run, now()); }
      return { state: "INCOMPLETE", run };
    }
    if (run.status === "INCOMPLETE") return { state: "INCOMPLETE", run }; // only the admin resumes an incomplete run
  }

  // One invocation at a time: an expiring lease. A crashed holder frees it when it runs out.
  const lease = randomUUID();
  if (!(await store.setIfAbsent(leaseKey(day), lease, D4_LIMITS.leaseSeconds))) return { state: "BUSY", run };
  if (run.status === "INCOMPLETE" && o.trigger === "resume") { run.status = "RUNNING"; run.notes.push("resumed by the admin"); }
  run.invocations++;
  await saveRun(store, run, now());

  try {
    for (;;) {
      const key = nextStep(run);
      if (!key) { if (run.status === "RUNNING") run.status = "DONE"; break; }
      if (await store.get(STOP_KEY)) { run.status = "STOPPED"; run.notes.push("stopped by the kill switch"); break; }
      const left = D4_LIMITS.budgetMs - (now() - started);
      const needs = key === "COLLECT" ? D4_LIMITS.collectNeedsMs : key.startsWith("PREPARE:") ? D4_LIMITS.prepareNeedsMs : 2_000;
      if (left < needs) break; // the rest goes to a fresh invocation
      const injected = deps.failStep?.(key) ?? null;
      if (injected === "crash") throw new CrashForTest(); // as a function killed mid-step: no record, lease left to expire
      let rec: StepRecord;
      try {
        if (injected === "throw") throw new Error(`injected failure in ${key}`);
        rec = await runStep(key, run, { env, store, deps });
      } catch (e) {
        rec = { key, state: "FAILED", at: new Date(now()).toISOString(), why: e instanceof Error ? e.message.slice(0, 300) : String(e) };
      }
      run.steps.push(rec);
      await saveRun(store, run, now());
      // Still this invocation's lease? Extended atomically; otherwise another holds the day now, and this one stops.
      if (!(await store.refreshIfOwner(leaseKey(day), lease, D4_LIMITS.leaseSeconds))) { run.notes.push("lost its turn (lease) mid-run; stopped"); break; }
    }
  } catch (e) {
    if (e instanceof CrashForTest) return { state: "INCOMPLETE", run };
    run.notes.push(`stopped on an error: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
    run.status = "INCOMPLETE";
  }
  await saveRun(store, run, now());
  // Released only if still this invocation's (compare-and-delete): never another worker's newer lease.
  await store.deleteIfOwner(leaseKey(day), lease);

  if (run.status !== "RUNNING") return { state: run.status === "DONE" ? "DONE" : run.status === "STOPPED" ? "STOPPED" : run.status === "BLOCKED" ? "BLOCKED" : "INCOMPLETE", run };
  // Steps remain: hand them to a fresh invocation, and wait for it to acknowledge.
  const handoff = deps.handoff ?? (() => Promise.resolve(false));
  for (let i = 0; i < D4_LIMITS.ackTries; i++) {
    if (await handoff({ day, token: run.token }).catch(() => false)) return { state: "HANDED_OFF", run };
  }
  run.status = "INCOMPLETE";
  run.notes.push("the next step was not acknowledged; resume it from the admin inbox");
  await saveRun(store, run, now());
  return { state: "INCOMPLETE", run };
}
class CrashForTest extends Error {}

async function runStep(key: StepKey, run: RunRecord, c: { env: NodeJS.ProcessEnv; store: D4Store; deps: D4Deps }): Promise<StepRecord> {
  const at = () => new Date((c.deps.now ?? Date.now)()).toISOString();
  if (key === "COLLECT") {
    try {
      const s: RunSummary = await checkPortalsNow(c.env);
      const sources = s.sources.map((x) => ({ id: x.id, status: x.status, ...(x.error ? { error: x.error.slice(0, 160) } : {}) }));
      if (sources.length && sources.every((x) => x.status !== "OK" && x.status !== "EMPTY")) run.notes.push("no portal could be read: preparing from leads found earlier");
      return { key, state: "DONE", at: at(), result: { newLeads: s.counts.newLeads, sources } };
    } catch (e) {
      if (e instanceof RunError) { run.notes.push(`portal check: ${e.message}`); return { key, state: "FAILED", at: at(), why: e.message }; }
      throw e;
    }
  }
  if (key === "PLAN") {
    const next = await nextToPrepare(D4_LIMITS.preparePerDay, { now: c.deps.now });
    run.plan = run.mode === "on" ? next : [];
    return { key, state: "DONE", at: at(), result: { planned: next.map((n) => n.title) } };
  }
  if (key.startsWith("PREPARE:")) {
    const leadId = key.slice("PREPARE:".length);
    const owner = await ownerAdmin(c.env);
    if (!owner) return { key, state: "SKIPPED", at: at(), why: "the owner's admin cannot be identified" };
    const skipRest = (why: string, note: string) => {
      for (const p of run.plan ?? []) {
        const k = `PREPARE:${p.id}` as StepKey;
        if (k !== key && !run.steps.some((s) => s.key === k)) run.steps.push({ key: k, state: "SKIPPED", at: at(), why });
      }
      run.notes.push(note);
    };
    let out: PrepareOutcome;
    try {
      out = await prepareLead({ leadId, adminId: owner, manual: false, origin: "SCHEDULE", deps: c.deps.prepare });
    } catch (e) {
      // Preparation refused before it started (Smart intake switched off, preparation switched off or unavailable):
      // nothing was fetched, reserved or made. The rest of today's preparations are skipped, said (W1).
      if (!(e instanceof PrepareError)) throw e;
      skipRest(e.message, `preparation stopped for today: ${e.message}`);
      return { key, state: "SKIPPED", at: at(), why: e.message };
    }
    // The budget, or its count, does not allow more today: the rest of today's preparations are skipped, said.
    const stop = (out.state === "SKIPPED" && (out.code === "BUDGET" || out.code === "UNCERTAIN")) || (out.state === "FAILED" && out.code === "BUDGET");
    if (stop) skipRest("today's preparation budget, or its count, does not allow more", "preparation stopped for today: budget");
    // M3: a long notice whose reading carries on (READING) did its share of work today: done for today, more tomorrow.
    return { key, state: out.state === "READY" || out.state === "READING" ? "DONE" : out.state === "FAILED" ? "FAILED" : "SKIPPED", at: at(), result: out };
  }
  // DIGEST: claimed once; never sent twice.
  if (!(await c.store.setIfAbsent(digestKey(run.day), "sending", KEEP_SECONDS))) {
    return { key, state: "SKIPPED", at: at(), why: "the digest was already sent, or is being sent" };
  }
  const text = await digestText(run, c);
  const send = c.deps.sendDigest ?? ((t: string) => sendToAdmin(t, c.env));
  const r = await send(text).catch(() => "failed" as const);
  await c.store.set(digestKey(run.day), r, KEEP_SECONDS);
  run.digest = { state: r === "sent" ? "SENT" : r === "skipped" ? "SKIPPED" : "FAILED", at: at(), ...(r === "failed" ? { why: "Telegram did not confirm it; it may or may not have arrived, so it is not sent again" } : {}) };
  if (r !== "sent") run.notes.push(`digest ${r}: not retried (at most once)`);
  return { key, state: r === "sent" ? "DONE" : r === "skipped" ? "SKIPPED" : "FAILED", at: at(), result: r };
}

async function digestText(run: RunRecord, c: { env: NodeJS.ProcessEnv; deps: D4Deps }): Promise<string> {
  const adminUrl = c.deps.adminUrl ?? "https://lakshyanaukri.in";
  if (run.status === "BLOCKED") return buildD4Digest({ day: run.day, mode: run.mode, status: run.status, blocked: run.blocked, previous: run.previous, adminUrl });
  const collect = run.steps.find((s) => s.key === "COLLECT");
  const res = collect?.state === "DONE" ? (collect.result as { newLeads: number; sources: Array<{ id: string; status: string; error?: string }> }) : null;
  const leads = await listLeads().catch(() => []);
  const byId = new Map(leads.map((l) => [l.id, l]));
  const prepared: Array<{ title: string; reviewUrl: string; lastSeen: string | null }> = [];
  const notPrepared: Array<{ title: string; why: string }> = [];
  for (const s of run.steps.filter((x) => x.key.startsWith("PREPARE:"))) {
    const id = s.key.slice(8), l = byId.get(id), title = l?.title ?? id;
    const out = s.result as PrepareOutcome | undefined;
    if (out?.state === "READY") prepared.push({ title, reviewUrl: `${adminUrl}/admin/cms/import?${new URLSearchParams({ lead: id, prepared: out.importId }).toString()}`, lastSeen: l?.lastSeenAt.slice(0, 10) ?? null });
    else notPrepared.push({ title, why: out && "why" in out ? out.why : s.why ?? s.state.toLowerCase() });
  }
  const ov = await preparationOverview(c.env).catch(() => null);
  const proposals = leads.reduce((n, l) => n + (l.links ?? []).filter((k) => k.state === "PROPOSED").length, 0);
  return buildD4Digest({
    day: run.day, mode: run.mode, status: run.status, previous: run.previous, adminUrl,
    ...(res ? { portals: res.sources, newLeads: res.newLeads } : {}),
    prepared, notPrepared,
    wouldPrepare: run.mode === "dry" ? ((run.steps.find((s) => s.key === "PLAN")?.result as { planned?: string[] } | undefined)?.planned ?? []) : undefined,
    needsOrganisation: leads.filter((l) => l.preparable && !l.preparable.ok && l.preparable.code === "NEEDS_ORGANISATION").length,
    proposals,
    budget: ov?.budget ? { requests: ov.budget.requests, requestsLimit: ov.budget.limits.requestsPerDay, siteTotal: ov.budget.siteTotal, cap: ov.budget.cap, headroom: ov.budget.limits.headroom } : null,
    notes: run.notes,
  });
}

/** What the admin status shows: today's run, yesterday's, and the kill switch. */
export async function scheduleStatus(env: NodeJS.ProcessEnv = process.env, store?: D4Store, now = Date.now()) {
  const mode = d4Mode(env);
  const t = store ? { store } : trustedD4Store(env);
  if (!t.store) return { mode, store: false as const, why: "why" in t ? t.why : "no store" };
  const day = todayInIndia(now);
  return { mode, store: true as const, today: await loadRun(t.store, day), yesterday: await loadRun(t.store, yesterdayOf(day)), stopped: !!(await t.store.get(STOP_KEY)) };
}

/** The acknowledged hand-off: a POST to the step route, the secret in a header only (never the address), awaited. */
export function httpHandoff(origin: string, env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch) {
  return async (h: { day: string; token: string }): Promise<boolean> => {
    const secret = env.CRON_SECRET?.trim();
    if (!secret) return false;
    const res = await fetchFn(`${origin}/api/cron/discovery-step`, {
      method: "POST", headers: { authorization: `Bearer ${secret}`, "x-d4-day": h.day, "x-d4-token": h.token },
      signal: AbortSignal.timeout(D4_LIMITS.ackTimeoutMs),
    });
    const d = (await res.json().catch(() => ({}))) as { accepted?: boolean };
    return res.status === 202 && d.accepted === true;
  };
}
