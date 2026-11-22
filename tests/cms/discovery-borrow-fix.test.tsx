// The deadline-borrowing fix (owner-approved, 22 Nov 2026): a listing row's deadline comes from that row only. Rows
// that share a link are not the same announcement because of it, and never lend or borrow a date. Constructed rows in
// the saved SarkariResult layouts (public listing titles from the 21 Nov spot-check); no network, no AI, no database.

import "./helpers/no-database";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import { parseHtmlLinks } from "@/intelligence/multi-source/adapters/html-link-adapter";
import { linkRowsDate, type LinkRow } from "@/lib/cms/discovery/dates";
import { leadDeadline } from "@/lib/cms/discovery/lead-facts";
import { rowDateOf, type Lead } from "@/lib/cms/discovery/repository";
import { eligibility, priorityOrder } from "@/lib/cms/discovery/prepare-rules";
import { attention } from "@/app/admin/cms/discovery/lead-view";
import { discoverFromPage, type FoundJob } from "@/lib/cms/importer/discover";
import { FoundRow } from "@/app/admin/cms/import/DiscoverPanel";
import type { FetchedSource } from "@/lib/cms/importer/fetch-source";
import type { MultiSourceConfig } from "@/intelligence/multi-source/types";

const URL0 = "https://portal.example/latest";
const SRC: MultiSourceConfig = { id: "bf", name: "BF (test)", type: "HTML_LINKS", url: URL0, tier: 5, enabled: true };
const li = (href: string, title: string, after = "") => `<li><a href="https://portal.example/${href}">${title}</a>${after ? ` ${after}` : ""}</li>`;
const page = (...rows: string[]) => `<ul>${rows.join("\n")}</ul>`;

/** The collector's reading, as readSource does it: every row of the page read on its own, grouped by link. */
function collector(html: string) {
  const items = parseHtmlLinks(SRC, html, { keepUnknownOrg: true, keepUpdates: true });
  const rows = new Map<string, LinkRow[]>();
  for (const d of items) rows.set(d.href, [...(rows.get(d.href) ?? []), { linkText: d.title, after: d.rowText, afterEnds: d.rowTextEnds }]);
  return (href: string) => linkRowsDate(rows.get(`https://portal.example/${href}`) ?? []);
}
/** The Grab's reading of the same page: one item per link, the first row shown. */
async function grab(html: string): Promise<(href: string) => FoundJob | undefined> {
  const out = await discoverFromPage({ url: URL0, jobs: [], today: "2026-11-21",
    fetchSourceFn: async (u): Promise<FetchedSource> => (u.endsWith("/robots.txt") ? { ok: false, error: "The site answered HTTP 404" } : { ok: true, finalUrl: u, contentType: "text/html", bytes: Buffer.from(html) }) });
  assert.ok(out.ok, JSON.stringify(out));
  return (href) => out.ok ? out.found.find((f) => f.url === `https://portal.example/${href}`) : undefined;
}

// ── The four spot-check discrepancies, in their saved rows ──
const SPOT = page(
  li("ugc-net-2019", "NTA NET Correction Online Form 2018", "Last Date : 14/10/2018"),
  li("ugc-net-2019", "NTA UGC NET Online Form 2019"),
  li("mphc-2018", "MPHC English Stenographer Mains Online Form 2018", "Last Date : 09/09/2018"),
  li("mphc-2018", "MP High Court, Steno, Clerk, Translator Online Form 2018"),
  li("up-sch-2018", "UP Scholarship Correction / Edit Form 2018", "Last Date : 22/12/2018"),
  li("up-sch-2018", "UP Scholarship Online Form 2018 (Last Date Extended)"),
  li("upsc-pre-2025", "UPSC Civil Services IAS / IFS Pre Online Form 2025", "Extended"),
  li("upsc-pre-2025", "UPSC Civil Services IAS / IFS Pre Online Form 2025", "Last Date : 11/02/2025"),
);
suite("The four spot-check discrepancies (#23, #35, #42, #43)");
test("BF-1 #23 #35 #42: an undated row is not given the date of another announcement on its link (collector)", () => {
  const c = collector(SPOT);
  for (const [href, date] of [["ugc-net-2019", "2018-10-14"], ["mphc-2018", "2018-09-09"], ["up-sch-2018", "2018-12-22"]] as const) {
    const r = c(href);
    assert.equal(r.state, "AMBIGUOUS", href);
    assert.ok(r.state === "AMBIGUOUS" && r.dates.includes(date), href);
  }
});
test("BF-2 #43: a row printing only \"Extended\" is not given the original, superseded date (collector)", () => {
  const r = collector(SPOT)("upsc-pre-2025");
  assert.equal(r.state, "AMBIGUOUS");
});
test("BF-3 the Grab independently: the same four links show no date, and say why", async () => {
  const g = await grab(SPOT);
  // The shown row is each link's first on the page. Where that row's date is printed after its link (not in its link
  // text) and the link also stands for another announcement, the stored item cannot keep separate row dates: none
  // (owner rule 6), never the other row's.
  // Each shown row here is the first on the page; its own row decides.
  assert.equal(g("ugc-net-2019")!.title, "NTA NET Correction Online Form 2018");
  for (const href of ["ugc-net-2019", "mphc-2018", "up-sch-2018", "upsc-pre-2025"]) {
    const f = g(href)!;
    assert.equal(f.lastDate, undefined, href);
    assert.equal(f.applications, "UNKNOWN", href);
    assert.ok((f.lastDateAmbiguous?.length ?? 0) > 0, href);
    assert.match(renderToStaticMarkup(<FoundRow f={f} onPick={() => {}} />), /listed for more than one announcement.*none is taken/, href);
  }
});

