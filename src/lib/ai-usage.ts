// ═══════════════════════════════════════════════════════════
// AI usage: a daily count per feature, and a daily cap
// ═══════════════════════════════════════════════════════════
//
// Every request the site sends to the AI model passes through reserve()
// first. It counts the request against today's total and refuses it once the
// site's own cap is reached, so the site stops itself well before the
// provider's daily limit would.
//
// Counts live in Redis (the same store the login rate limit uses) and are
// kept for 45 days. Without Redis (local development, tests) they are held
// in memory. Counting must never break an AI request: if the store cannot be
// reached, the request is allowed and simply not counted.
//
// The one exception (D3, 22 Nov 2026): while an automatic preparation runs
// (withStrictAiReservation), every reservation made inside it is handed to the
// preparation's own strict reserver, which counts atomically and refuses
// whenever the count cannot be trusted. Outside a preparation nothing changes.
//
// Server-only.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";

export type AiFeature = "assist" | "update-check" | "job-search" | "import";

export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  assist: "AI Assist",
  "update-check": "Check for updates",
  "job-search": "New jobs search",
  import: "Smart intake",
};

export const DEFAULT_AI_DAILY_CAP = 150;
const KEEP_SECONDS = 45 * 86_400;

/** The site's own daily request cap. AI_DAILY_CAP overrides it; nonsense values fall back. */
export function resolveDailyCap(envValue: string | undefined = process.env.AI_DAILY_CAP): number {
  const n = Number(envValue);
  return Number.isInteger(n) && n >= 1 && n <= 5000 ? n : DEFAULT_AI_DAILY_CAP;
}

/** Calendar day in India, "YYYY-MM-DD": the day the counts are kept under. */
export function usageDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

export interface UsageStore {
  /** Adds `by` to one field of a day's counts and returns the field's new value. */
  increment(day: string, field: string, by: number): Promise<number>;
  read(day: string): Promise<Record<string, number>>;
}

const memory = new Map<string, Record<string, number>>();
export const memoryStore: UsageStore = {
  async increment(day, field, by) {
    const row = memory.get(day) ?? {};
    row[field] = (row[field] ?? 0) + by;
    memory.set(day, row);
    return row[field];
  },
  async read(day) {
    return { ...(memory.get(day) ?? {}) };
  },
};
export function resetMemoryUsage(): void {
  memory.clear();
}

let redis: Redis | null = null;
function redisStore(): UsageStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis ??= new Redis({ url, token });
  const client = redis;
  const key = (day: string) => `ai-usage:${day}`;
  return {
    async increment(day, field, by) {
      const value = await client.hincrby(key(day), field, by);
      await client.expire(key(day), KEEP_SECONDS);
      return value;
    },
    async read(day) {
      const row = (await client.hgetall<Record<string, string | number>>(key(day))) ?? {};
      return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v) || 0]));
    },
  };
}

const defaultStore = (): UsageStore => redisStore() ?? memoryStore;

/**
 * The counter automation may rely on (D3), or why there is none. Redis when configured; in-process memory only off
 * Vercel (a local run, one process). On Vercel without Redis each instance would count alone, so automatic
 * preparation must not run: unlike a request the admin starts, it fails closed.
 */
export function trustedUsageStore(env: NodeJS.ProcessEnv = process.env): { store: UsageStore } | { store: null; why: string } {
  const r = redisStore();
  if (r) return { store: r };
  if (env.VERCEL) return { store: null, why: "no shared AI usage counter is configured on this site" };
  return { store: memoryStore };
}

export interface Reservation {
  allowed: boolean;
  /** Requests counted today, including this one when it was allowed. */
  usedToday: number;
  cap: number;
  /** Why it was refused, when not by the daily cap (the per-minute ceiling, S4). */
  why?: string;
}

// ── Per-minute ceiling (C3, owner decision 28 Nov 2026; S4, owner decision 28 Nov 2026: one hard ceiling) ──
//
// The free Gemini tier allows 15 requests a minute. EVERY request the site sends to the model (the admin's and
// automatic ones, first sends and resends) first takes a place in one log of request times shared by all instances
// (a Redis sorted set, read and written in one atomic script on Redis's own clock). A place is given only while fewer
// than perMinute requests were placed in the last windowMs (a rolling minute, with a one-second margin):
//   - an admin request may use up to perMinute (15); when the minute is full it waits for the earliest free place,
//     at most adminMaxWaitMs, and is otherwise refused ("try again in a minute"), so a server function is never held
//     open long;
//   - an automatic one (D3 preparation) only while fewer than perMinute − keepForAdmin (10) were placed, and at least
//     autoGapMs after the previous automatic one; it waits at most autoMaxWaitMs.
// Without a shared log the site fails safe: on Vercel without Redis, or when Redis cannot be asked, nothing is sent.
// A local copy without Redis is one developer's: it is not paced (tests install the in-memory log to test pacing).
export const AI_PACE = { perMinute: 15, keepForAdmin: 5, windowMs: 61_000, autoGapMs: 6_000, autoMaxWaitMs: 30_000, adminMaxWaitMs: 20_000 } as const;

