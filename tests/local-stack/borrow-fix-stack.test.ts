// ═══════════════════════════════════════════════════════════
// The deadline-borrowing fix through the real portal collector, lead store, inbox reading, D3 eligibility and D4 order
// (owner-approved, 22 Nov 2026). The in-memory database; constructed rows in the saved SarkariResult layouts served by
// a stand-in fetch. No outside network, no AI.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/borrow-fix-stack.test.ts
// ═══════════════════════════════════════════════════════════

import { boot, check, expectChecks, section, summary } from "./boot";

const S = { A: "A: stored rows", B: "B: what the inbox, D3 and D4 receive", C: "C: the Grab on the same page" };
expectChecks(S.A, [
  "A1 the four spot-check links are stored as ambiguous, with the dates printed, and give no deadline",
  "A2 a link listed once with its date after the link keeps that date; one listed twice with the same date keeps it",
  "A3 rows of one link that disagree are stored as a conflict and give no deadline",
]);
expectChecks(S.B, [
  "B1 no lead receives a date its own title and own rows did not print",
  "B2 D3 never refuses a lead for a passed date it did not print, and D4 never orders one by such a date",
]);
expectChecks(S.C, ["C1 the Grab and the collector agree on every lead whose title is the row the Grab shows"]);

const li = (href: string, title: string, after = "") => `<li><a href="https://portal.example/${href}">${title}</a>${after ? ` ${after}` : ""}</li>`;
const PAGE = `<html><body><ul>
${li("ugc-net-2019", "NTA NET Correction Online Form 2018", "Last Date : 14/10/2018")}
${li("ugc-net-2019", "NTA UGC NET Online Form 2019")}
${li("mphc-2018", "MPHC English Stenographer Mains Online Form 2018", "Last Date : 09/09/2018")}
${li("mphc-2018", "MP High Court, Steno, Clerk, Translator Online Form 2018")}
${li("up-sch-2018", "UP Scholarship Correction / Edit Form 2018", "Last Date : 22/12/2018")}
${li("up-sch-2018", "UP Scholarship Online Form 2018 (Last Date Extended)")}
${li("upsc-pre-2025", "UPSC Civil Services IAS / IFS Pre Online Form 2025", "Extended")}
${li("upsc-pre-2025", "UPSC Civil Services IAS / IFS Pre Online Form 2025", "Last Date : 11/02/2025")}
${li("kappa", "Kappa Clerk Online Form 2099", "Last Date : 10/01/2099")}
${li("theta", "Theta Guard Online Form 2099", "Last Date : 20/01/2099")}
${li("theta", "Theta Guard Online Form 2099", "Last Date : 20/01/2099")}
${li("delta", "Delta Nurse Online Form 2099", "Last Date : 10/01/2099")}
${li("delta", "Delta Nurse Online Form 2099 Re Open", "Last Date : 05/02/2099")}
${li("lambda", "Lambda Driver Online Form 2099 Re Open | Last Date : 05/02/2099")}
${li("lambda", "Lambda Driver Online Form 2099", "Last Date : 10/01/2099")}
</ul></body></html>`;

