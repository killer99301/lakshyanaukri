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
}

// ── Per-minute pacing (C3, owner decision 28 Nov 2026) ──
//
// The free Gemini tier allows 15 requests a minute. Every request the site sends is counted in a per-minute window
// shared by all instances (Redis; in memory only off Vercel). A request the admin starts is never held back, only
// counted. An automatic one (D3 preparation) is sent only when at least `autoGapMs` has passed since the previous
// automatic one AND the site sent fewer than perMinute − keepForAdmin requests in the last minute (estimated from this
// minute's count and the previous minute's, weighted by the time left of it): automation takes at most 10 a minute and
// leaves the admin at least 5. An automatic request that would wait longer than maxWaitMs is not sent.
export const AI_PACE = { perMinute: 15, keepForAdmin: 5, autoGapMs: 6_000, maxWaitMs: 30_000 } as const;

interface PaceStore {
  /** 0 when an automatic request may go now (and it is counted); otherwise how many ms to wait before asking again. */
  claimAuto(gapMs: number, autoLimit: number): Promise<number>;
  /** Counts a request the admin started. */
  count(): Promise<void>;
}
const PACE_MINUTE = "ai-pace:minute:";
const PACE_NEXT = "ai-pace:auto-next";
// Redis's own clock, so instances never disagree about the minute or the gap.
const PACE_CLAIM = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local minute = math.floor(now / 60000)
local cur = tonumber(redis.call('GET', KEYS[1] .. minute) or '0')
local prev = tonumber(redis.call('GET', KEYS[1] .. (minute - 1)) or '0')
local est = prev * (1 - (now % 60000) / 60000) + cur
if est + 1 > tonumber(ARGV[2]) then return 2000 end
local nxt = tonumber(redis.call('GET', KEYS[2]) or '0')
if now < nxt then return nxt - now end
redis.call('INCR', KEYS[1] .. minute)
redis.call('PEXPIRE', KEYS[1] .. minute, 180000)
redis.call('SET', KEYS[2], tostring(now + tonumber(ARGV[1])), 'PX', tonumber(ARGV[1]) + 60000)
return 0`;
const PACE_COUNT = `
local t = redis.call('TIME')
local minute = math.floor((tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)) / 60000)
redis.call('INCR', KEYS[1] .. minute)
redis.call('PEXPIRE', KEYS[1] .. minute, 180000)
return 0`;

function redisPace(): PaceStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis ??= new Redis({ url, token });
  const client = redis;
  return {
    async claimAuto(gapMs, autoLimit) { return Number(await client.eval(PACE_CLAIM, [PACE_MINUTE, PACE_NEXT], [String(gapMs), String(autoLimit)])); },
    async count() { await client.eval(PACE_COUNT, [PACE_MINUTE], []); },
  };
}
const paceMemory = { minutes: new Map<number, number>(), next: 0 };
const memoryPace: PaceStore = {
  async claimAuto(gapMs, autoLimit) {
    const now = Date.now();
    const minute = Math.floor(now / 60_000);
    const cur = paceMemory.minutes.get(minute) ?? 0;
    const est = (paceMemory.minutes.get(minute - 1) ?? 0) * (1 - (now % 60_000) / 60_000) + cur;
    if (est + 1 > autoLimit) return 2_000;
    if (now < paceMemory.next) return paceMemory.next - now;
    paceMemory.minutes.set(minute, cur + 1);
    paceMemory.next = now + gapMs;
    return 0;
  },
  async count() {
    const minute = Math.floor(Date.now() / 60_000);
    paceMemory.minutes.set(minute, (paceMemory.minutes.get(minute) ?? 0) + 1);
  },
};
export function resetMemoryPace(): void { paceMemory.minutes.clear(); paceMemory.next = 0; }
let paceOverride: PaceStore | null = null;
/** Tests only: replace the pace store (null restores the default). */
export function usePaceStore(store: PaceStore | null): void { paceOverride = store; }
function paceStore(): PaceStore | null {
  if (paceOverride) return paceOverride;
  return redisPace() ?? (process.env.VERCEL ? null : memoryPace);
}

/**
 * Waits until an automatic request may be sent under the per-minute pace, and counts it; or says why it may not be
 * sent (the pace counter cannot be asked, or the wait would be too long). Fails closed.
 */
export async function paceAutomaticSend(opts: { gapMs?: number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<{ ok: true; waitedMs: number } | { ok: false; why: string }> {
  const store = paceStore();
  if (!store) return { ok: false, why: "No shared AI pace counter is configured on this site, so nothing was sent." };
  const gap = opts.gapMs ?? AI_PACE.autoGapMs;
  const max = opts.maxWaitMs ?? AI_PACE.maxWaitMs;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let waited = 0;
  for (;;) {
    let wait: number;
    try { wait = await store.claimAuto(gap, AI_PACE.perMinute - AI_PACE.keepForAdmin); } catch { return { ok: false, why: "The AI pace counter could not be asked, so nothing was sent." }; }
    if (!Number.isFinite(wait)) return { ok: false, why: "The AI pace counter could not be trusted, so nothing was sent." };
    if (wait <= 0) return { ok: true, waitedMs: waited };
    if (waited + wait > max) return { ok: false, why: `The site is near the AI provider's per-minute limit (${AI_PACE.perMinute} a minute, ${AI_PACE.keepForAdmin} kept for you), so the reading was stopped; it is tried again later.` };
    await sleep(wait);
    waited += wait;
  }
}

/** Counts a request the admin started in the per-minute pace. Never refuses it, never throws. */
async function countInteractiveSend(): Promise<void> {
  try { await paceStore()?.count(); } catch { /* counting is best-effort for the admin's own requests */ }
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
 * Counts one request about to be sent. Refuses it when today's total has
 * already reached the cap; a refused request is not counted.
 */
export async function reserveAiRequest(
  feature: AiFeature,
  opts: { store?: UsageStore; cap?: number; now?: Date } = {},
): Promise<Reservation> {
  const strict = strictContext.getStore();
  if (strict) return strict(feature);
  const cap = opts.cap ?? resolveDailyCap();
  const day = usageDay(opts.now);
  try {
    const store = opts.store ?? defaultStore();
    const total = await store.increment(day, "total", 1);
    if (total > cap) {
      await store.increment(day, "total", -1);
      await store.increment(day, "refused", 1);
      return { allowed: false, usedToday: total - 1, cap };
    }
    await store.increment(day, feature, 1);
    await countInteractiveSend();
    return { allowed: true, usedToday: total, cap };
  } catch (err) {
    console.error("[AI usage] count failed:", err instanceof Error ? err.name : "error");
    await countInteractiveSend();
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
