// ═══════════════════════════════════════════════════════════
// Discovery D3: preparing one lead (owner-approved design, 22 Nov 2026)
// ═══════════════════════════════════════════════════════════
//
// Server only. The admin presses Prepare (or "Prepare the next N", one lead per request). For one lead:
//   1. recover stuck runs; check the lead is eligible (prepare-rules.ts) and that preparation and D2 are ready;
//   2. reserve the lead in today's budget; claim it (one statement: the preparation row, PREPARING with a lease, and
//      the lead PROCESSING; a second claim of the same lead finds the first and does nothing);
//   3. gather at most two sources through the fetch policy (fetch-policy.ts): the lead's portal page and, if that
//      page links one, the official-looking notice; both kept as RESEARCH, never as verified (owner safeguard 2);
//   4. estimate the AI requests; a long PDF, or more than the per-lead limit, is left for the admin, nothing sent;
//   5. read them with Smart intake itself (previewImport), every actual AI attempt reserved first (prepare-budget.ts),
//      the lead's checked id recorded (D2);
//   6. keep the preview only if nothing was refused and something was read; otherwise discard it (no half-made
//      prepared import is ever left), and say why. The lead gets back its earlier status either way.
// It never saves into a job, applies an update, publishes, posts to Telegram or confirms a D2 link.

import { sql } from "@/lib/db";
import { extractLinks } from "@/intelligence/discovery";
import { htmlToText } from "@/lib/cms/importer/extract";
import { openPdf } from "@/lib/cms/importer/pdf-split";
import { officialHost, todayInIndia } from "@/lib/cms/importer/discover";
import { ImportInputError, discardImport, previewImport, type NewJobInput, type SourceInput } from "@/lib/cms/importer/service";
import type { FetchedSource } from "@/lib/cms/importer/fetch-source";
import { getLead, listLeads, type Lead } from "@/lib/cms/discovery/repository";
import { handoffUrls } from "@/app/admin/cms/discovery/lead-view";
import { handoffJob } from "@/app/admin/cms/import/handoff";
import { PREPARE_LIMITS, eligibility, estimateRequests, officialNoticeLinks, priorityOrder, NOT_ELIGIBLE_LABEL, type NotEligible } from "@/lib/cms/discovery/prepare-rules";
import { openBudget, releaseLead, reserveSend, reserveLead, budgetToday, type Budget } from "@/lib/cms/discovery/prepare-budget";
import { paceAutomaticSend, withStrictAiReservation, type AiFeature, type Reservation } from "@/lib/ai-usage";
import { mayFetchHost, policyFetcher, reviewedPortals, type FetchRecord, type PolicyDeps } from "@/lib/cms/discovery/fetch-policy";
import { prepareState } from "@/lib/cms/discovery/prepare-state";
import { importerEnabled } from "@/lib/cms/importer/switch";
import { preparationsForLeads, recoverPreparations } from "@/lib/cms/discovery/preparations-read";

export class PrepareError extends Error {
  constructor(message: string, readonly status = 409) { super(message); this.name = "PrepareError"; }
}
export type ReasonCode = "NO_SOURCE" | "LONG_NOTICE" | "BUDGET" | "AI_FAILED" | "NOTHING_READ" | "INTERRUPTED" | "REFUSED" | "ERROR";
export type PrepareOutcome =
  | { state: "READY"; preparationId: string; importId: string; aiRequests: number; sources: FetchRecord[] }
  | { state: "FAILED"; preparationId: string; code: ReasonCode; why: string; aiRequests: number; sources: FetchRecord[] }
  | { state: "SKIPPED"; code: NotEligible | "ACTIVE" | "BUDGET" | "UNCERTAIN"; why: string };

