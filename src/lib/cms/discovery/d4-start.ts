// ═══════════════════════════════════════════════════════════
// Discovery D4: how the morning attention cron starts the day's run
// ═══════════════════════════════════════════════════════════
//
// Server only. Imported by the attention cron, so it imports NOTHING at load time (owner fix 2, 22 Nov 2026): with
// D4 switched off the cron loads no discovery code at all, and with it on, D4's code is loaded only here, inside a
// guard, after the digest and the clean-up are done. Loading or running D4 can fail; this never throws, so the
// cron's own work and answer are never affected by it.

/** True only when DISCOVERY_SCHEDULE asks for a daily run ("dry" or "on"); the same reading as D4's own d4Mode. */
export const d4Enabled = (env: NodeJS.ProcessEnv = process.env) => env.DISCOVERY_SCHEDULE === "on" || env.DISCOVERY_SCHEDULE === "dry";

export interface D4StartDeps {
  /** Loads D4's limits (D4's own module by default); tests make it fail. */
  load?: () => Promise<{ D4_LIMITS: { ackTimeoutMs: number } }>;
  fetchFn?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

/** D4's start: one acknowledged request to the step route (secret in a header only). Never throws. */
export async function startDiscovery(origin: string, deps: D4StartDeps = {}): Promise<{ started: boolean; why?: string }> {
  const env = deps.env ?? process.env;
  const secret = env.CRON_SECRET?.trim();
  if (!secret) return { started: false, why: "no CRON_SECRET" };
  let ackTimeoutMs: number;
  try {
    const m = await (deps.load ?? (() => import("@/lib/cms/discovery/d4-run")))();
    ackTimeoutMs = m.D4_LIMITS.ackTimeoutMs;
  } catch (err) {
    console.error("[Cron] discovery start skipped: its code could not be loaded", err instanceof Error ? err.name : "error");
    return { started: false, why: "the discovery code could not be loaded" };
  }
  try {
    const res = await (deps.fetchFn ?? fetch)(`${origin}/api/cron/discovery-step`, {
      method: "POST", headers: { authorization: `Bearer ${secret}`, "x-d4-start": "1" }, signal: AbortSignal.timeout(ackTimeoutMs),
    });
    const d = (await res.json().catch(() => ({}))) as { accepted?: boolean; why?: string };
    return res.status === 202 && d.accepted ? { started: true } : { started: false, why: d.why ?? `HTTP ${res.status}` };
  } catch (err) {
    console.error("[Cron] discovery start skipped", err instanceof Error ? err.name : "error");
    return { started: false, why: "the discovery step did not answer" };
  }
}
