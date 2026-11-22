// Pre-R1 corrections C1–C6 (owner-approved, 22 Nov 2026): positive and negative cases for each, and the Grab and the
// portal collector agreeing on the same synthetic items. Offline: constructed pages, stand-in fetches and local
// stand-in servers only (127.0.0.1 through a stub resolver); no outside network, no AI, no database.

import "./helpers/no-database";
import http from "node:http";
import type { AddressInfo } from "node:net";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { suite, test, assert } from "../intelligence/suite";
import { extractLinks } from "@/intelligence/discovery";
import { parseHtmlLinks } from "@/intelligence/multi-source/adapters/html-link-adapter";
import { labelledLastDate, labelledLastDates, rowLastDate } from "@/lib/cms/discovery/dates";
import { leadDeadline, nonRecruitment, NON_RECRUITMENT_LABEL } from "@/lib/cms/discovery/lead-facts";
import { recogniseOrganisation, discoverFromPage, type FoundJob } from "@/lib/cms/importer/discover";
import { rowDateOf, type Lead } from "@/lib/cms/discovery/repository";
import { attention, classify, unclearList } from "@/app/admin/cms/discovery/lead-view";
import { FoundRow } from "@/app/admin/cms/import/DiscoverPanel";
import { handoffJob } from "@/app/admin/cms/import/handoff";
import { fetchSource, isNonPublicAddress, type FetchedSource, type Resolver } from "@/lib/cms/importer/fetch-source";
import type { FetchOne } from "@/lib/cms/importer/listing-fetch";
import type { MultiSourceConfig } from "@/intelligence/multi-source/types";


const page = (url: string, body: string, type = "text/html"): FetchedSource => ({ ok: true, finalUrl: url, contentType: type, bytes: Buffer.from(body) });
const noRobots: FetchedSource = { ok: false, error: "The site answered HTTP 404" };
const grab = (url: string, body: string, jobs: Parameters<typeof discoverFromPage>[0]["jobs"] = [], today = "2026-11-22") =>
  discoverFromPage({ url, jobs, today, fetchSourceFn: async (u) => (u.endsWith("/robots.txt") ? noRobots : page(u, body)) });
const SR: MultiSourceConfig = { id: "sr-test", name: "SR (test)", type: "HTML_LINKS", url: "https://portal.example/latest", tier: 5, enabled: true };
/** What the collector stores as an item's last date: its row read through the adapter, as collector.ts does. */
const collectorDates = (html: string) => Object.fromEntries(parseHtmlLinks(SR, html, { keepUnknownOrg: true, keepUpdates: true }).map((d) => [d.href, rowLastDate(d.title, d.rowText, d.rowTextEnds) ?? null]));

const baseLead = (over: Partial<Lead>): Lead => ({
  id: "l1", key: "k", kind: "NEW", title: "Lecturer Recruitment 2099 by BPSC", organizationId: null, organizationName: null, notificationNumber: null,
  status: "NEW", statusReason: null, notes: null,
  match: { kind: "UNRESOLVED", recruitmentId: null, reason: null, confidence: null, candidates: [] }, relatedLeads: [],
  firstSeenAt: "2026-11-22T00:00:00Z", lastSeenAt: "2026-11-22T00:00:00Z", seenRuns: 1, sources: [], ...over,
} as unknown as Lead);

