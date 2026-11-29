// ═══════════════════════════════════════════════════════════
// R5: "Use prepared text without AI": a GPT-prepared job, pasted, read by code only, saved as a private draft
// ═══════════════════════════════════════════════════════════
//
// Through the real preview route (as the Smart intake form sends it), the real save and the publication review, on
// the in-memory test database. A Gemini key IS configured here and every outgoing request is counted: the code-only
// reading must send none, and the usual reading must still ask the AI (the AI mode is unchanged).
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/r5-prepared-no-ai.test.ts
// ═══════════════════════════════════════════════════════════

import { NextRequest } from "next/server";
import { boot, check, expectChecks, section, summary, ORIGIN } from "./boot";

const S = { A: "A: read by code only", B: "B: saved as a private draft", C: "C: the usual reading and the limits are unchanged" };
expectChecks(S.A, [
  "A1 the preview is made with a key configured, and no AI request is sent",
  "A2 the preview says it was read by code (readBy CODE, 0 AI requests), and nothing is counted against the day",
  "A3 the labelled lines are offered: last date, fees, age, pay, selection, how to apply — each quoted from the text",
  "A4 what was not read says it was the admin's choice, never that AI is not configured",
  "A5 the source stays research, marked prepared by AI/person",
]);
expectChecks(S.B, [
  "B1 saved: a DRAFT job holding the values, Pending; nothing published",
  "B2 the publication review: no official source is a warning, not a block; no hard rule comes from the source",
]);
expectChecks(S.C, [
  "C1 without the option the AI is asked as before",
  "C2 the option with a file or an address source is refused, and nothing is stored",
]);

// A job as ChatGPT prepares it for the owner (synthetic, far-future dates: never a real job).
const GPT = `TEST RECORD R5 Prepared Recruitment 2098 — prepared by ChatGPT for LakshyaNaukri
Organisation: Test Public Service Commission
Notification No.: TPSC/R5/2098
Application start date: 01.01.2098
Last date to apply online: 09.02.2098
Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100
Age Limit: 18–35 years
Pay Scale: ₹35,400–₹1,12,400
Selection: Written examination and interview
How to apply: Register on the commission's website, fill in the form, pay the fee online
Eligibility: Bachelor's degree in any discipline`;