export interface PaceStore {
  /** 0 when the request may go now (its place is taken); otherwise how many ms until a place may be free. */
  claim(kind: "auto" | "admin", limit: number, gapMs: number, windowMs: number): Promise<number>;
}
const PACE_LOG = "ai-pace:log";
const PACE_NEXT = "ai-pace:auto-next";
const PACE_CLAIM = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local win = tonumber(ARGV[4])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - win)
local n = redis.call('ZCARD', KEYS[1])
local limit = tonumber(ARGV[2])
if n >= limit then
  local e = redis.call('ZRANGE', KEYS[1], n - limit, n - limit, 'WITHSCORES')
  local w = tonumber(e[2]) + win - now + 1
  if w < 1 then w = 1 end
  return w
end
if ARGV[1] == 'auto' then
  local nxt = tonumber(redis.call('GET', KEYS[2]) or '0')
  if now < nxt then return nxt - now end
  redis.call('SET', KEYS[2], tostring(now + tonumber(ARGV[3])), 'PX', tonumber(ARGV[3]) + win)
end
redis.call('ZADD', KEYS[1], now, tostring(now) .. ':' .. ARGV[5])
redis.call('PEXPIRE', KEYS[1], win * 2)
return 0`;

function redisPace(): PaceStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis ??= new Redis({ url, token });
  const client = redis;
  return {
    async claim(kind, limit, gapMs, windowMs) {
      return Number(await client.eval(PACE_CLAIM, [PACE_LOG, PACE_NEXT], [kind, String(limit), String(gapMs), String(windowMs), randomUUID()]));
    },
  };
}
const paceMemory = { log: [] as number[], next: 0 };
/** The same rules in this process only: for tests (usePaceStore), never a substitute for the shared log. */
export const memoryPaceStore: PaceStore = {
  async claim(kind, limit, gapMs, windowMs) {
    const now = Date.now();
    paceMemory.log = paceMemory.log.filter((t) => t > now - windowMs).sort((a, b) => a - b);
    const n = paceMemory.log.length;
    if (n >= limit) return Math.max(1, paceMemory.log[n - limit] + windowMs - now + 1);
    if (kind === "auto") {
      if (now < paceMemory.next) return paceMemory.next - now;
      paceMemory.next = now + gapMs;
    }
    paceMemory.log.push(now);
    return 0;
  },
};
export function resetMemoryPace(): void { paceMemory.log = []; paceMemory.next = 0; }
const unpaced: PaceStore = { async claim() { return 0; } };
let paceOverride: PaceStore | null = null;
/** Tests only: replace the pace store (null restores the default). */
export function usePaceStore(store: PaceStore | null): void { paceOverride = store; }
function paceStore(): PaceStore | null {
  if (paceOverride) return paceOverride;
  return redisPace() ?? (process.env.VERCEL ? null : unpaced);
}

type Paced = { ok: true; waitedMs: number } | { ok: false; why: string };
async function takePlace(kind: "auto" | "admin", opts: { gapMs?: number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void> }): Promise<Paced> {
  const store = paceStore();
  if (!store) return { ok: false, why: "No shared AI pace counter is configured on this site, so nothing was sent." };
  const limit = kind === "auto" ? AI_PACE.perMinute - AI_PACE.keepForAdmin : AI_PACE.perMinute;
  const gap = opts.gapMs ?? AI_PACE.autoGapMs;
  const max = opts.maxWaitMs ?? (kind === "auto" ? AI_PACE.autoMaxWaitMs : AI_PACE.adminMaxWaitMs);
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let waited = 0;
  for (;;) {
    let wait: number;
    try { wait = await store.claim(kind, limit, gap, AI_PACE.windowMs); } catch { return { ok: false, why: "The AI pace counter could not be asked, so nothing was sent." }; }
    if (!Number.isFinite(wait)) return { ok: false, why: "The AI pace counter could not be trusted, so nothing was sent." };
    if (wait <= 0) return { ok: true, waitedMs: waited };
    if (waited + wait > max) {
      return { ok: false, why: kind === "auto"
        ? `The site is near the AI provider's per-minute limit (${AI_PACE.perMinute} a minute, ${AI_PACE.keepForAdmin} kept for you), so the reading was stopped; it is tried again later.`
        : `The AI is at its limit of ${AI_PACE.perMinute} requests a minute. Try again in a minute.` };
    }
    await sleep(wait);
    waited += wait;
  }
}