export interface PrepareDeps extends PolicyDeps {
  /** The AI model's fetch (tests pass a stand-in); every call through it is an actual attempt. */
  aiFetch?: typeof fetch;
  apiKey?: string;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  /** Tests: a failure injected after the claim, as a crash would be. */
  crashAfterClaim?: boolean;
  /** The per-minute pace for every AI request a preparation sends (C3); false only in tests that do not test it. */
  pace?: false | { gapMs?: number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void> };
}

const ev = (by: string | null, to: string, reason: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ at: new Date().toISOString(), by, to, reason, ...extra });

/** Said when Smart intake's own switch is off: preparation is Smart intake's work, so it stops too (W1, 23 Nov 2026). */
export const SMART_INTAKE_OFF = "Smart intake is switched off, so nothing is prepared until it is switched on again";

/**
 * Preparation must be switched on, its table exact, D2 linkage ready (owner safeguard 5), and Smart intake itself
 * switched on: the admin's off switch is the emergency stop for AI-backed import, so it stops every preparation
 * (a lead's Prepare, "Prepare the next N" and the daily run) here, before any page is fetched, any AI request is
 * reserved or sent, or any prepared import is made (W1, 23 Nov 2026).
 */
async function mustBeReady(env: NodeJS.ProcessEnv) {
  const st = await prepareState(env);
  if (st.state === "OFF") throw new PrepareError("Automatic preparation is not switched on on this site.");
  if (st.state === "UNAVAILABLE") throw new PrepareError(`Automatic preparation is unavailable: ${st.problems.join("; ")}.`);
  if (!(await importerEnabled())) throw new PrepareError(`${SMART_INTAKE_OFF}.`);
}