// ── C1 ──
suite("C1: an organisation the CMS holds under several IDs is unclear, never guessed");
const TWIN = [{ organizationId: "bpsc", organizationName: "Bihar Public Service Commission" }, { organizationId: "bihar-psc", organizationName: "Bihar Public Service Commission" }];
test("C1-1 a tie gives no ID, and lists every tied CMS ID in order", () => {
  const r = recogniseOrganisation("Lecturer Recruitment 2099 by BPSC Online Form", TWIN);
  assert.equal(r.how, "AMBIGUOUS");
  assert.equal(r.organizationId, null);
  assert.deepEqual(r.unclearIds, ["bihar-psc", "bpsc"], "in ID order");
});
test("C1-2 the inbox says 'organisation unclear — held under 2 CMS organisations', never 'not an organisation in the CMS'", () => {
  const lead = baseLead({ organizationName: "Bihar Public Service Commission", organizationUnclear: [{ id: "bpsc", name: "Bihar Public Service Commission" }, { id: "bihar-psc", name: "Bihar Public Service Commission" }] });
  const notes = attention(lead).join(" | ");
  assert.match(notes, /fits 2 CMS organisations equally \(Bihar Public Service Commission \(bpsc\) or Bihar Public Service Commission \(bihar-psc\)\): none was chosen/);
  assert.doesNotMatch(notes, /not an organisation in the CMS/);
  assert.equal(classify(lead).label, "New job · organisation unclear");
  assert.equal(unclearList(lead.organizationUnclear!), "Bihar Public Service Commission (bpsc) or Bihar Public Service Commission (bihar-psc)");
});
test("C1-3 negatives: a body the CMS has no ID for still says 'not in the CMS'; an unknown one 'not recognised'", () => {
  assert.match(attention(baseLead({ organizationName: "Kerala Water Authority" })).join(" "), /not an organisation in the CMS yet/);
  assert.equal(classify(baseLead({ organizationName: "Kerala Water Authority" })).label, "New job · organisation not in the CMS");
  assert.match(attention(baseLead({})).join(" "), /organisation was not recognised/);
});
test("C1-4 the hand-off of an unclear lead pre-fills no organisation (none is chosen for the admin)", () => {
  const p = handoffJob({ title: "Lecturer Recruitment 2099 by BPSC", organizationId: null, organizationName: "Bihar Public Service Commission" });
  assert.equal(p.organizationId, "");
  assert.equal(p.organizationName, "");
});
test("C1-5 the Grab shows the same: unclear, both IDs, none chosen; no ID set on the item", async () => {
  const out = await grab("https://portal.example/latest", `<ul><li><a href="/l">Lecturer Recruitment 2099 by BPSC Online Form</a></li></ul>`, [{ id: "j1", title: "BPSC 71st CCE 2026", ...TWIN[0] }, { id: "j2", title: "Bihar PSC AE 2026", ...TWIN[1] }]);
  assert.ok(out.ok);
  const f = out.found[0];
  assert.equal(f.organizationId, undefined);
  assert.deepEqual(f.organizationUnclearIds, ["bihar-psc", "bpsc"]);
  assert.match(renderToStaticMarkup(<FoundRow f={f} onPick={() => {}} />), /organisation unclear — held under 2 CMS organisations \(Bihar Public Service Commission \(bihar-psc\) or Bihar Public Service Commission \(bpsc\)\): none chosen/);
});

