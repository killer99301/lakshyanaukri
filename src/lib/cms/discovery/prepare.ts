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
//
// M3 (owner decision 28 Nov 2026): a long OFFICIAL notice (over maxPdfPages) is not left for the admin when the table
// has the M3 shape. It is read in Smart intake's own reading job (pieces of whole pages, tasks with leases, every
// finished task kept), across runs: the preparation waits as READING between them, each later Prepare or daily step
// carries the reading on, every AI request under the same strict budget and pace, within the lead's own allowance
// (its reading estimate plus a small margin, at most 20). Finished: an ordinary prepared preview (READY). Not
// completed within its allowance, or with parts that failed: NEEDS_REVIEW, the reading kept for the admin.

import { sql } from "@/lib/db";
import { extractLinks } from "@/intelligence/discovery";
import { htmlToText } from "@/lib/cms/importer/extract";
import { openPdf, sha256Hex, splitPdf } from "@/lib/cms/importer/pdf-split";
import { JOB_LIMITS, JobError, cancelJob, createReadingJob, jobProgress, recordFailedPart, resumeJob, startJob, stepJob, uploadJobPart } from "@/lib/cms/importer/jobs";
import { officialHost, todayInIndia } from "@/lib/cms/importer/discover";
import { ImportInputError, discardImport, previewImport, type NewJobInput, type SourceInput } from "@/lib/cms/importer/service";
import type { FetchedSource } from "@/lib/cms/importer/fetch-source";
import { getLead, listLeads, type Lead } from "@/lib/cms/discovery/repository";
import { handoffUrls } from "@/app/admin/cms/discovery/lead-view";
import { handoffJob } from "@/app/admin/cms/import/handoff";
import { PREPARE_LIMITS, eligibility, estimateRequests, longNoticeAllowance, officialNoticeLinks, priorityOrder, NOT_ELIGIBLE_LABEL, type NotEligible } from "@/lib/cms/discovery/prepare-rules";
import { openBudget, releaseLead, reserveSend, reserveLead, budgetToday, type Budget } from "@/lib/cms/discovery/prepare-budget";
import { paceAutomaticSend, withStrictAiReservation, type AiFeature, type Reservation } from "@/lib/ai-usage";
import { mayFetchHost, policyFetcher, reviewedPortals, type FetchRecord, type PolicyDeps } from "@/lib/cms/discovery/fetch-policy";
import { prepareState } from "@/lib/cms/discovery/prepare-state";
import { importerEnabled } from "@/lib/cms/importer/switch";
import { preparationsForLeads, recoverPreparations, type PreparationView } from "@/lib/cms/discovery/preparations-read";

export class PrepareError extends Error {
  constructor(message: string, readonly status = 409) { super(message); this.name = "PrepareError"; }
}
export type ReasonCode = "NO_SOURCE" | "LONG_NOTICE" | "BUDGET" | "AI_FAILED" | "NOTHING_READ" | "INTERRUPTED" | "REFUSED" | "ERROR" | "NEEDS_REVIEW";
export type PrepareOutcome =
  | { state: "READY"; preparationId: string; importId: string; aiRequests: number; sources: FetchRecord[] }
  | { state: "FAILED"; preparationId: string; code: ReasonCode; why: string; aiRequests: number; sources: FetchRecord[] }
  | { state: "SKIPPED"; code: NotEligible | "ACTIVE" | "BUDGET" | "UNCERTAIN"; why: string }
  /** M3: a long official notice is being read across runs; it carries on at the next Prepare or daily step. */
  | { state: "READING"; preparationId: string; why: string; aiRequests: number; allowance: number };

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
  /** M3: how long this call may keep reading a long notice (PREPARE_LIMITS.readingStepMs); tests shorten it. */
  readingStepMs?: number;
  /** M3: the reading job's waits before a resend (tests shorten them). */
  retryBackoffMs?: number[];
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
async function mustBeReady(env: NodeJS.ProcessEnv): Promise<{ longReading: boolean }> {
  const st = await prepareState(env);
  if (st.state === "OFF") throw new PrepareError("Automatic preparation is not switched on on this site.");
  if (st.state === "UNAVAILABLE") throw new PrepareError(`Automatic preparation is unavailable: ${st.problems.join("; ")}.`);
  if (!(await importerEnabled())) throw new PrepareError(`${SMART_INTAKE_OFF}.`);
  return { longReading: st.longReading };
}