/** Prepares one lead. Never throws once the lead is claimed: the outcome says what happened. */
export async function prepareLead(o: { leadId: string; adminId: string; manual: boolean; origin?: "MANUAL" | "SCHEDULE" } & { deps?: PrepareDeps }): Promise<PrepareOutcome> {
  const deps = o.deps ?? {};
  const env = deps.env ?? process.env;
  await mustBeReady(env);
  await recoverPreparations();
  const lead = await getLead(o.leadId);
  if (!lead) throw new PrepareError("Lead not found", 404);
  const today = todayInIndia(deps.now?.() ?? Date.now());
  const preps = await preparationsForLeads([lead.id]);
  // C1: only addresses preparation may fetch at all are tried (an official host, or a portal whose terms permit it).
  const all = handoffUrls(lead);
  const urls = all.filter((u) => mayFetchHost(u, deps.portalTerms ?? reviewedPortals()));
  const el = eligibility(lead, { today, preparations: preps, manual: o.manual, sourceCount: all.length, fetchableCount: urls.length });
  if (!el.ok) return { state: "SKIPPED", code: el.code, why: el.why };

  const opened = openBudget(env, new Date(deps.now?.() ?? Date.now()));
  if (!opened.ok) return { state: "SKIPPED", code: opened.code === "UNCERTAIN" ? "UNCERTAIN" : "BUDGET", why: opened.why };
  const budget = opened.budget;
  const leadRes = await reserveLead(budget, preps.some((p) => p.day === today));
  if (!leadRes.ok) return { state: "SKIPPED", code: leadRes.code === "UNCERTAIN" ? "UNCERTAIN" : "BUDGET", why: leadRes.why };

  // The claim: one statement. A second claim of the same lead (another tab, a double click) inserts nothing.
  const claimed = await sql`
    WITH ins AS (
      INSERT INTO discovery_lead_preparations (lead_id, mode, recruitment_id, state, prev_status, lease_until, day, created_by, history)
      VALUES (${lead.id}::uuid, ${el.mode}, ${el.mode === "EXISTING" ? el.recruitmentId : null}::uuid, 'PREPARING', ${lead.status},
              now() + make_interval(secs => ${PREPARE_LIMITS.leaseSeconds}), ${today}::date, ${o.adminId}::uuid,
              jsonb_build_array(${ev(o.adminId, "PREPARING",
                o.origin === "SCHEDULE" ? "scheduled daily run (D4), under the owner's admin: not pressed by anyone" : o.manual ? "Prepare pressed" : "Prepare the next N",
                { origin: o.origin ?? "MANUAL" })}::jsonb))
      ON CONFLICT (lead_id) WHERE state IN ('PREPARING', 'READY') DO NOTHING
      RETURNING id),
    l AS (UPDATE discovery_leads SET status = 'PROCESSING', status_changed_at = now(), status_changed_by = ${o.adminId}::uuid
          WHERE id = ${lead.id}::uuid AND EXISTS (SELECT 1 FROM ins) RETURNING id)
    SELECT id FROM ins`;
  if (!claimed.length) {
    if (leadRes.counted) await releaseLead(budget);
    return { state: "SKIPPED", code: "ACTIVE", why: NOT_ELIGIBLE_LABEL.ACTIVE };
  }
  const preparationId = String(claimed[0].id);
  if (deps.crashAfterClaim) throw new Error("injected crash after the claim");

  const policy = policyFetcher(deps);
  let importId: string | null = null;
  const finish = async (out: { state: "READY" | "FAILED"; code?: ReasonCode; why?: string }) => {
    if (out.state === "FAILED" && importId) { await discardImport(importId).catch(() => undefined); }
    const reqs = Number((await sql`SELECT ai_requests FROM discovery_lead_preparations WHERE id = ${preparationId}::uuid`)[0]?.ai_requests ?? 0);
    await sql`
      WITH p AS (
        UPDATE discovery_lead_preparations SET state = ${out.state}, import_id = ${out.state === "READY" ? importId : importId}::uuid,
          reason_code = ${out.code ?? null}, reason = ${out.why ?? null}, lease_until = NULL, updated_at = now(),
          sources = ${JSON.stringify(policy.records)}::jsonb,
          history = history || jsonb_build_array(${ev(o.adminId, out.state, out.why ?? "prepared", out.code ? { code: out.code } : {})}::jsonb)
        WHERE id = ${preparationId}::uuid AND state = 'PREPARING'
        RETURNING lead_id, prev_status)
      UPDATE discovery_leads d SET status = p.prev_status, status_changed_at = now() FROM p WHERE d.id = p.lead_id AND d.status = 'PROCESSING'`;
    return out.state === "READY"
      ? { state: "READY" as const, preparationId, importId: importId!, aiRequests: reqs, sources: policy.records }
      : { state: "FAILED" as const, preparationId, code: out.code!, why: out.why!, aiRequests: reqs, sources: policy.records };
  };

  try {
    // ── Sources: at most two, fetched through the policy ──
    const cache = new Map<string, Extract<FetchedSource, { ok: true }>>();
    const chosen: Array<{ url: string; kind: "pdf" | "html"; pages: number | null; chars: number }> = [];
    const take = async (url: string) => {
      const r = await policy.fetchUrl(url);
      if (!r.ok) return null;
      cache.set(r.record.url, r.got);
      const pdf = /pdf/i.test(r.got.contentType) || /^%PDF-/.test(r.got.bytes.subarray(0, 5).toString("latin1"));
      let pages: number | null = null;
      if (pdf) { try { pages = (await openPdf(new Uint8Array(r.got.bytes))).pages; } catch { pages = null; } }
      const chars = pdf ? (pages ?? 1) * 3_000 : htmlToText(r.got.bytes.toString("utf8")).length;
      const item = { url: r.record.url, kind: pdf ? "pdf" as const : "html" as const, pages, chars, html: pdf ? null : r.got.bytes.toString("utf8") };
      return item;
    };
    const first = urls[0] ? await take(urls[0]) : null;
    if (first?.html) {
      const official = officialNoticeLinks(extractLinks(first.html, first.url), (h) => officialHost(h), first.url)[0];
      const doc = official ? await take(official) : null;
      if (doc) chosen.push(doc);
    }
    if (first) chosen.push(first);
    for (const u of urls.slice(1)) {
      if (chosen.length >= PREPARE_LIMITS.sourcesPerLead) break;
      const more = await take(u);
      if (more) chosen.push(more);
    }
    if (!chosen.length) return await finish({ state: "FAILED", code: "NO_SOURCE", why: "No source could be fetched: " + (policy.records.map((r) => r.why).filter(Boolean).join("; ") || "none") });

    // ── Before reading: the cost ──
    let use = chosen.slice(0, PREPARE_LIMITS.sourcesPerLead);
    const est = estimateRequests(use);
    if (est.longPdf) return await finish({ state: "FAILED", code: "LONG_NOTICE", why: `Long notice (over ${PREPARE_LIMITS.maxPdfPages} pages): open it in Smart intake to read it. Nothing was sent to the AI.` });
    if (est.requests > PREPARE_LIMITS.requestsPerLead && use.length > 1) use = use.slice(0, 1);
    if (estimateRequests(use).requests > PREPARE_LIMITS.requestsPerLead) {
      return await finish({ state: "FAILED", code: "LONG_NOTICE", why: `Too long to prepare within ${PREPARE_LIMITS.requestsPerLead} AI requests: open it in Smart intake. Nothing was sent to the AI.` });
    }

    // ── Read with Smart intake; every AI request reserved strictly before it is sent ──
    // Inside withStrictAiReservation, Smart intake's own reservation (first sends and resends) is made by reserveSend:
    // atomic on the site's total, fail-closed. The send guard below lets a request out only against a reservation.
    const refusals: string[] = [];
    let stopAll = false;
    const guard = sendGuard(deps.aiFetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)));
    const reserver = async (feature: AiFeature): Promise<Reservation> => {
      // C3: the per-minute pace first (shared by every instance; fails closed), then the day's budget.
      if (deps.pace !== false) {
        const paced = await paceAutomaticSend(deps.pace ?? {});
        if (!paced.ok) { refusals.push(paced.why); stopAll = true; return { allowed: false, usedToday: 0, cap: budget.cap }; }
      }
      const r = await reserveSend(budget, preparationId, feature);
      if (!r.ok) { refusals.push(r.why); if (r.code !== "LEAD_LIMIT") stopAll = true; return { allowed: false, usedToday: 0, cap: budget.cap }; }
      guard.reserved();
      return { allowed: true, usedToday: r.siteTotal, cap: budget.cap };
    };
    const reserving = guard.fetch;
    const cached = async (url: string): Promise<FetchedSource> => cache.get(url) ?? { ok: false, error: "not fetched by this preparation (only the sources it checked are read)" };
    const sources: SourceInput[] = use.map((s) => ({ declaredKind: "RESEARCH", method: "url", url: s.url }) as SourceInput);
    const target: { mode: "NEW"; newJob: NewJobInput } | { mode: "EXISTING"; recruitmentId: string } = el.mode === "NEW"
      ? { mode: "NEW", newJob: newJobFor(lead) }
      : { mode: "EXISTING", recruitmentId: el.recruitmentId };
    let p: Awaited<ReturnType<typeof previewImport>>;
    try {
      p = await withStrictAiReservation(reserver, () => previewImport({ adminId: o.adminId, ...target, sources, apiKey: deps.apiKey ?? env.GEMINI_API_KEY, fetchFn: reserving, fetchSourceFn: cached as never,
        leadId: lead.id, prepared: { preparationId } }));
    } catch (e) {
      if (e instanceof ImportInputError) return await finish({ state: "FAILED", code: refusals.length ? "BUDGET" : "NO_SOURCE", why: refusals[0] ?? e.message });
      throw e;
    }
    importId = p.importId;
    const ai = (p.proposal.meta as { aiRequests?: { failed?: number } }).aiRequests ?? {};
    if (guard.blocked() > 0) return await finish({ state: "FAILED", code: "ERROR", why: "An AI request without a reservation was blocked, so the reading was not kept." });
    if (refusals.length) return await finish({ state: "FAILED", code: "BUDGET", why: `${refusals[0]} The partial reading was not kept.${stopAll ? " Preparation stopped for today." : ""}` });
    if ((ai.failed ?? 0) > 0) return await finish({ state: "FAILED", code: "AI_FAILED", why: "An AI request failed, so the reading was incomplete and was not kept. Try again tomorrow, or open it in Smart intake." });
    if (!p.proposal.items.length) return await finish({ state: "FAILED", code: "NOTHING_READ", why: "Nothing could be read from its sources. Open it in Smart intake." });
    return await finish({ state: "READY" });
  } catch (e) {
    return await finish({ state: "FAILED", code: "ERROR", why: `The preparation stopped on an error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
  }
}

/**
 * Lets an AI request out only against a reservation made for it (reserved() is called by the strict reserver after it
 * counted). A request with none waiting is blocked before it is sent, so nothing ever goes out uncounted, whatever
 * path inside Smart intake sends it.
 */
export function sendGuard(base: typeof fetch) {
  let waiting = 0, sent = 0, blocked = 0;
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (waiting <= 0) { blocked++; throw new Error("blocked: an AI request without a reservation was not sent"); }
    waiting--; sent++;
    return base(input, init);
  }) as typeof fetch;
  return { fetch: fetchFn, reserved: () => { waiting++; }, sent: () => sent, blocked: () => blocked };
}

/** The new job's details from the lead (D1 hand-off): only for a lead whose organisation is a real ID. */
function newJobFor(lead: Lead): NewJobInput {
  const j = handoffJob(lead);
  return {
    organizationId: j.organizationId, organizationName: j.organizationName || j.organizationId.toUpperCase(), recruitmentYear: Number(j.recruitmentYear), title: j.title,
    ...(j.govType ? { govType: j.govType as NewJobInput["govType"] } : {}), ...(j.notificationNumber ? { notificationNumber: j.notificationNumber } : {}),
  };
}

/** The next leads "Prepare the next N" would prepare, in order (eligible, not discarded, not failed today). */
export async function nextToPrepare(n: number, deps: { now?: () => number } = {}): Promise<Array<{ id: string; title: string }>> {
  // Nothing is offered for preparation while Smart intake is switched off (W1).
  if (!(await importerEnabled())) return [];
  await recoverPreparations();
  const today = todayInIndia(deps.now?.() ?? Date.now());
  const leads = (await listLeads()).filter((l) => l.status !== "DISMISSED" && l.status !== "DUPLICATE");
  const preps = await preparationsForLeads(leads.map((l) => l.id));
  const ok = leads.filter((l) => {
    const all = handoffUrls(l);
    return eligibility(l, { today, preparations: preps.filter((p) => p.leadId === l.id), manual: false, sourceCount: all.length, fetchableCount: all.filter((u) => mayFetchHost(u)).length }).ok;
  });
  return priorityOrder(ok, today).slice(0, Math.max(0, Math.min(n, PREPARE_LIMITS.batch))).map((l) => ({ id: l.id, title: l.title }));
}

/** What the inbox shows: whether preparation runs, and today's use. */
export async function preparationOverview(env: NodeJS.ProcessEnv = process.env): Promise<{ state: string; problems?: string[]; budget?: Awaited<ReturnType<typeof budgetToday>>; budgetProblem?: string }> {
  const st = await prepareState(env);
  if (st.state !== "READY") return { state: st.state, ...(st.state === "UNAVAILABLE" ? { problems: st.problems } : {}) };
  if (!(await importerEnabled())) return { state: "UNAVAILABLE", problems: [SMART_INTAKE_OFF] };
  const b = openBudget(env);
  if (!b.ok) return { state: "READY", budgetProblem: b.why };
  return { state: "READY", budget: await budgetToday(b.budget as Budget) };
}
