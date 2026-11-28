// ═══════════════════════════════════════════════════════════
// W1: Smart intake's off switch stops every D3 preparation; W2: each lead's Prepare and Review controls are named
// (owner-approved, 23 Nov 2026).
//
// The in-memory database with D2 and D3 tables; stand-in pages and a stand-in AI that count every call (nothing leaves
// this computer). With Smart intake switched off, a lead's Prepare, "Prepare the next N" and the daily run (D4) must
// fetch no page, reserve or send no AI request, and make no preparation or import; switched on again, preparation works.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/w1-smart-intake-switch.test.ts
// ═══════════════════════════════════════════════════════════

import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { boot, check, expectChecks, section, summary } from "./boot";

const S = { A: "A: a lead's Prepare with Smart intake off", B: "B: the panel and Prepare the next N", C: "C: the daily run (D4)", D: "D: switched on again", E: "E: W2 accessible names" };
expectChecks(S.A, ["A1 refused before anything: said why; no page fetched, no AI request reserved or sent, no preparation or import made"]);
expectChecks(S.B, ["B1 the panel says Smart intake is off, offers nothing to prepare, and nothing is reserved"]);
expectChecks(S.C, ["C1 the daily run skips its preparations with the reason, fetches and sends nothing, and makes no preparation"]);
expectChecks(S.D, ["D1 with Smart intake on again, the same lead is prepared (the switch was the only thing stopping it)"]);
expectChecks(S.E, ["E1 several leads' Prepare buttons and Review links each name their own lead"]);

const LAST = "Last date to apply online: 09.02.2099";
const FEE = "Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100";
const page = (title: string) => `<html><body><h1>${title}</h1><p>${LAST}</p><p>${FEE}</p></body></html>`;