/**
 * The strict reserver every AI request of a preparation goes through: the per-minute pace (C3/S4), then the day's
 * budget and the lead's own allowance (reserveSend). `refused` collects why, with its code.
 */
function strictReserver(budget: Budget, preparationId: string, deps: PrepareDeps, guard: ReturnType<typeof sendGuard>, refused: Array<{ code: string; why: string }>) {
  return async (feature: AiFeature): Promise<Reservation> => {
    if (deps.pace !== false) {
      const paced = await paceAutomaticSend(deps.pace ?? {});
      if (!paced.ok) { refused.push({ code: "PACE", why: paced.why }); return { allowed: false, usedToday: 0, cap: budget.cap }; }
    }
    const r = await reserveSend(budget, preparationId, feature);
    if (!r.ok) { refused.push({ code: r.code, why: r.why }); return { allowed: false, usedToday: 0, cap: budget.cap }; }
    guard.reserved();
    return { allowed: true, usedToday: r.siteTotal, cap: budget.cap };
  };
}

/** Prepares one lead. Never throws once the lead is claimed: the outcome says what happened. */
export async function prepareLead(o: { leadId: string; adminId: string; manual: boolean; origin?: "MANUAL" | "SCHEDULE" } & { deps?: PrepareDeps }): Promise<PrepareOutcome> {
  const deps = o.deps ?? {};
  const env = deps.env ?? process.env;
  const ready = await mustBeReady(env);
  await recoverPreparations();
  const lead = await getLead(o.leadId);
  if (!lead) throw new PrepareError("Lead not found", 404);
  const today = todayInIndia(deps.now?.() ?? Date.now());
  const preps = await preparationsForLeads([lead.id]);
  // M3: a long notice already being read is carried on (its own allowance, its own reading job).
  const reading = preps.find((p) => p.state === "READING");
  if (reading) return await advanceReading({ prep: reading, deps, env, today });
  // C1: only addresses preparation may fetch at all are tried (an official host, or a portal whose terms permit it).
  const all = handoffUrls(lead);
  const urls = all.filter((u) => mayFetchHost(u, deps.portalTerms ?? reviewedPortals()));
  const el = eligibility(lead, { today, preparations: preps, manual: o.manual, sourceCount: all.length, fetchableCount: urls.length });
  if (!el.ok) return { state: "SKIPPED", code: el.code, why: el.why };

  const opened = openBudget(env, new Date(deps.now?.() ?? Date.now()));
  if (!opened.ok) return { state: "SKIPPED", code: opened.code === "UNCERTAIN" ? "UNCERTAIN" : "BUDGET", why: opened.why };
  const budget: Budget = { ...opened.budget, leadLimitFromRow: ready.longReading };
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
    if (est.longPdf) {
      // M3: a long OFFICIAL notice is read in Smart intake's reading job, across runs; any other long PDF is left.
      const long = use.find((s) => s.kind === "pdf" && (s.pages ?? 0) > PREPARE_LIMITS.maxPdfPages);
      const record = long ? policy.records.find((r) => r.url === long.url && r.fetched) : undefined;
      const bytes = long ? cache.get(long.url)?.bytes : undefined;
      if (ready.longReading && long && record?.officialLookingHost && bytes) {
        const started = await startLongReading({ preparationId, lead, mode: el.mode, recruitmentId: el.mode === "EXISTING" ? el.recruitmentId : undefined, adminId: o.adminId, url: long.url, bytes, today });
        if (!started.ok) return await finish({ state: "FAILED", code: "LONG_NOTICE", why: started.why });
        await sql`
          WITH p AS (
            UPDATE discovery_lead_preparations SET state = 'READING', import_job_id = ${started.jobId}::uuid, ai_request_limit = ${started.allowance},
              lease_until = NULL, updated_at = now(), sources = ${JSON.stringify(policy.records)}::jsonb,
              history = history || jsonb_build_array(${ev(o.adminId, "READING", `a long official notice (${long.pages} pages) is read in a Smart intake reading job: about ${started.estimate} AI requests, allowance ${started.allowance}`)}::jsonb)
            WHERE id = ${preparationId}::uuid AND state = 'PREPARING'
            RETURNING lead_id, prev_status)
          UPDATE discovery_leads d SET status = p.prev_status, status_changed_at = now() FROM p WHERE d.id = p.lead_id AND d.status = 'PROCESSING'`;
        const prep = (await preparationsForLeads([lead.id])).find((x) => x.id === preparationId)!;
        return await advanceReading({ prep, deps, env, today });
      }
      return await finish({ state: "FAILED", code: "LONG_NOTICE", why: `Long notice (over ${PREPARE_LIMITS.maxPdfPages} pages): open it in Smart intake to read it. Nothing was sent to the AI.` });
    }
    if (est.requests > PREPARE_LIMITS.requestsPerLead && use.length > 1) use = use.slice(0, 1);
    if (estimateRequests(use).requests > PREPARE_LIMITS.requestsPerLead) {
      return await finish({ state: "FAILED", code: "LONG_NOTICE", why: `Too long to prepare within ${PREPARE_LIMITS.requestsPerLead} AI requests: open it in Smart intake. Nothing was sent to the AI.` });
    }

    // ── Read with Smart intake; every AI request reserved strictly before it is sent ──
    // Inside withStrictAiReservation, Smart intake's own reservation (first sends and resends) is made by reserveSend:
    // atomic on the site's total, fail-closed. The send guard below lets a request out only against a reservation.
    const refused: Array<{ code: string; why: string }> = [];
    const guard = sendGuard(deps.aiFetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)));
    const reserver = strictReserver(budget, preparationId, deps, guard, refused);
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
      if (e instanceof ImportInputError) return await finish({ state: "FAILED", code: refused.length ? "BUDGET" : "NO_SOURCE", why: refused[0]?.why ?? e.message });
      throw e;
    }
    importId = p.importId;
    const ai = (p.proposal.meta as { aiRequests?: { failed?: number } }).aiRequests ?? {};
    if (guard.blocked() > 0) return await finish({ state: "FAILED", code: "ERROR", why: "An AI request without a reservation was blocked, so the reading was not kept." });
    if (refused.length) {
      const stopAll = refused.some((r) => r.code !== "LEAD_LIMIT");
      return await finish({ state: "FAILED", code: "BUDGET", why: `${refused[0].why} The partial reading was not kept.${stopAll ? " Preparation stopped for today." : ""}` });
    }
    if ((ai.failed ?? 0) > 0) return await finish({ state: "FAILED", code: "AI_FAILED", why: "An AI request failed, so the reading was incomplete and was not kept. Try again tomorrow, or open it in Smart intake." });
    if (!p.proposal.items.length) return await finish({ state: "FAILED", code: "NOTHING_READ", why: "Nothing could be read from its sources. Open it in Smart intake." });
    return await finish({ state: "READY" });
  } catch (e) {
    return await finish({ state: "FAILED", code: "ERROR", why: `The preparation stopped on an error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
  }
}

// ── M3: long official notices, read in Smart intake's reading job across runs ──

/**
 * Starts the reading of a long official notice: a Smart intake reading job (owned by the admin who prepared it; it
 * carries the lead and the preparation), the PDF split here into pieces of whole pages, the job's own estimate, and
 * the lead's allowance from it. Nothing is sent to the AI here. A notice that cannot be read within the maximum, or
 * whose pages cannot all be taken, is refused with why, and its job cancelled.
 */
async function startLongReading(o: { preparationId: string; lead: Lead; mode: "NEW" | "EXISTING"; recruitmentId?: string; adminId: string; url: string; bytes: Buffer; today: string }):
  Promise<{ ok: true; jobId: string; estimate: number; allowance: number } | { ok: false; why: string }> {
  let jobId: string | null = null;
  try {
    const { doc, pages } = await openPdf(new Uint8Array(o.bytes));
    const fileName = decodeURIComponent(new URL(o.url).pathname.split("/").pop() || "notice.pdf").slice(0, 200);
    ({ jobId } = await createReadingJob({
      adminId: o.adminId, mode: o.mode, recruitmentId: o.recruitmentId, newJob: o.mode === "NEW" ? newJobFor(o.lead) : undefined, leadId: o.lead.id,
      prepared: { preparationId: o.preparationId },
      sources: [{ declaredKind: "RESEARCH", fileName, pages, byteSize: o.bytes.length, sha256: await sha256Hex(new Uint8Array(o.bytes)), url: o.url,
        attestation: `Fetched automatically by discovery preparation from ${o.url} on ${o.today}; research until the official notice is checked` }],
    }));
    for await (const piece of splitPdf(doc, { maxBytes: JOB_LIMITS.partBytes, maxPages: JOB_LIMITS.partPages })) {
      if ("oversized" in piece) await recordFailedPart({ adminId: o.adminId, jobId, sourceNo: 1, first: piece.first, last: piece.last, reason: piece.reason });
      else await uploadJobPart({ adminId: o.adminId, jobId, sourceNo: 1, first: piece.first, last: piece.last, bytes: Buffer.from(piece.bytes) });
    }
    const plan = await startJob({ adminId: o.adminId, jobId, confirm: false });
    if (plan.missing.length > 0) {
      await cancelJob({ adminId: o.adminId, jobId }).catch(() => undefined);
      return { ok: false, why: "Some pages of the long notice could not be taken, so it was not read automatically: open it in Smart intake. Nothing was sent to the AI." };
    }
    const allowance = longNoticeAllowance(plan.estimate);
    if (allowance === null) {
      await cancelJob({ adminId: o.adminId, jobId }).catch(() => undefined);
      return { ok: false, why: `The long notice needs about ${plan.estimate} AI requests, more than the ${PREPARE_LIMITS.longNoticeMaxRequests} a lead may use: open it in Smart intake. Nothing was sent to the AI.` };
    }
    await startJob({ adminId: o.adminId, jobId, confirm: true });
    return { ok: true, jobId, estimate: plan.estimate, allowance };
  } catch (e) {
    if (jobId) await cancelJob({ adminId: o.adminId, jobId }).catch(() => undefined);
    return { ok: false, why: `The long notice could not be set up for reading (${e instanceof Error ? e.message : String(e)}): open it in Smart intake. Nothing was sent to the AI.`.slice(0, 500) };
  }
}

/** The reading job paused for the day's allowance or the provider's quota (not for failed parts). */
const pausedForAllowance = (note: string | null) => !!note && /allowance|quota/i.test(note);

/**
 * Carries a long notice's reading on for up to readingStepMs: claims the READING preparation (one statement; a second
 * caller finds it taken), takes one lead slot today if none was taken yet, and steps the reading job, every AI request
 * under the strict reserver. Ends READY (the preview made), READING again (the time, the day's budget or the pace ran
 * out: it carries on later), or FAILED with NEEDS_REVIEW (its allowance ran out, or parts failed, or the job is gone:
 * the reading is kept for the admin in Smart intake). Never throws once claimed.
 */
async function advanceReading(a: { prep: PreparationView; deps: PrepareDeps; env: NodeJS.ProcessEnv; today: string }): Promise<PrepareOutcome> {
  const { prep, deps, env } = a;
  const opened = openBudget(env, new Date(deps.now?.() ?? Date.now()));
  if (!opened.ok) return { state: "SKIPPED", code: opened.code === "UNCERTAIN" ? "UNCERTAIN" : "BUDGET", why: opened.why };
  const budget: Budget = { ...opened.budget, leadLimitFromRow: true };
  const leadRes = await reserveLead(budget, prep.day === a.today);
  if (!leadRes.ok) return { state: "SKIPPED", code: leadRes.code === "UNCERTAIN" ? "UNCERTAIN" : "BUDGET", why: leadRes.why };
  const claimed = await sql`
    UPDATE discovery_lead_preparations SET state = 'PREPARING', lease_until = now() + make_interval(secs => ${PREPARE_LIMITS.leaseSeconds}), updated_at = now()
    WHERE id = ${prep.id}::uuid AND state = 'READING' RETURNING id`;
  if (!claimed.length) {
    if (leadRes.counted) await releaseLead(budget);
    return { state: "SKIPPED", code: "ACTIVE", why: NOT_ELIGIBLE_LABEL.ACTIVE };
  }
  if (deps.crashAfterClaim) throw new Error("injected crash after the claim");
  const owner = prep.createdBy;
  const jobId = prep.importJobId!;
  const settle = async (to: "READY" | "READING" | "FAILED", why: string, importId: string | null = null): Promise<PrepareOutcome> => {
    const rows = await sql`
      UPDATE discovery_lead_preparations SET state = ${to}, import_id = COALESCE(${importId}::uuid, import_id), lease_until = NULL, updated_at = now(),
        reason_code = ${to === "FAILED" ? "NEEDS_REVIEW" : null}, reason = ${to === "READY" ? null : why},
        history = history || jsonb_build_array(${ev(null, to, why)}::jsonb)
      WHERE id = ${prep.id}::uuid AND state = 'PREPARING' RETURNING ai_requests, ai_request_limit`;
    const used = Number(rows[0]?.ai_requests ?? prep.aiRequests), allowance = Number(rows[0]?.ai_request_limit ?? prep.aiRequestLimit);
    if (to === "READY") return { state: "READY", preparationId: prep.id, importId: importId!, aiRequests: used, sources: prep.sources as unknown as FetchRecord[] };
    if (to === "READING") return { state: "READING", preparationId: prep.id, why, aiRequests: used, allowance };
    return { state: "FAILED", preparationId: prep.id, code: "NEEDS_REVIEW", why, aiRequests: used, sources: prep.sources as unknown as FetchRecord[] };
  };
  const review = (why: string) => settle("FAILED", `${why} Its reading is kept: open it in Smart intake to finish or correct it.`);
  try {
    let progress = await jobProgress({ adminId: owner, jobId });
    if (progress.state === "PAUSED") {
      if (!pausedForAllowance(progress.stateNote)) return await review(`The reading of the long notice stopped: ${progress.stateNote ?? "some parts failed"}.`);
      await resumeJob({ adminId: owner, jobId });
      progress = await jobProgress({ adminId: owner, jobId });
    }
    const refused: Array<{ code: string; why: string }> = [];
    const guard = sendGuard(deps.aiFetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)));
    const reserver = strictReserver(budget, prep.id, deps, guard, refused);
    const until = Date.now() + (deps.readingStepMs ?? PREPARE_LIMITS.readingStepMs);
    while (progress.state === "READING" && Date.now() < until && refused.length === 0) {
      progress = await withStrictAiReservation(reserver, () => stepJob({ adminId: owner, jobId, apiKey: deps.apiKey ?? env.GEMINI_API_KEY, fetchFn: guard.fetch, retryBackoffMs: deps.retryBackoffMs }));
      if (guard.blocked() > 0) return await review("An AI request without a reservation was blocked during the reading.");
    }
    if (progress.state === "DONE" && progress.importId) return await settle("READY", "the long notice was read in full", progress.importId);
    if (refused.some((r) => r.code === "LEAD_LIMIT")) return await review(`The long notice could not be read completely within its ${prep.aiRequestLimit} AI requests.`);
    if (refused.length) return await settle("READING", `waiting: ${refused[0].why}`);
    if (progress.state === "PAUSED" && !pausedForAllowance(progress.stateNote)) return await review(`Part of the reading failed: ${progress.stateNote ?? "unknown"}.`);
    if (progress.state === "READING" || progress.state === "PAUSED" || progress.state === "FINISHING") {
      const done = progress.tasks.done, total = progress.tasks.total;
      return await settle("READING", `${done} of ${total} parts read; the reading carries on at the next Prepare or daily run`);
    }
    return await review(`The reading ended as ${progress.state.toLowerCase()}.`);
  } catch (e) {
    if (e instanceof JobError && e.status === 404) return await review("Its reading job is no longer there.");
    return await review(`The reading stopped on an error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400));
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