/** An automatic request's place under the per-minute ceiling (waits within its limit, or says why not). Fails closed. */
export function paceAutomaticSend(opts: { gapMs?: number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<Paced> {
  return takePlace("auto", opts);
}
/** An admin request's place under the same ceiling (S4): it waits briefly when the minute is full, or is refused. */
export function paceAdminSend(opts: { maxWaitMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<Paced> {
  return takePlace("admin", opts);
}

// ── Automatic preparation (D3): strict, fail-closed reservations ──
type StrictReserver = (feature: AiFeature) => Promise<Reservation>;
const strictContext = new AsyncLocalStorage<StrictReserver>();
/**
 * Runs `fn` with every AI reservation made inside it (first sends and resends alike: they all come through
 * reserveAiRequest) decided by `reserver` instead of the default. Used only by automatic preparation, whose reserver
 * counts the site's total atomically and fails closed. Interactive use never runs inside it.
 */
export function withStrictAiReservation<T>(reserver: StrictReserver, fn: () => Promise<T>): Promise<T> {
  return strictContext.run(reserver, fn);
}
/** Whether the current request runs inside an automatic preparation (tests, and the send guard). */
export const insideStrictReservation = () => strictContext.getStore() !== undefined;

/**
 * Counts one request about to be sent. Refuses it when the per-minute ceiling has no place for it within a short
 * wait (S4: the admin's requests too; `why` says so), or when today's total has already reached the cap; a request
 * refused by the daily cap is not counted. A daily count that cannot be made does not stop the admin's request.
 */
export async function reserveAiRequest(
  feature: AiFeature,
  opts: { store?: UsageStore; cap?: number; now?: Date; pace?: { maxWaitMs?: number; sleep?: (ms: number) => Promise<void> } } = {},
): Promise<Reservation> {
  const strict = strictContext.getStore();
  if (strict) return strict(feature);
  const cap = opts.cap ?? resolveDailyCap();
  const day = usageDay(opts.now);
  // Only when there is a pace log to ask (a local copy without Redis is not paced, and is not delayed by asking).
  if (paceStore() !== unpaced) {
    const paced = await paceAdminSend(opts.pace ?? {});
    if (!paced.ok) return { allowed: false, usedToday: 0, cap, why: paced.why };
  }
  try {
    const store = opts.store ?? defaultStore();
    const total = await store.increment(day, "total", 1);
    if (total > cap) {
      await store.increment(day, "total", -1);
      await store.increment(day, "refused", 1);
      return { allowed: false, usedToday: total - 1, cap };
    }
    await store.increment(day, feature, 1);
    return { allowed: true, usedToday: total, cap };
  } catch (err) {
    console.error("[AI usage] count failed:", err instanceof Error ? err.name : "error");
    return { allowed: true, usedToday: 0, cap };
  }
}

/** Notes that a counted request came back refused or unreadable. Never throws. */
export async function recordAiFailure(feature: AiFeature, opts: { store?: UsageStore; now?: Date } = {}): Promise<void> {
  try {
    await (opts.store ?? defaultStore()).increment(usageDay(opts.now), `${feature}:failed`, 1);
  } catch {
    // Counting is best-effort.
  }
}

export interface UsageDay {
  day: string;
  total: number;
  failed: number;
  refused: number;
  byFeature: Record<AiFeature, number>;
}

export const capReachedMessage = (cap: number) =>
  `Today’s AI limit for the site (${cap} requests) has been reached. It resets at midnight.`;

/** The last `days` days, today first. */
export async function readAiUsage(days = 7, opts: { store?: UsageStore; now?: Date } = {}): Promise<UsageDay[]> {
  const store = opts.store ?? defaultStore();
  const now = opts.now ?? new Date();
  const features = Object.keys(AI_FEATURE_LABELS) as AiFeature[];
  const out: UsageDay[] = [];
  for (let i = 0; i < days; i++) {
    const day = usageDay(new Date(now.getTime() - i * 86_400_000));
    const row = await store.read(day).catch(() => ({} as Record<string, number>));
    out.push({
      day,
      total: row.total ?? 0,
      refused: row.refused ?? 0,
      failed: features.reduce((n, f) => n + (row[`${f}:failed`] ?? 0), 0),
      byFeature: Object.fromEntries(features.map((f) => [f, row[f] ?? 0])) as Record<AiFeature, number>,
    });
  }
  return out;
}