(async () => {
  const { pg, adminId } = await boot();
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  await (await import("@/lib/cms/discovery/links-migration")).installLinks();
  await (await import("@/lib/cms/discovery/preparations-migration")).installPreparations();
  const links = await import("@/lib/cms/discovery/links");
  const pstate = await import("@/lib/cms/discovery/prepare-state");
  const prep = await import("@/lib/cms/discovery/prepare");
  const budget = await import("@/lib/cms/discovery/prepare-budget");
  const usage = await import("@/lib/ai-usage");
  const d4 = await import("@/lib/cms/discovery/d4-run");
  const { memoryD4Store } = await import("@/lib/cms/discovery/d4-store");
  const { listLeads } = await import("@/lib/cms/discovery/repository");
  const { LeadCard } = await import("@/app/admin/cms/discovery/LeadCard");
  const { MULTI_SOURCE_CONFIGS } = await import("@/intelligence/multi-source/source-config");

  process.env.DISCOVERY_LINKS = "on"; process.env.DISCOVERY_PREPARE = "on";
  links.resetLinkageCheck(); pstate.resetPrepareCheck(); usage.resetMemoryUsage();

  // The world: counted stand-ins only.
  const WEB: Record<string, string> = { "https://portal.example/robots.txt": "User-agent: *\nAllow: /\n" };
  const fetched: string[] = [];
  const fetchSourceFn = async (url: string) => {
    fetched.push(url);
    const body = WEB[url];
    return body === undefined ? { ok: false as const, error: "The site answered HTTP 404" } : { ok: true as const, finalUrl: url, contentType: url.endsWith(".txt") ? "text/plain" : "text/html", bytes: Buffer.from(body) };
  };
  let aiCalls = 0;
  const answer = (data: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  const aiFetch = (async (_u: unknown, init?: RequestInit) => {
    aiCalls++;
    const prompt = JSON.parse(String(init?.body)).contents[0].parts[0].text as string;
    const out: Record<string, unknown> = {};
    if (prompt.includes(LAST)) out.dates = { applicationCloseDate: { value: "2099-02-09", quote: LAST } };
    if (prompt.includes(FEE)) out.feeGeneral = { value: 600, quote: FEE };
    return answer(out);
  }) as unknown as typeof fetch;
  const TERMS = { "portal.example": { reviewedOn: "test", note: "test fixture only" } };
  (await import("@/lib/cms/discovery/fetch-policy")).useReviewedPortals(TERMS);
  const pdeps = { fetchSourceFn, aiFetch, apiKey: "test-key", sleep: async () => {}, gapMs: 0, portalTerms: TERMS, pace: false } as never;

  let n = 0;
  const lead = async (title: string) => {
    const slug = `w1-${n++}`;
    WEB[`https://portal.example/${slug}`] = page(title);
    const id = (await pg.query<{ id: string }>("INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, match_kind) VALUES ($1, 'NEW', $2, 'ssc', 'Staff Selection Commission', 'NONE') RETURNING id",
      [`w1:${slug}`, title])).rows[0].id;
    await pg.query("INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, title_seen, official) VALUES ($1, 'test', 'Test portal', 4, 'https://portal.example/latest', $2, $3, $4, false)",
      [id, `https://portal.example/${slug}`, `fp-${slug}`, title]);
    return id;
  };
  const counts = async () => (await pg.query<{ p: number; i: number }>("SELECT (SELECT count(*)::int FROM discovery_lead_preparations) p, (SELECT count(*)::int FROM recruitment_imports) i")).rows[0];
  const reserved = async () => { const b = budget.openBudget({} as never) as { budget: import("@/lib/cms/discovery/prepare-budget").Budget }; return JSON.stringify(await b.budget.store.read(b.budget.day)); };

  const L1 = await lead("SSC Junior Engineer 2099 Online Form");
  const L2 = await lead("SSC Stenographer 2099 Online Form");

  // ── A ──
  section(S.A);
  await setImporterEnabled(false);
  const before = { ...(await counts()), budget: await reserved() };
  fetched.length = 0; aiCalls = 0;
  let refused: Error | null = null;
  try { await prep.prepareLead({ leadId: L1, adminId, manual: true, deps: pdeps }); } catch (e) { refused = e as Error; }
  const afterA = { ...(await counts()), budget: await reserved() };
  check("A1 refused before anything: said why; no page fetched, no AI request reserved or sent, no preparation or import made",
    refused instanceof prep.PrepareError && /Smart intake is switched off/.test(refused.message) && fetched.length === 0 && aiCalls === 0
    && JSON.stringify(before) === JSON.stringify(afterA), { refused: refused?.message, fetched, aiCalls, before, afterA });

  // ── B ──
  section(S.B);
  const ov = await prep.preparationOverview();
  const next = await prep.nextToPrepare(5);
  check("B1 the panel says Smart intake is off, offers nothing to prepare, and nothing is reserved",
    ov.state === "UNAVAILABLE" && (ov.problems ?? []).some((p) => /Smart intake is switched off/.test(p)) && next.length === 0 && (await reserved()) === before.budget,
    { ov, next });

  // ── C ──
  section(S.C);
  // The daily run on saved pages that list nothing new: it plans from the leads already found, as on a quiet day.
  const RUN = mkdtempSync(join(tmpdir(), "w1-"));
  const dir = join(RUN, "fx");
  cpSync(join(process.cwd(), "tests/fixtures/discovery"), dir, { recursive: true });
  writeFileSync(join(dir, "blank.html"), "<html><body><p>Nothing new today.</p></body></html>");
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ pages: Object.fromEntries(MULTI_SOURCE_CONFIGS.filter((c) => c.enabled).map((c) => [c.url, { file: "blank.html", type: "text/html" }])) }));
  process.env.DISCOVERY_SCHEDULE = "on"; process.env.DISCOVERY_FIXTURES_DIR = dir;
  const store = memoryD4Store();
  const queue: Array<{ day: string; token: string }> = [];
  const sent: string[] = [];
  const deps = { store, handoff: async (h: { day: string; token: string }) => { queue.push(h); return true; }, sendDigest: async (t: string) => { sent.push(t); return "sent" as const; }, adminUrl: "https://lakshyanaukri.example", prepare: pdeps } as never;
  fetched.length = 0; aiCalls = 0;
  // Smart intake is on when the run plans (its one read of the switch) and off when the preparations run, as an admin
  // switching it off mid-morning would. A test-only switch store answers "on" once, then "off".
  const sw = await import("@/lib/cms/importer/switch");
  let reads = 0;
  sw.useSwitchStore({ get: async () => (reads++ === 0 ? "1" : null), set: async () => {} });
  let r = await d4.runDay({ trigger: "cron", deps });
  for (let i = 0; i < 25 && queue.length; i++) { queue.shift(); r = await d4.runDay({ trigger: "continue", deps }); }
  sw.useSwitchStore(null);
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const run = (await d4.loadRun(store, day))!;
  const prepSteps = run.steps.filter((s) => s.key.startsWith("PREPARE:"));
  const portalFetches = fetched.filter((u) => u.startsWith("https://portal.example/w1-"));
  check("C1 the daily run skips its preparations with the reason, fetches and sends nothing, and makes no preparation",
    (run.plan?.length ?? 0) >= 1 && prepSteps.length >= 1 && prepSteps.every((s) => s.state === "SKIPPED" && /Smart intake is switched off/.test(s.why ?? ""))
    && portalFetches.length === 0 && aiCalls === 0 && (await counts()).p === 0 && run.notes.some((x) => /preparation stopped for today: Smart intake is switched off/.test(x)),
    { plan: run.plan?.length, steps: run.steps.map((s) => [s.key.slice(0, 20), s.state, s.why]), notes: run.notes, portalFetches, aiCalls, r: r.state });
  delete process.env.DISCOVERY_SCHEDULE; delete process.env.DISCOVERY_FIXTURES_DIR;

  // ── D ──
  section(S.D);
  await setImporterEnabled(true);
  fetched.length = 0; aiCalls = 0;
  const ok = await prep.prepareLead({ leadId: L1, adminId, manual: true, deps: pdeps });
  check("D1 with Smart intake on again, the same lead is prepared (the switch was the only thing stopping it)",
    ok.state === "READY" && fetched.length > 0 && aiCalls > 0 && (await counts()).p === 1, { ok: ok.state, fetched: fetched.length, aiCalls });

  // ── E ──
  section(S.E);
  await prep.prepareLead({ leadId: L2, adminId, manual: true, deps: pdeps });
  const L3 = await lead("SSC Selection Post Phase 2099 Online Form");
  const leads = (await listLeads()).filter((l) => [L1, L2, L3].includes(l.id));
  const html = leads.map((l) => renderToStaticMarkup(React.createElement(LeadCard, { lead: l, busy: false, onAction: () => {} })));
  const prepareNames = html.flatMap((h) => [...h.matchAll(/<button data-prepare="[^"]+"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]));
  const reviewNames = html.flatMap((h) => [...h.matchAll(/data-open-prepared[^>]*aria-label="([^"]+)"|aria-label="([^"]+)"[^>]*data-open-prepared/g)].map((m) => m[1] ?? m[2]));
  const all = [...prepareNames, ...reviewNames];
  check("E1 several leads' Prepare buttons and Review links each name their own lead",
    prepareNames.length >= 1 && reviewNames.length >= 2 && new Set(all).size === all.length
    && leads.every((l) => all.some((n) => n.includes(l.title))), { prepareNames, reviewNames });

  delete process.env.DISCOVERY_LINKS; delete process.env.DISCOVERY_PREPARE;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
