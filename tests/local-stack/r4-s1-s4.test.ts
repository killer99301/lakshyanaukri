// ═══════════════════════════════════════════════════════════
// R4 local package S1, S2, S4 (owner decision, 28 Nov 2026)
//
//   S1  a server that breaks off the TLS 1.2 handshake is asked once more over TLS 1.3 only; certificates are
//       verified exactly as before (a name that does not match is still refused)
//   S2  IBPS's existing official-notification collector reads an IBPS-layout listing into official leads whose PDF
//       preparation may fetch; it is NOT among the sources a live run reads (its access review is pending)
//   S4  one hard ceiling of 15 AI requests in any rolling minute for every path: the admin's (held briefly, then
//       refused), automatic ones (at most 10, 5 kept for the admin), resends, and the older draft builder
//
// S3 (long official notices) is not here: it needs a production schema change first (the per-lead CHECK of 8).
// The in-memory database, a local TLS server on 127.0.0.1, stand-in fetches and AI. No outside network.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/r4-s1-s4.test.ts
// ═══════════════════════════════════════════════════════════

import { readFileSync } from "node:fs";
import { join } from "node:path";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { boot, check, expectChecks, section, summary } from "./boot";

const S = { S1: "S1: TLS 1.3 retry", S2: "S2: the IBPS collector", S4: "S4: one hard per-minute ceiling" };
expectChecks(S.S1, [
  "S1a only the TLS 1.2 handshake failure is recognised for the retry (also when wrapped); certificate faults are not",
  "S1b a TLS 1.3-only request reads a server whose certificate verifies",
  "S1c a TLS 1.3-only request still refuses a certificate that does not match the name (verification unchanged)",
]);
expectChecks(S.S2, [
  "S2a an IBPS-layout listing becomes official leads with their PDF links, which preparation may fetch",
  "S2b IBPS stays out of the sources a live run reads until its access review",
]);
expectChecks(S.S4, [
  "S4a the admin's requests: at most 15 in a rolling minute; the 16th waits briefly, then is refused with why, and is not counted",
  "S4b automatic requests stop at 10 in the minute (5 kept for the admin), and the admin still has room up to 15",
  "S4c 50 requests at once (admin and automatic, no waiting): at most 15 granted, at most 10 of them automatic",
  "S4d every resend takes its own place under the ceiling",
  "S4e the older draft builder's Gemini requests take a place first; with the minute full, nothing is sent",
  "S4f AI Assist says the per-minute limit, not the daily one, when the minute is full",
]);