(async () => {
  let outside = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input);
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u)) { outside++; throw new Error(`blocked: ${u}`); }
    return realFetch(input, init);
  }) as typeof fetch;

  const { pg } = await boot();
  const { collectLeads, cmsJobs } = await import("@/lib/cms/discovery/collector");
  const { listLeads } = await import("@/lib/cms/discovery/repository");
  const { deadline } = await import("@/app/admin/cms/discovery/lead-view");
  const { eligibility, priorityOrder } = await import("@/lib/cms/discovery/prepare-rules");
  const { discoverFromPage } = await import("@/lib/cms/importer/discover");
  const { labelledLastDates } = await import("@/lib/cms/discovery/dates");

  const source = { id: "bf-portal", name: "Borrow-fix portal (test)", type: "HTML_LINKS" as const, url: "https://portal.example/latest", tier: 5 as const, enabled: true };
  const fetchOne = async (u: string) => (u.endsWith("/robots.txt")
    ? { ok: false as const, error: "The site answered HTTP 404" }
    : { ok: true as const, finalUrl: u, contentType: "text/html", bytes: Buffer.from(PAGE) });
  await collectLeads({ sources: [source], fetchSourceFn: fetchOne, sleep: async () => {}, now: new Date("2026-11-21T06:00:00Z") });
  const leads = await listLeads();
  const TODAY = "2026-11-21";
  const byLink = (h: string) => leads.find((l) => l.sources.some((s) => s.itemUrl.endsWith(`/${h}`)))!;
  const stored = async (h: string) => (await pg.query<{ nearby_date: string | null }>("SELECT nearby_date FROM discovery_lead_sources WHERE item_url LIKE $1", [`%/${h}`])).rows.map((r) => r.nearby_date);

  // ── A ──
  section(S.A);
  const four = { "ugc-net-2019": "2018-10-14", "mphc-2018": "2018-09-09", "up-sch-2018": "2018-12-22", "upsc-pre-2025": "2025-02-11" };
  const a1: Record<string, unknown> = {};
  let a1ok = true;
  for (const [h, date] of Object.entries(four)) {
    const l = byLink(h), st = await stored(h), d = deadline(l, TODAY);
    // The lead's own title may print its own date (the correction form's title does not here): only that may count.
    const ownTitle = labelledLastDates(l.title).length > 0;
    a1[h] = { title: l.title, stored: st, d: d.state, lastDate: d.lastDate };
    a1ok &&= st.length === 1 && st[0] === `last-date-ambiguous:${date}` && (ownTitle || d.state === "UNKNOWN");
  }
  check("A1 the four spot-check links are stored as ambiguous, with the dates printed, and give no deadline", a1ok, a1);
  check("A2 a link listed once with its date after the link keeps that date; one listed twice with the same date keeps it",
    JSON.stringify(await stored("kappa")) === JSON.stringify(["last-date:2099-01-10"]) && deadline(byLink("kappa"), TODAY).lastDate === "2099-01-10"
    && JSON.stringify(await stored("theta")) === JSON.stringify(["last-date:2099-01-20"]) && deadline(byLink("theta"), TODAY).lastDate === "2099-01-20",
    { kappa: await stored("kappa"), theta: await stored("theta") });
  const delta = byLink("delta");
  check("A3 rows of one link that disagree are stored as a conflict and give no deadline",
    // The re-opening is an update, so it is its own lead beside the original: each stores the link's conflict.
    (await stored("delta")).length >= 1 && (await stored("delta")).every((v) => v === "last-date-conflict:2099-01-10,2099-02-05")
    && leads.filter((l) => l.sources.some((x) => x.itemUrl.endsWith("/delta"))).every((l) => deadline(l, TODAY).state === "UNKNOWN"), { delta: await stored("delta"), d: deadline(delta, TODAY) });

  // ── B ──
  section(S.B);
  // A lead's date may come only from its own title, or from a source whose every row printed that same date.
  const fabricated: string[] = [];
  for (const l of leads) {
    const d = deadline(l, TODAY);
    if (!d.lastDate) continue;
    const own = labelledLastDates(l.title);
    const fromRows = l.sources.filter((s) => s.rowLastDate).map((s) => s.rowLastDate!);
    if (!own.includes(d.lastDate) && !fromRows.includes(d.lastDate)) fabricated.push(`${l.title}: ${d.lastDate}`);
  }
  check("B1 no lead receives a date its own title and own rows did not print", fabricated.length === 0 && leads.length >= 8, { fabricated, leads: leads.length });
  const refused = Object.keys(four).map((h) => eligibility(byLink(h), { today: TODAY, preparations: [], manual: true, sourceCount: 1 }))
    .filter((e) => (e as { reason?: string }).reason === "LAST_DATE_PASSED");
  const order = priorityOrder(leads, TODAY).map((l) => ({ title: l.title, date: deadline(l, TODAY).state === "OPEN" ? deadline(l, TODAY).lastDate : null }));
  const datedFirst = order.findIndex((o) => !o.date) === -1 || order.slice(order.findIndex((o) => !o.date)).every((o) => !o.date);
  check("B2 D3 never refuses a lead for a passed date it did not print, and D4 never orders one by such a date",
    refused.length === 0 && datedFirst && order.filter((o) => o.date).every((o) => fabricated.every((f) => !f.startsWith(o.title))), { refused, order });

  // ── C ──
  section(S.C);
  const g = await discoverFromPage({ url: "https://portal.example/latest", jobs: await cmsJobs(), today: TODAY, fetchSourceFn: fetchOne });
  const disagree: string[] = [];
  let compared = 0;
  for (const f of g.ok ? g.found : []) {
    const l = leads.find((x) => x.title === f.title && x.sources.some((s) => s.itemUrl === f.url));
    if (!l) continue;
    compared++;
    if ((f.lastDate ?? null) !== (deadline(l, TODAY).lastDate ?? null)) disagree.push(`${f.title}: Grab ${f.lastDate} vs inbox ${deadline(l, TODAY).lastDate}`);
  }
  check("C1 the Grab and the collector agree on every lead whose title is the row the Grab shows", g.ok && compared >= 5 && disagree.length === 0 && outside === 0, { compared, disagree, outside });

  globalThis.fetch = realFetch;
  summary();
})().catch((err) => { console.error(err); process.exit(1); });