// ── Every kind of shared link ──
suite("Shared links: originals, corrections, extensions, re-openings, years, mains and prelims");
const CASES: Array<{ name: string; rows: string[]; href: string; collector: string; grab: string | null }> = [
  { name: "original vs correction form", href: "a", rows: [li("a", "Alpha Online Form 2026", "Last Date : 10/11/2026"), li("a", "Alpha Correction / Edit Form 2026")], collector: "AMBIGUOUS", grab: null },
  { name: "original vs extension without a new date", href: "b", rows: [li("b", "Beta Online Form 2026", "Last Date : 10/11/2026"), li("b", "Beta Online Form 2026", "(Last Date Extended)")], collector: "AMBIGUOUS", grab: null },
  { name: "original vs extension with its new date", href: "c", rows: [li("c", "Gamma Online Form 2026", "Last Date : 10/11/2026"), li("c", "Gamma Online Form 2026 (Last Date Extended)", "Last Date : 30/11/2026")], collector: "CONFLICT", grab: null },
  { name: "original vs re-opened", href: "d", rows: [li("d", "Delta Online Form 2026", "Last Date : 10/11/2026"), li("d", "Delta Online Form 2026 Re Open", "Last Date : 05/12/2026")], collector: "CONFLICT", grab: null },
  { name: "different recruitment years", href: "e", rows: [li("e", "Eps Online Form 2025", "Last Date : 10/11/2025"), li("e", "Eps Online Form 2026")], collector: "AMBIGUOUS", grab: null },
  { name: "mains vs prelims", href: "f", rows: [li("f", "Zeta Mains Online Form 2026", "Last Date : 15/12/2026"), li("f", "Zeta Pre Online Form 2026", "Last Date : 10/03/2026")], collector: "CONFLICT", grab: null },
  { name: "the same announcement listed twice with conflicting dates", href: "g", rows: [li("g", "Eta Online Form 2026", "Last Date : 10/11/2026"), li("g", "Eta Online Form 2026", "Last Date : 12/11/2026")], collector: "CONFLICT", grab: null },
  { name: "the same announcement listed twice with the same date", href: "h", rows: [li("h", "Theta Online Form 2026", "Last Date : 10/11/2026"), li("h", "Theta Online Form 2026", "Last Date : 10/11/2026")], collector: "DATE:2026-11-10", grab: "2026-11-10" },
  { name: "a counselling notice sharing the link, no dates anywhere", href: "i", rows: [li("i", "Iota Online Form 2026"), li("i", "Iota Online Counselling 2026")], collector: "NONE", grab: null },
  { name: "one row, date after the link (kept)", href: "j", rows: [li("j", "Kappa Online Form 2026", "Last Date : 10/11/2026")], collector: "DATE:2026-11-10", grab: "2026-11-10" },
  { name: "the shown row prints its own date in its link text (kept, whatever its link's other rows say)", href: "k", rows: [li("k", "Lambda Online Form 2026 Re Open | Last Date : 05/12/2026"), li("k", "Lambda Online Form 2026", "Last Date : 10/11/2026")], collector: "CONFLICT", grab: "2026-12-05" },
];
for (const c of CASES) {
  test(`BF-S ${c.name}`, async () => {
    const html = page(...c.rows);
    const r = collector(html)(c.href);
    assert.equal(r.state === "DATE" ? `DATE:${r.date}` : r.state, c.collector, "collector");
    const f = (await grab(html))(c.href)!;
    assert.equal(f.lastDate ?? null, c.grab, "grab");
  });
}