(async () => {
  await boot();
  // ── S1 ──
  section(S.S1);
  const fsrc = await import("@/lib/cms/importer/fetch-source");
  const quirk = Object.assign(new Error("ssl"), { code: "ERR_SSL_UNEXPECTED_MESSAGE" });
  check("S1a only the TLS 1.2 handshake failure is recognised for the retry (also when wrapped); certificate faults are not",
    fsrc.tls12HandshakeQuirk(quirk) && fsrc.tls12HandshakeQuirk(new Error("wrapped", { cause: quirk }))
    && !fsrc.tls12HandshakeQuirk(Object.assign(new Error("cert"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" })) && !fsrc.tls12HandshakeQuirk(new Error("plain")));
  const dir = join(process.cwd(), "tests/local-stack/.tmp");
  const server = https.createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")), minVersion: "TLSv1.3" },
    (_req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<html><body>TLS 1.3 only</body></html>"); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  const local = { isBlocked: () => false, resolve: async () => ["127.0.0.1"] };
  const okFetch = await fsrc.fetchSource(`https://localhost:${port}/notice`, { ...local, tls13Only: true });
  check("S1b a TLS 1.3-only request reads a server whose certificate verifies", okFetch.ok && okFetch.bytes.toString().includes("TLS 1.3 only"), okFetch.ok ? "ok" : okFetch.error);
  const wrongName = await fsrc.fetchSource(`https://other-name.test:${port}/notice`, { ...local, tls13Only: true });
  check("S1c a TLS 1.3-only request still refuses a certificate that does not match the name (verification unchanged)",
    !wrongName.ok && /security certificate could not be verified/.test(wrongName.error), wrongName);
  server.close();

  // ── S2 ──
  section(S.S2);
  const { getEnabledSources } = await import("@/intelligence/multi-source/source-config");
  const { LIVE_PORTALS, liveSources } = await import("@/lib/cms/discovery/run");
  const { collectLeads } = await import("@/lib/cms/discovery/collector");
  const { listLeads } = await import("@/lib/cms/discovery/repository");
  const { handoffUrls } = await import("@/app/admin/cms/discovery/lead-view");
  const { mayFetchHost } = await import("@/lib/cms/discovery/fetch-policy");
  const ibps = getEnabledSources().find((s) => s.id === "ibps-notifications-html")!;
  // A constructed page in the layout seen on ibps.in (28 Nov 2026): notices linking PDFs under /wp-content/uploads/,
  // others linking detail pages. Synthetic titles; nothing copied.
  const PAGE = `<html><body><div class="latest"><ul>
    <li><a href="https://www.ibps.in/wp-content/uploads/Detailed-Notification_CRP-TEST-XCIX.pdf">Notification for Common Recruitment Process for CRP- TEST/Officers-XCIX</a> Posted on 20 Nov, 2099</li>
    <li><a href="https://www.ibps.in/wp-content/uploads/NOTICE-FOR-TEST-INTERVIEW_CRP-TEST-XCVIII.pdf">Notice for Interview for CRP-TEST-XCVIII</a></li>
    <li><a href="https://www.ibps.in/index.php/test-bank-xcix/">CRP- TEST-RRBs-XCIX</a> Posted on 21 Nov, 2099</li>
  </ul></div></body></html>`;
  const fetchIbps = async (u: string) => (u.endsWith("/robots.txt")
    ? { ok: false as const, error: "The site answered HTTP 404" }
    : { ok: true as const, finalUrl: u, contentType: "text/html", bytes: Buffer.from(PAGE) });
  await collectLeads({ sources: [ibps], fetchSourceFn: fetchIbps, sleep: async () => {}, now: new Date("2099-11-21T03:00:00Z") });
  const leads = await listLeads();
  const fromIbps = leads.filter((l) => l.sources.some((s) => s.sourceId === "ibps-notifications-html"));
  const withPdf = fromIbps.filter((l) => l.sources.some((s) => /\.pdf$/i.test(s.pdfUrl ?? s.itemUrl)));
  check("S2a an IBPS-layout listing becomes official leads with their PDF links, which preparation may fetch",
    ibps?.tier === 3 && withPdf.length >= 1 && withPdf.every((l) => l.sources.every((s) => s.official) && handoffUrls(l).length > 0 && handoffUrls(l).every((u) => mayFetchHost(u))),
    fromIbps.map((l) => ({ title: l.title, kind: l.kind, sources: l.sources.map((s) => ({ official: s.official, url: s.pdfUrl ?? s.itemUrl })) })));
  check("S2b IBPS stays out of the sources a live run reads until its access review",
    !(LIVE_PORTALS as readonly string[]).includes("ibps-notifications-html") && !liveSources().some((s) => s.id === "ibps-notifications-html"));

  // ── S4 ──
  section(S.S4);
  const usage = await import("@/lib/ai-usage");
  usage.usePaceStore(usage.memoryPaceStore);
  usage.resetMemoryPace(); usage.resetMemoryUsage();
  const quick = { maxWaitMs: 300, sleep: async () => { await new Promise((r) => setTimeout(r, 1)); } };
  const admin15 = [];
  for (let i = 0; i < 15; i++) admin15.push(await usage.reserveAiRequest("assist", { cap: 500, pace: quick }));
  const sixteenth = await usage.reserveAiRequest("assist", { cap: 500, pace: quick });
  const counted = (await usage.memoryStore.read(usage.usageDay())).total;
  check("S4a the admin's requests: at most 15 in a rolling minute; the 16th waits briefly, then is refused with why, and is not counted",
    admin15.every((r) => r.allowed) && !sixteenth.allowed && /limit of 15 requests a minute/.test(sixteenth.why ?? "") && counted === 15, { sixteenth, counted });
  usage.resetMemoryPace();
  for (let i = 0; i < 10; i++) await usage.reserveAiRequest("assist", { cap: 500, pace: quick });
  const auto11 = await usage.paceAutomaticSend({ gapMs: 0, ...quick });
  const adminMore = [];
  for (let i = 0; i < 6; i++) adminMore.push(await usage.reserveAiRequest("assist", { cap: 500, pace: quick }));
  check("S4b automatic requests stop at 10 in the minute (5 kept for the admin), and the admin still has room up to 15",
    !auto11.ok && adminMore.filter((r) => r.allowed).length === 5 && !adminMore[5].allowed, { auto11, admin: adminMore.map((r) => r.allowed) });
  usage.resetMemoryPace();
  const none = { maxWaitMs: 0, sleep: async () => {} };
  const mixed = await Promise.all([
    ...Array.from({ length: 30 }, () => usage.reserveAiRequest("assist", { cap: 500, pace: none }).then((r) => ({ who: "admin", ok: r.allowed }))),
    ...Array.from({ length: 20 }, () => usage.paceAutomaticSend({ gapMs: 0, ...none }).then((r) => ({ who: "auto", ok: r.ok }))),
  ]);
  const grantedAll = mixed.filter((m) => m.ok).length, grantedAuto = mixed.filter((m) => m.ok && m.who === "auto").length;
  check("S4c 50 requests at once (admin and automatic, no waiting): at most 15 granted, at most 10 of them automatic", grantedAll <= 15 && grantedAll >= 10 && grantedAuto <= 10, { grantedAll, grantedAuto });
  usage.resetMemoryPace();
  const { retryingFetch } = await import("@/lib/cms/importer/pacing");
  let sends = 0;
  const flaky = (async () => { sends++; return sends < 3 ? new Response("{}", { status: 503 }) : new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
  await usage.reserveAiRequest("import", { cap: 500, pace: quick }); // the first send's place, as Smart intake takes it
  const rf = retryingFetch(flaky, { retries: 2, backoffMs: [1], sleep: async () => {}, reserve: (f) => usage.reserveAiRequest(f, { cap: 500, pace: quick }) });
  const rr = await rf.fetch("https://example.invalid/ai");
  const afterResends = (await usage.memoryStore.read(usage.usageDay())).import;
  check("S4d every resend takes its own place under the ceiling", rr.status === 200 && sends === 3 && rf.stats.retried === 2 && afterResends === 3, { sends, stats: rf.stats, afterResends });
  usage.resetMemoryPace();
  for (let i = 0; i < 15; i++) await usage.reserveAiRequest("assist", { cap: 500, pace: quick });
  const { GeminiExtractionProvider } = await import("@/intelligence/gemini-extraction-provider");
  let legacySends = 0;
  const legacy = new GeminiExtractionProvider({ apiKey: "test-key", fetchFn: (async () => { legacySends++; return new Response("{}", { status: 200 }); }) as unknown as typeof fetch } as never);
  const lr = await legacy.extractFromSections([{ type: "dates", heading: "Dates", text: "Last date 09.02.2099" }] as never, "https://ibps.in/x");
  check("S4e the older draft builder's Gemini requests take a place first; with the minute full, nothing is sent",
    legacySends === 0 && JSON.stringify(lr) === "{}" && /not sent/.test(String((legacy as unknown as { lastError: Error | null }).lastError?.message ?? "")), { legacySends, err: (legacy as unknown as { lastError: Error | null }).lastError?.message });
  const { callAiJson } = await import("@/lib/cms/ai-assist");
  let assistSends = 0;
  const ar = await callAiJson({ prompt: "x", apiKey: "test-key", fetchFn: (async () => { assistSends++; return new Response("{}"); }) as unknown as typeof fetch } as never);
  check("S4f AI Assist says the per-minute limit, not the daily one, when the minute is full",
    !ar.ok && /15 requests a minute/.test((ar as { reason?: string }).reason ?? "") && assistSends === 0, { ar, assistSends });
  usage.usePaceStore(null);
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