// ── C2 ──
suite("C2: a last date from the item's own row only");
const ROWS = `<ul>
<li><a href="https://portal.example/a">Alpha Clerk Recruitment 2099 Online Form</a> Last Date : 15/01/2099</li>
<li><a href="https://portal.example/b">Beta Teacher Recruitment 2099 Online Form</a></li>
<li><a href="https://portal.example/c">Gamma Driver Recruitment 2026 Online Form | Last Date : 10/11/2026</a></li>
<li><a href="https://portal.example/d">Delta Nurse Recruitment 2099 Online Form</a> Last Date : 20/02/2099 <a href="https://portal.example/d-apply">Apply Online Link Here</a></li>
<li>Last Date : 05/03/2099 <a href="https://portal.example/e">Epsilon Guard Recruitment 2099 Online Form</a></li>
</ul>
<table><tr><td><a href="https://portal.example/f">Zeta Officer Recruitment 2099 Online Form</a></td><td>Last Date : 09/09/2099</td></tr></table>
<p><a href="https://portal.example/g">Eta Engineer Recruitment 2099 Online Form</a> posted 01/11/2026<br>Last Date : 30/12/2099</p>`;
test("C2-1 extractLinks says where each row's text stopped", () => {
  const by = Object.fromEntries(extractLinks(ROWS, "https://portal.example/").map((l) => [l.href, l]));
  assert.equal(by["https://portal.example/a"].afterEnds, "ROW_END");
  assert.equal(by["https://portal.example/d"].afterEnds, "NEXT_LINK");
  assert.equal(by["https://portal.example/b"].after, undefined);
});
test("C2-2 a date printed after the link, to the row's end, is the item's (SarkariResult-style rows with the date outside the link)", () => {
  const d = collectorDates(ROWS);
  assert.equal(d["https://portal.example/a"], "2099-01-15");
  assert.equal(d["https://portal.example/c"], "2026-11-10", "inside the link text, as on the real SarkariResult page");
});
test("C2-3 never borrowed: no row date leaks to the next item; a date before a link, in another cell or after a line break is not taken", () => {
  const d = collectorDates(ROWS);
  assert.equal(d["https://portal.example/b"], null, "the next row's date is not Beta's");
  assert.equal(d["https://portal.example/e"], null, "a date before the link is never taken");
  assert.equal(d["https://portal.example/f"], null, "another table cell: ownership not certain, so UNKNOWN");
  assert.equal(d["https://portal.example/g"], null, "after a line break: another line, so UNKNOWN");
});
test("C2-4 conservative: text cut off by the next link in the same row gives no date (it may be that link's own words)", () => {
  assert.equal(collectorDates(ROWS)["https://portal.example/d"], null);
});
test("C2-5 the Grab and the collector agree on every synthetic item (last date and applications)", async () => {
  const out = await grab("https://portal.example/latest", ROWS);
  assert.ok(out.ok);
  const d = collectorDates(ROWS);
  const grabbed = Object.fromEntries(out.found.map((f) => [f.url, f.lastDate ?? null]));
  for (const [href, date] of Object.entries(grabbed)) assert.equal(date, d[href] ?? null, href);
  assert.ok(Object.keys(grabbed).length >= 6, JSON.stringify(Object.keys(grabbed)));
  assert.equal(out.found.find((f) => f.url.endsWith("/c"))?.applications, "LAST_DATE_PASSED");
  assert.equal(out.found.find((f) => f.url.endsWith("/a"))?.applications, "OPEN");
  assert.equal(out.found.find((f) => f.url.endsWith("/d"))?.date, undefined, "no date shown from text that may be the next link's");
});
test("C2-6 stored row dates: only a marked value counts toward the lead's deadline; an older unmarked one is shown, never used", () => {
  assert.deepEqual(rowDateOf("last-date:2099-01-15"), { nearbyDate: "2099-01-15", rowLastDate: "2099-01-15" });
  assert.deepEqual(rowDateOf("2026-11-01"), { nearbyDate: "2026-11-01", rowLastDate: null });
  assert.deepEqual(rowDateOf(null), { nearbyDate: null, rowLastDate: null });
  assert.deepEqual(rowDateOf("last-date-conflict:2099-01-15,2099-01-20"), { nearbyDate: null, rowLastDate: null, rowDateConflict: ["2099-01-15", "2099-01-20"] });
  const lead = { kind: "NEW" as const, title: "Alpha Clerk Recruitment 2099 Online Form", sources: [{ titleSeen: "Alpha Clerk Recruitment 2099 Online Form", rowLastDate: "2099-01-15" }] };
  assert.equal(leadDeadline(lead, "2026-11-22").state, "OPEN");
  assert.equal(leadDeadline({ ...lead, sources: [{ titleSeen: lead.title, rowLastDate: null }] }, "2026-11-22").state, "UNKNOWN");
  assert.equal(leadDeadline({ ...lead, sources: [{ titleSeen: lead.title, rowLastDate: "2026-11-10" }] }, "2026-11-22").state, "LAST_DATE_PASSED");
});