// ── What the inbox, D3 and D4 receive ──
suite("The inbox deadline, D3 eligibility and D4 priority receive no borrowed date");
const lead = (over: Partial<Lead>): Lead => ({
  id: "l", key: "k", kind: "NEW", title: "X", organizationId: "ssc", organizationName: "SSC", notificationNumber: null, status: "NEW", statusReason: null, notes: null,
  match: { kind: "NONE", recruitmentId: null, reason: null, confidence: null, candidates: [] }, relatedLeads: [],
  firstSeenAt: "2026-11-01T00:00:00Z", lastSeenAt: "2026-11-21T00:00:00Z", seenRuns: 1, sources: [], links: [], ...over,
} as unknown as Lead);
const src = (titleSeen: string, stored: string | null) => ({ sourceId: "s", sourceName: "S", tier: 5, listingUrl: URL0, itemUrl: `${URL0}/x`, pdfUrl: null, titleSeen, official: false, firstSeenAt: "", lastSeenAt: "", seenRuns: 1, ...rowDateOf(stored) });
test("BF-D1 a stored ambiguity is read back, lends nothing (not even its first-seen title's date) and is said", () => {
  assert.deepEqual(rowDateOf("last-date-ambiguous:2018-10-14"), { nearbyDate: null, rowLastDate: null, rowDateAmbiguous: ["2018-10-14"] });
  const l = lead({ title: "NTA UGC NET Online Form 2019", sources: [src("NTA NET Correction Online Form 2018 | Last Date : 14/10/2018", "last-date-ambiguous:2018-10-14")] as never });
  assert.equal(leadDeadline(l, "2026-11-21").state, "UNKNOWN");
  assert.match(attention(l).join(" "), /listed on a portal for more than one announcement.*none is taken/);
});
test("BF-D2 a stored conflict lends nothing either; the lead's own title still gives its own date", () => {
  const conflicted = lead({ title: "Delta Online Form 2026", sources: [src("Delta Online Form 2026 Re Open | Last Date : 05/12/2026", "last-date-conflict:2026-11-10,2026-12-05")] as never });
  assert.equal(leadDeadline(conflicted, "2026-11-21").state, "UNKNOWN");
  const own = lead({ title: "Delta Online Form 2026 | Last Date : 10/11/2026", sources: [src("Delta Online Form 2026 Re Open | Last Date : 05/12/2026", "last-date-conflict:2026-11-10,2026-12-05")] as never });
  assert.equal(leadDeadline(own, "2026-11-21").lastDate, "2026-11-10", "the lead's own title");
});
test("BF-D3 D3: a lead whose only date would have been borrowed (and has passed) is not refused as 'last date passed'", () => {
  const l = lead({ title: "NTA UGC NET Online Form 2019", sources: [src("NTA NET Correction Online Form 2018 | Last Date : 14/10/2018", "last-date-ambiguous:2018-10-14")] as never });
  const e = eligibility(l, { today: "2026-11-21", preparations: [], manual: true, sourceCount: 1 });
  assert.ok(!("reason" in e) || (e as { reason?: string }).reason !== "LAST_DATE_PASSED", JSON.stringify(e));
});
test("BF-D4 D4: a borrowed future date does not move a lead up the preparation order", () => {
  const borrowed = lead({ id: "b", title: "Alpha Correction / Edit Form 2026", firstSeenAt: "2026-11-02T00:00:00Z", sources: [src("Alpha Online Form 2026 | Last Date : 25/11/2026", "last-date-ambiguous:2026-11-25")] as never });
  const dated = lead({ id: "d", title: "Beta Online Form 2026 | Last Date : 30/11/2026", firstSeenAt: "2026-11-03T00:00:00Z", sources: [src("Beta Online Form 2026 | Last Date : 30/11/2026", "last-date:2026-11-30")] as never });
  assert.deepEqual(priorityOrder([borrowed, dated], "2026-11-21").map((l) => l.id), ["d", "b"], "the dated lead first; the ambiguous one is not treated as due on 25 Nov");
});

test("BF-N a link on two rows where neither prints a \"Last Date\" keeps the shown row's own date shown (nothing to borrow)", async () => {
  const html = page(li("n", "Nu Recruitment 2026 Notification Out", "15/10/2026"), li("n", "Nu Recruitment 2026 Notification Out"));
  const f = (await grab(html))("n")!;
  assert.equal(f.date, "2026-10-15");
  assert.equal(f.lastDate, undefined);
  assert.equal(f.lastDateAmbiguous, undefined);
  assert.equal(f.lastDateConflict, undefined);
  assert.equal(collector(html)("n").state, "NONE");
});
