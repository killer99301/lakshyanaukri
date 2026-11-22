// ═══════════════════════════════════════════════════════════
// Discovery D4: where a day's run keeps its state
// ═══════════════════════════════════════════════════════════
//
// Server only. Redis (the same Upstash store D1's run lock and D3's budget use) on the site; an in-memory stand-in
// only off Vercel (local runs and tests, one process). On Vercel without Redis there is no trusted store, so the
// daily run does not start: it fails closed, as D1 and D3 do.
//
// The operations needed, each atomic in Redis: set-if-absent with an expiry (claims and leases), get, set with an
// expiry, delete, and two that act on a lease only while it is still the caller's: delete-if-owner and
// refresh-if-owner. Those two are one server-side script each (EVAL, atomic in Redis), so a worker whose lease
// expired, and was taken by another, can never delete or extend the newer worker's lease (owner correction,
// 22 Nov 2026). Everything is kept for 45 days.

import { Redis } from "@upstash/redis";

export interface D4Store {
  setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Deletes the key only if it still holds `owner`, atomically. True when it was deleted. */
  deleteIfOwner(key: string, owner: string): Promise<boolean>;
  /** Extends the key's expiry only if it still holds `owner`, atomically. True when it was extended. */
  refreshIfOwner(key: string, owner: string, ttlSeconds: number): Promise<boolean>;
}

/** Compare-and-delete: GET and DEL in one script, so nothing can take the key in between. */
export const DELETE_IF_OWNER = `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end`;
/** Compare-and-extend: GET and EXPIRE in one script. */
export const REFRESH_IF_OWNER = `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("EXPIRE", KEYS[1], ARGV[2]) else return 0 end`;

export const KEEP_SECONDS = 45 * 86_400;

let redis: Redis | null = null;
function redisStore(env: NodeJS.ProcessEnv): D4Store | null {
  const url = env.UPSTASH_REDIS_REST_URL, token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis ??= new Redis({ url, token });
  return redisD4Store(redis);
}
/** The store over an Upstash client (tests pass a stand-in client to check the commands sent). */
export function redisD4Store(c: Pick<Redis, "set" | "get" | "del" | "eval">): D4Store {
  return {
    async setIfAbsent(key, value, ttl) { return (await c.set(key, value, { nx: true, ex: ttl })) === "OK"; },
    async get(key) { const v = await c.get<string>(key); return v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v); },
    async set(key, value, ttl) { await c.set(key, value, { ex: ttl }); },
    async del(key) { await c.del(key); },
    // The client sends strings unchanged (its default serializer), so the stored token and ARGV[1] compare exactly.
    async deleteIfOwner(key, owner) { return Number(await c.eval(DELETE_IF_OWNER, [key], [owner])) === 1; },
    async refreshIfOwner(key, owner, ttl) { return Number(await c.eval(REFRESH_IF_OWNER, [key], [owner, String(ttl)])) === 1; },
  };
}

/** An in-memory store with expiry, for local runs and tests (one process only). */
export function memoryD4Store(now: () => number = () => Date.now()): D4Store & { clear(): void } {
  const m = new Map<string, { v: string; until: number }>();
  const live = (k: string) => { const e = m.get(k); if (e && e.until <= now()) { m.delete(k); return undefined; } return e; };
  return {
    async setIfAbsent(k, v, ttl) { if (live(k)) return false; m.set(k, { v, until: now() + ttl * 1000 }); return true; },
    async get(k) { return live(k)?.v ?? null; },
    async set(k, v, ttl) { m.set(k, { v, until: now() + ttl * 1000 }); },
    async del(k) { m.delete(k); },
    // One synchronous step each: nothing else can run between the check and the change in this process.
    async deleteIfOwner(k, owner) { const e = live(k); if (!e || e.v !== owner) return false; m.delete(k); return true; },
    async refreshIfOwner(k, owner, ttl) { const e = live(k); if (!e || e.v !== owner) return false; e.until = now() + ttl * 1000; return true; },
    clear() { m.clear(); },
  };
}
const localStore = memoryD4Store();

/** The store a daily run may rely on, or why there is none. */
export function trustedD4Store(env: NodeJS.ProcessEnv = process.env): { store: D4Store } | { store: null; why: string } {
  const r = redisStore(env);
  if (r) return { store: r };
  if (env.VERCEL) return { store: null, why: "no shared store (Redis) is configured on this site" };
  return { store: localStore };
}