// ── C3 ──
suite("C3: 'Last Date' more than once");
test("C3-1 a repeated label gives its date", () => {
  assert.equal(labelledLastDate("SSC CGL 2026 Online Form Last Date Extended Last Date : 31/12/2099"), "2099-12-31");
  assert.equal(labelledLastDate("Last Date Extended to 20/11/2026"), "2026-11-20");
  assert.equal(labelledLastDate("Last Date : 13/11/2026 | Last Date : 13/11/2026"), "2026-11-13", "the same date twice");
});
test("C3-2 contradictory labels are not resolved silently: no date (UNKNOWN), both dates still readable", () => {
  assert.equal(labelledLastDate("Last Date : 10/11/2026 | Last Date : 20/11/2026"), undefined);
  assert.deepEqual(labelledLastDates("Last Date : 10/11/2026 | Last Date : 20/11/2026"), ["2026-11-10", "2026-11-20"]);
  assert.equal(leadDeadline({ kind: "NEW", title: "X Recruitment 2026 Last Date : 10/11/2026 | Last Date : 20/11/2026", sources: [] }, "2026-11-15").state, "UNKNOWN");
});
test("C3-3 exam, admit-card and posting dates are never a last date; 'District Wise' gives none", () => {
  assert.equal(labelledLastDate("Exam Date : 12/12/2026 | Admit Card : 01/12/2026"), undefined);
  assert.equal(labelledLastDate("Last Date : District Wise, posted 05/11/2026"), undefined);
  assert.equal(labelledLastDate("Last Date Extended Exam Date : 05/01/2027"), undefined);
  assert.equal(labelledLastDate(undefined), undefined);
});
test("C3-4 a link text with its own label decides alone, even against the text after it", () => {
  assert.equal(rowLastDate("X Recruitment | Last Date : 10/11/2026", "Last Date : 20/11/2026", "ROW_END"), "2026-11-10");
  assert.equal(rowLastDate("X Recruitment", "Last Date : 20/11/2026", "ROW_END"), "2026-11-20");
  assert.equal(rowLastDate("X Recruitment", "Last Date : 20/11/2026", "LIMIT"), undefined);
});

// ── C4 ──
suite("C4: admissions and scholarships are not recruitments; educational recruitment still is");
const NOT_RECRUITMENT: Array<[string, string]> = [
  ["B.Ed Admission 2099 Online Form", "ADMISSION"], ["Navodaya Vidyalaya Class 6 Admission 2027 Online Form", "ADMISSION"],
  ["NEET UG Counselling 2026 Registration", "ADMISSION"], ["University Entrance Test 2027 Online Form", "ADMISSION"],
  ["Post Matric Scholarship 2099 Apply Online", "SCHOLARSHIP"], ["National Scholarship Portal 2026 Registration", "SCHOLARSHIP"],
  ["Bihar Pre Matric Scholarship Online Form 2026", "SCHOLARSHIP"], ["Post Graduate Scholarship Scheme for Single Girl Child 2026", "SCHOLARSHIP"],
];
const STILL_RECRUITMENT = [
  "Andhra University Assistant Professor Recruitment 2026", "KVS PGT TGT Teacher Recruitment 2026 Online Form",
  "Post Graduate Teacher PGT Recruitment 2026", "Scholarship Section Assistant Recruitment 2026", "University Admission Officer Recruitment 2026",
  "Navodaya Vidyalaya Non Teaching Post Online Form 2026", "College Lecturer Recruitment 2026", "NIT Faculty Recruitment 2026 Apply Offline",
  "School Principal Vacancy 2026", "Junior Research Fellow Vacancy 2026", "Post Basic B.Sc Nursing Tutor Recruitment 2026",
];
test("C4-1 admission, entrance-test, counselling and scholarship notices are not recruitments, each with its own label", () => {
  for (const [t, k] of NOT_RECRUITMENT) assert.equal(nonRecruitment(t), k, t);
  assert.equal(NON_RECRUITMENT_LABEL.SCHOLARSHIP, "Scholarship — not a recruitment");
});
test("C4-2 recruitment by schools, colleges and universities stays a recruitment, whatever educational words it has", () => {
  for (const t of STILL_RECRUITMENT) assert.equal(nonRecruitment(t), null, t);
});
test("C4-3 the Grab and the inbox label the same items the same way", async () => {
  const titles = [...NOT_RECRUITMENT.map(([t]) => t), ...STILL_RECRUITMENT, "UGC NET December 2099 Online Form"];
  const html = `<ul>${titles.map((t, i) => `<li><a href="https://portal.example/i${i}">${t}</a></li>`).join("")}</ul>`;
  const out = await grab("https://portal.example/latest", html);
  assert.ok(out.ok);
  for (const f of out.found) {
    const inbox = classify(baseLead({ title: f.title, kind: f.kind }));
    const n = nonRecruitment(f.title);
    assert.equal(f.nonRecruitment ?? null, n, f.title);
    if (n && n !== "ELIGIBILITY_EXAM") {
      assert.equal(inbox.label, NON_RECRUITMENT_LABEL[n], f.title);
      assert.match(renderToStaticMarkup(<FoundRow f={f} onPick={() => {}} />), new RegExp(NON_RECRUITMENT_LABEL[n]), f.title);
    }
  }
  assert.ok(out.found.some((f) => f.nonRecruitment === "SCHOLARSHIP") && out.found.some((f) => f.nonRecruitment === "ADMISSION"), "both kinds reached the Grab");
});

// ── C5 ──
suite("C5: each Grab action names its item");
const F = (title: string, url: string): FoundJob => ({ title, url, kind: "NEW", applications: "UNKNOWN", official: false, match: "UNRESOLVED", matchReason: null, maybe: [] });
test("C5-1 every 'Smart intake →' button has an accessible name with its item's title; the names are distinct; it stays a button", () => {
  const rows = [F("Alpha Clerk Recruitment 2099", "https://p.example/a"), F("Beta Teacher Recruitment 2099", "https://p.example/b")];
  const html = rows.map((f) => renderToStaticMarkup(<FoundRow f={f} onPick={() => {}} />));
  const names = html.map((h) => /<button aria-label="([^"]+)"[^>]*>Smart intake →<\/button>/.exec(h)?.[1]);
  assert.deepEqual(names, ["Open “Alpha Clerk Recruitment 2099” in Smart intake", "Open “Beta Teacher Recruitment 2099” in Smart intake"]);
  assert.notEqual(names[0], names[1]);
  for (const h of html) assert.doesNotMatch(h, /tabindex="-1"/);
});

// ── C6 ──
suite("C6: the Grab checks every address before requesting it");
/** A stand-in that answers a redirect chain the way the safe fetch does, asking beforeRedirect first. */
const chainFetch = (chain: Record<string, string>, pages: Record<string, string>, robots: Record<string, string | null>, seen: string[]): FetchOne => async (u, o) => {
  seen.push(u);
  const url = new URL(u);
  if (url.pathname === "/robots.txt") {
    const r = robots[url.origin];
    return r === undefined ? noRobots : r === null ? { ok: false, error: "The site took too long to answer" } : page(u, r, "text/plain");
  }
  let cur = url;
  for (let i = 0; i < 5 && chain[cur.toString()]; i++) {
    const next = new URL(chain[cur.toString()], cur);
    const why = await o?.beforeRedirect?.(next, cur);
    if (why) return { ok: false, refused: true, error: why };
    seen.push(next.toString());
    cur = next;
  }
  return pages[cur.toString()] ? page(cur.toString(), pages[cur.toString()]) : { ok: false, error: "The site answered HTTP 404" };
};
const LIST = `<ul><li><a href="/x">Alpha Clerk Recruitment 2099 Online Form</a></li></ul>`;
const grabWith = (url: string, f: FetchOne) => discoverFromPage({ url, jobs: [], today: "2026-11-22", fetchSourceFn: f });
test("C6-1 a same-site redirect allowed by robots.txt is followed", async () => {
  const seen: string[] = [];
  const out = await grabWith("https://p.example/latestjob.php", chainFetch({ "https://p.example/latestjob.php": "/latestjob/" }, { "https://p.example/latestjob/": LIST }, { "https://p.example": "User-agent: *\nDisallow: /admin/" }, seen));
  assert.ok(out.ok, JSON.stringify(out));
  assert.equal(out.ok && out.page, "https://p.example/latestjob/");
});
test("C6-2 a destination robots.txt disallows is refused before it is requested", async () => {
  const seen: string[] = [];
  const out = await grabWith("https://p.example/latestjob.php", chainFetch({ "https://p.example/latestjob.php": "/private/list" }, { "https://p.example/private/list": LIST }, { "https://p.example": "User-agent: *\nDisallow: /private/" }, seen));
  assert.equal(out.ok, false);
  if (!out.ok) assert.match(out.error, /robots\.txt asks crawlers not to read/);
  assert.equal(seen.includes("https://p.example/private/list"), false, seen.join());
});
test("C6-3 another site, https to http, a loop, and an unreadable robots.txt are refused; nothing past them is requested", async () => {
  const cases: Array<[string, Record<string, string>, Record<string, string | null>, RegExp, string]> = [
    ["https://p.example/go", { "https://p.example/go": "https://elsewhere.example/list" }, { "https://p.example": "" }, /another site \(elsewhere\.example\).*give that address itself/, "https://elsewhere.example/list"],
    ["https://p.example/go", { "https://p.example/go": "http://p.example/list" }, { "https://p.example": "" }, /https to http/, "http://p.example/list"],
    ["https://p.example/l1", { "https://p.example/l1": "/l2", "https://p.example/l2": "/l1" }, { "https://p.example": "" }, /loop/, ""],
    ["https://p.example/list", {}, { "https://p.example": null }, /robots\.txt could not be read/, "https://p.example/list"],
  ];
  for (const [start, chain, robots, why, never] of cases) {
    const seen: string[] = [];
    const out = await grabWith(start, chainFetch(chain, { "https://p.example/list": LIST, "http://p.example/list": LIST, "https://elsewhere.example/list": LIST }, robots, seen));
    assert.equal(out.ok, false, start);
    if (!out.ok) assert.match(out.error, why, start);
    if (never) assert.equal(seen.includes(never), false, `${start}: ${seen.join()}`);
    assert.equal(seen.some((u) => u.includes("elsewhere.example")), false, seen.join());
  }
});
test("C6-4 a fetch that ends at an address it never checked first is not used", async () => {
  const sneaky: FetchOne = async (u) => (u.endsWith("/robots.txt") ? noRobots : page("https://p.example/elsewhere", LIST));
  const out = await grabWith("https://p.example/list", sneaky);
  assert.equal(out.ok, false);
  if (!out.ok) assert.match(out.error, /not checked before it was requested/);
});

// Through the real safe fetch: local stand-in servers on 127.0.0.1 (reached only through a stub resolver).
const hits: string[] = [];
let ROUTES: Record<string, { status: number; headers?: Record<string, string>; body?: string }> = {};
const server = http.createServer((req, res) => {
  const host = String(req.headers.host ?? "").replace(/:\d+$/, "");
  hits.push(`${host} ${req.url}`);
  const r = ROUTES[`${host} ${req.url}`] ?? { status: 404 };
  res.writeHead(r.status, r.headers ?? {}); res.end(r.body ?? "");
});
const ready = new Promise<number>((r) => server.listen(0, "127.0.0.1", () => r((server.address() as AddressInfo).port)));
const resolve: Resolver = async (h) => { if (["g.test", "other.test"].includes(h)) return ["127.0.0.1"]; throw new Error("ENOTFOUND"); };
const real: FetchOne = (u, o) => fetchSource(u, { ...o, resolve, isBlocked: (ip) => ip !== "127.0.0.1" && isNonPublicAddress(ip) });
test("C6-5 real safe fetch: a redirect to a disallowed path and to another site are refused before either is requested; an allowed one is read", async () => {
  const port = await ready;
  const o = `http://g.test:${port}`;
  ROUTES = {
    "g.test /robots.txt": { status: 200, headers: { "content-type": "text/plain" }, body: "User-agent: *\nDisallow: /private/\n" },
    "g.test /a": { status: 302, headers: { location: "/private/list" } },
    "g.test /b": { status: 301, headers: { location: `http://other.test:${port}/list` } },
    "g.test /c": { status: 301, headers: { location: "/list" } },
    "g.test /list": { status: 200, headers: { "content-type": "text/html" }, body: LIST },
    "g.test /private/list": { status: 200, headers: { "content-type": "text/html" }, body: LIST },
    "other.test /list": { status: 200, headers: { "content-type": "text/html" }, body: LIST },
  };
  hits.length = 0;
  const a = await grabWith(`${o}/a`, real);
  assert.equal(a.ok, false);
  assert.equal(hits.includes("g.test /private/list"), false, hits.join());
  hits.length = 0;
  const b = await grabWith(`${o}/b`, real);
  assert.equal(b.ok, false);
  assert.equal(hits.some((h) => h.startsWith("other.test")), false, hits.join());
  hits.length = 0;
  const c = await grabWith(`${o}/c`, real);
  assert.ok(c.ok, JSON.stringify(c));
  assert.deepEqual(hits, ["g.test /robots.txt", "g.test /c", "g.test /list"]);
  server.close();
});

suite("C2: one link on several rows of a page");
const TWICE = `<ul>
<li><a href="https://portal.example/je">JE Online Form 2026 (Re Open) | Last Date : 17/12/2026</a></li>
<li><a href="https://portal.example/net">NET December 2026 Correction / Edit Form</a></li>
<li><a href="https://portal.example/je">JE Online Form 2026 | Last Date : 14/09/2026</a></li>
<li><a href="https://portal.example/net">NET December 2026 Online Form | Last Date : 31/12/2026</a></li>
</ul>`;
test("C2-7 rows that print different last dates for one link give none (said, not resolved); an undated row never takes a later row's date (borrowing fix)", async () => {
  const out = await grab("https://portal.example/latest", TWICE);
  assert.ok(out.ok);
  const je = out.found.find((f) => f.url.endsWith("/je"))!, net = out.found.find((f) => f.url.endsWith("/net"))!;
  // The shown row is the re-opening, and its own link text prints 17/12/2026: that date is its own (owner rule 5).
  // The original form's 14/09/2026 on the same link is another announcement's and is not mixed in.
  assert.equal(je.lastDate, "2026-12-17");
  assert.equal(je.applications, "OPEN");
  assert.equal(je.lastDateConflict, undefined);
  // Rows of one link whose dates are printed after the link (not in its text) and disagree: a conflict, no date.
  const after = await grab("https://portal.example/latest", `<ul><li><a href="https://portal.example/x">X Online Form 2026</a> Last Date : 10/11/2026</li><li><a href="https://portal.example/x">X Online Form 2026</a> Last Date : 20/11/2026</li></ul>`);
  assert.ok(after.ok);
  const x = after.found[0];
  assert.equal(x.lastDate, undefined);
  assert.deepEqual(x.lastDateConflict, ["2026-11-10", "2026-11-20"]);
  assert.match(renderToStaticMarkup(<FoundRow f={x} onPick={() => {}} />), /print different last dates .*none is taken/);
  // The correction form row (shown, no date of its own) shares its link with the online form row: it is not given
  // that row's date (owner decision, 22 Nov 2026). The date printed elsewhere is said, never taken.
  assert.equal(net.lastDate, undefined);
  assert.equal(net.applications, "UNKNOWN");
  assert.deepEqual(net.lastDateAmbiguous, ["2026-12-31"]);
  assert.match(renderToStaticMarkup(<FoundRow f={net} onPick={() => {}} />), /listed for more than one announcement.*none is taken/);
});
