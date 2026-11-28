// ═══════════════════════════════════════════════════════════
// Discovery D3: the free-tier budget, counted per actual AI attempt
// ═══════════════════════════════════════════════════════════
//
// Server only. Owner decision 2 (22 Nov 2026): at most 15 leads attempted and 120 AI requests a day (India), at most
// 8 per lead, and the site's last 30 requests never used by preparation. Owner correction (22 Nov 2026): the site-wide
// reservation must itself be atomic and fail closed.
//
// While a preparation runs, every AI reservation (first sends and resends alike, which all come through
// reserveAiRequest) is made by reserveSend() here (ai-usage.ts withStrictAiReservation), BEFORE the request is sent:
//   1. the lead's own count, in its preparation row (one row, locked by the update; the database also holds the 8);
//   2. today's preparation requests, an atomic counter in the usage store (Redis HINCRBY), at most 120;
//   3. the site's total for today, the SAME atomic counter interactive use reserves against, incremented here and
//      refused above the cap minus 30: what other CMS features use counts, and they keep the last 30;
//   4. the feature's own count, for the usage page.
// A reservation is refunded only when this call refuses it, i.e. the request demonstrably was not sent. A request that
// was sent stays counted whatever Gemini answered (a refusal, a 429, an error). If the store cannot be read or written,
// or answers anything but a number, the request is refused and preparation stops (fail closed).
//
// Interactive use is unchanged: outside a preparation, reserveAiRequest behaves exactly as before.

import { sql } from "@/lib/db";
import { resolveDailyCap, trustedUsageStore, usageDay, type UsageStore } from "@/lib/ai-usage";
import { PREPARE_LIMITS } from "@/lib/cms/discovery/prepare-rules";

/** `leadLimitFromRow` (M3): the lead's allowance is its row's ai_request_limit (8, or up to 20 for a long official notice). */
export interface Budget { store: UsageStore; cap: number; day: string; leadLimitFromRow?: boolean }
export type Refusal = { ok: false; code: "BUDGET" | "UNCERTAIN" | "LEAD_LIMIT"; why: string };

/** The budget's counters for today, or why automatic preparation cannot run (fails closed). */
export function openBudget(env: NodeJS.ProcessEnv = process.env, now = new Date()): { ok: true; budget: Budget } | Refusal {
  const t = trustedUsageStore(env);
  if (!t.store) return { ok: false, code: "UNCERTAIN", why: `Automatic preparation is off: ${"why" in t ? t.why : "no counter"}.` };
  const cap = resolveDailyCap(env.AI_DAILY_CAP);
  if (cap - PREPARE_LIMITS.headroom <= 0) return { ok: false, code: "BUDGET", why: "The site's daily AI cap leaves no room for preparation." };
  return { ok: true, budget: { store: t.store, cap, day: usageDay(now) } };
}

/** Today's counts, for the inbox. */
export async function budgetToday(b: Budget): Promise<{ leads: number; requests: number; siteTotal: number; cap: number; limits: typeof PREPARE_LIMITS }> {
  const row = await b.store.read(b.day);
  return { leads: row["d3:leads"] ?? 0, requests: row["d3:requests"] ?? 0, siteTotal: row.total ?? 0, cap: b.cap, limits: PREPARE_LIMITS };
}

/** One more lead attempted today (a lead already attempted today is not counted again). */
export async function reserveLead(b: Budget, alreadyToday: boolean): Promise<{ ok: true; counted: boolean } | Refusal> {
  if (alreadyToday) return { ok: true, counted: false };
  try {
    const n = await b.store.increment(b.day, "d3:leads", 1);
    if (n > PREPARE_LIMITS.leadsPerDay) {
      await b.store.increment(b.day, "d3:leads", -1);
      return { ok: false, code: "BUDGET", why: `Today's ${PREPARE_LIMITS.leadsPerDay} prepared leads are used up; more tomorrow.` };
    }
    return { ok: true, counted: true };
  } catch {
    return { ok: false, code: "UNCERTAIN", why: "The AI usage counter could not be read, so nothing was prepared." };
  }
}
export async function releaseLead(b: Budget): Promise<void> {
  await b.store.increment(b.day, "d3:leads", -1).catch(() => undefined);
}

/**
 * Reserve one AI request a running preparation is about to send, or refuse it (then nothing was counted anywhere).
 * Called by reserveAiRequest inside withStrictAiReservation, before every send, resends included.
 */
export async function reserveSend(b: Budget, preparationId: string, feature: string): Promise<{ ok: true; siteTotal: number } | Refusal> {
  const done: Array<() => Promise<unknown>> = [];
  const refund = async () => { for (const u of done.reverse()) await u().catch(() => undefined); };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  try {
    const rows = b.leadLimitFromRow
      ? await sql`
        UPDATE discovery_lead_preparations SET ai_requests = ai_requests + 1, updated_at = now()
        WHERE id = ${preparationId}::uuid AND state = 'PREPARING' AND lease_until > now() AND ai_requests < ai_request_limit
        RETURNING ai_requests`
      : await sql`
        UPDATE discovery_lead_preparations SET ai_requests = ai_requests + 1, updated_at = now()
        WHERE id = ${preparationId}::uuid AND state = 'PREPARING' AND lease_until > now() AND ai_requests < ${PREPARE_LIMITS.requestsPerLead}
        RETURNING ai_requests`;
    if (!rows.length) return { ok: false, code: "LEAD_LIMIT", why: "This lead's AI request allowance is used up (or its run lost its turn)." };
    done.push(() => sql`UPDATE discovery_lead_preparations SET ai_requests = ai_requests - 1 WHERE id = ${preparationId}::uuid AND ai_requests > 0`);
    const day = num(await b.store.increment(b.day, "d3:requests", 1));
    done.push(() => b.store.increment(b.day, "d3:requests", -1));
    if (Number.isNaN(day)) { await refund(); return { ok: false, code: "UNCERTAIN", why: "The preparation count could not be trusted, so nothing was sent." }; }
    if (day > PREPARE_LIMITS.requestsPerDay) { await refund(); return { ok: false, code: "BUDGET", why: `Today's ${PREPARE_LIMITS.requestsPerDay} preparation AI requests are used up; more tomorrow.` }; }
    const site = num(await b.store.increment(b.day, "total", 1));
    done.push(() => b.store.increment(b.day, "total", -1));
    if (Number.isNaN(site)) { await refund(); return { ok: false, code: "UNCERTAIN", why: "The site's AI count could not be trusted, so nothing was sent." }; }
    if (site > b.cap - PREPARE_LIMITS.headroom) {
      await refund();
      return { ok: false, code: "BUDGET", why: `The site has used ${site - 1} of its ${b.cap} AI requests today; the last ${PREPARE_LIMITS.headroom} are kept for you, so preparation stopped.` };
    }
    await b.store.increment(b.day, feature, 1).catch(() => undefined); // the usage page's per-feature line only
    return { ok: true, siteTotal: site };
  } catch {
    await refund();
    return { ok: false, code: "UNCERTAIN", why: "The AI usage count could not be made, so nothing was sent." };
  }
}