(async () => {
  const { pg, token, adminId } = await boot();
  const service = await import("@/lib/cms/importer/service");
  const { readAiUsage } = await import("@/lib/ai-usage");
  const { getRecruitmentById } = await import("@/lib/cms/repository");
  const { buildPublicationReview } = await import("@/lib/cms/publication-review");
  const switchRoute = await import("@/app/api/admin/cms/import/switch/route");
  const previewRoute = await import("@/app/api/admin/cms/import/preview/route");
  await switchRoute.POST(new NextRequest(`${ORIGIN}/api/admin/cms/import/switch`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, cookie: `admin_sid=${token}` }, body: JSON.stringify({ on: true, confirm: true }) }));

  // A key is configured, as in production; every request to the AI provider is counted and answered with a refusal.
  process.env.GEMINI_API_KEY = "r5-test-key-not-real";
  let aiCalls = 0;
  const outside = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input);
    if (/generativelanguage\.googleapis\.com/.test(u)) { aiCalls++; return new Response("{}", { status: 400 }); }
    return outside(input, init);
  }) as typeof fetch;
  const used = async () => (await readAiUsage(1))[0]?.total ?? 0;

  let year = 2700;
  const viaRoute = async (sources: unknown[], readMode?: string) => {
    const f = new FormData();
    f.set("mode", "NEW");
    f.set("newJob", JSON.stringify({ organizationId: `r5-tpsc-${year}`, organizationName: "Test Public Service Commission", recruitmentYear: year++, title: "TEST RECORD R5 Prepared Recruitment", govType: "State Govt" }));
    f.set("sources", JSON.stringify(sources));
    if (readMode) f.set("readMode", readMode);
    const r = await previewRoute.POST(new NextRequest(`${ORIGIN}/api/admin/cms/import/preview`, { method: "POST", headers: { origin: ORIGIN, cookie: `admin_sid=${token}` }, body: f }));
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  type Item = { id: string; fieldPath: string; value: unknown; defaultTicked: boolean; claims: Array<{ quote?: string }> };
  type Prop = { items: Item[]; meta: { readBy?: string; aiRequests?: { sent: number }; sources: Array<{ declaredKind: string; prepared?: boolean; notFound: string[]; articleSkipped?: string }> } };
  const research = { declaredKind: "RESEARCH", method: "paste", text: GPT, prepared: true };

  section(S.A);
  const before = await used();
  const a = await viaRoute([research], "CODE_ONLY");
  const prop = a.body.proposal as Prop | undefined;
  check("A1 the preview is made with a key configured, and no AI request is sent", a.status === 201 && !!prop && aiCalls === 0, { status: a.status, aiCalls, error: a.body.error });
  check("A2 the preview says it was read by code (readBy CODE, 0 AI requests), and nothing is counted against the day",
    prop?.meta.readBy === "CODE" && (prop.meta.aiRequests?.sent ?? 0) === 0 && (await used()) === before, prop?.meta);
  const has = (path: string) => prop?.items.find((i) => i.fieldPath === path);
  const want = ["dates.applicationCloseDate", "financial.feeGeneral", "financial.feeSCST", "age", "financial.payScale", "selection", "howToApply"];
  check("A3 the labelled lines are offered: last date, fees, age, pay, selection, how to apply — each quoted from the text",
    want.every((p) => { const i = has(p); return !!i && i.claims.some((c) => !!c.quote && GPT.includes(c.quote)); })
      && has("dates.applicationCloseDate")?.value === "2098-02-09" && has("financial.feeGeneral")?.value === 600,
    prop?.items.map((i) => [i.fieldPath, i.value]));
  const said = JSON.stringify(prop?.meta.sources ?? []);
  check("A4 what was not read says it was the admin's choice, never that AI is not configured",
    !said.includes("AI extraction not configured") && (said.includes(service.CODE_ONLY_REASON) || (prop?.meta.sources[0].notFound.length ?? 0) === 0), prop?.meta.sources[0]);
  const src = prop?.meta.sources[0];
  check("A5 the source stays research, marked prepared by AI/person", src?.declaredKind === "RESEARCH" && src.prepared === true, src);

  section(S.B);
  const importId = String(a.body.importId);
  const applied = await service.applyImportFlow({ importId, adminId, selected: (prop?.items ?? []).filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null });
  const job = (await getRecruitmentById(applied.recruitmentId))!;
  const published = (await pg.query("SELECT count(*)::int AS n FROM published_recruitments WHERE recruitment_id = $1", [applied.recruitmentId])).rows[0].n;
  check("B1 saved: a DRAFT job holding the values, Pending; nothing published",
    job.draftState === "DRAFT" && job.financial.feeGeneral?.value === 600 && job.financial.feeGeneral?.status === "PENDING" && published === 0 && aiCalls === 0,
    { state: job.draftState, fee: job.financial.feeGeneral, published, aiCalls });
  const review = await buildPublicationReview(job, "2098-01-15");
  check("B2 the publication review: no official source is a warning, not a block; no hard rule comes from the source",
    review.warnings.some((w) => w.code === "NO_OFFICIAL_SOURCE") && !review.hardRules.some((r) => /SOURCE|OFFICIAL|RESEARCH/.test(r.code)),
    { warnings: review.warnings.map((w) => w.code), hard: review.hardRules.map((r) => r.code) });

  section(S.C);
  const callsBefore = aiCalls;
  const usual = await viaRoute([research]);
  check("C1 without the option the AI is asked as before", usual.status === 201 && aiCalls > callsBefore && (usual.body.proposal as Prop).meta.readBy === undefined, { status: usual.status, aiCalls });
  const imports = async () => (await pg.query("SELECT count(*)::int AS n FROM recruitment_imports")).rows[0].n as number;
  const n0 = await imports();
  const withUrl = await viaRoute([research, { declaredKind: "OFFICIAL_PAGE", method: "url", url: "https://tpsc.example.gov.in/notice" }], "CODE_ONLY");
  check("C2 the option with a file or an address source is refused, and nothing is stored",
    withUrl.status === 400 && /pasted text only/i.test(String(withUrl.body.error)) && (await imports()) === n0, withUrl);

  globalThis.fetch = outside;
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });
