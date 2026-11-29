// ═══════════════════════════════════════════════════════════
// Job discovery, on demand: what a listing page announces
// ═══════════════════════════════════════════════════════════
//
// Server only. The admin gives the address of a listing page (a portal's
// "Bihar jobs" page, a commission's notices page). The page is fetched once,
// through the importer's safe fetch, if the site's robots.txt allows it. Its
// links are sorted into new recruitments and updates to existing ones, with
// the same rules the portal collector uses (link-rules.ts, Stage 1), and each
// is compared with the jobs already in the CMS with the collector's matching
// (match.ts). Nothing is saved, no AI is used, and nothing follows the links:
// the admin picks one and opens it in Smart intake, where a portal's page
// stays research.
//
// One page per request, no crawling, no logins.

import { extractLinks, extractNotificationNumber } from "@/intelligence/discovery";
import { detectOrgFromText } from "@/intelligence/multi-source/org-classifier";
import { ORG_NAMES } from "@/intelligence/org-registry";
import { classifyLink } from "@/lib/cms/discovery/link-rules";
import { isEligibilityExam } from "@/lib/cms/discovery/eligibility-exam";
import { matchLead, bodyWords, bodyAcronyms, titleAcronyms, VERIFIED_ALIASES, type CmsJob, type MatchKind } from "@/lib/cms/discovery/match";
import { fetchSource } from "@/lib/cms/importer/fetch-source";
import { fetchListing, type FetchOne } from "@/lib/cms/importer/listing-fetch";
import { hostOf } from "@/lib/cms/importer/trusted-domains";
import { TRUSTED_DOMAINS } from "@/lib/cms/importer/trusted-domains";
import { linkFlags } from "@/lib/cms/importer/links";
import { authorityOrganisationOf, headingFor, headingsOf, isGenericLinkText, linkRole, stripComments, type ListingHeading } from "@/lib/cms/discovery/listing-context";
import { cleanTitle } from "@/lib/cms/discovery/link-rules";
import type { CmsJobState } from "@/lib/cms/discovery/match";

export const MAX_FOUND = 60;

export interface FoundJob {
  title: string;
  url: string;
  /** NEW: a recruitment announced; UPDATE: an extension, result, admit card… of one. */
  kind: "NEW" | "UPDATE";
  /** A date printed in the link's own row (its text or what follows it), never a neighbour's; it may be a posting date. */
  date?: string;
  /** The last date the title (or its row) gives, labelled "Last Date": the portal's word, which an extension can change. */
  lastDate?: string;
  /** Whether that last date has passed, by today's date in India; UNKNOWN when none is given. Separate from being in the CMS. */
  applications: "OPEN" | "LAST_DATE_PASSED" | "UNKNOWN";
  /** C2: the different last dates this link's rows print; none is chosen. */
  lastDateConflict?: string[];
  /** This link is printed on several rows, not all with a last date of their own: the dates printed, none taken. */
  lastDateAmbiguous?: string[];
  /** The recruiting body's own site (a listed host or a government domain), or a portal. */
  official: boolean;
  /** A standalone eligibility exam (UGC NET, CTET, a TET or SET, GATE): kept and shown as found, never a recruitment. */
  eligibilityExam?: true;
  /** The organisation recognised from the title, when one was: the CMS's own organisations first, then the registry. */
  organizationId?: string;
  /** Also set, without an ID, for a common body the CMS has no job of yet: a name to read, never used to match. */
  organizationName?: string;
  /** CMS bodies the title fits equally well (the same acronym): none chosen, for the admin to decide. */
  organizationUnclear?: string[];
  /** Their CMS IDs, in the same order (C1). */
  organizationUnclearIds?: string[];
  /** Why it recruits no one (an eligibility exam, an admission or entrance test, a scholarship…), read as the inbox reads it (C4). */
  nonRecruitment?: NonRecruitment;
  /** The notice number printed in the title, when one was. */
  notificationNumber?: string;
  /** How it compares with the CMS's jobs, as the collector would match it. */
  match: MatchKind;
  matchReason: string | null;
  /** Jobs in the CMS this may already be, strongest first, each with why and its CMS state (R5). */
  maybe: Array<{ id: string; title: string; kind?: string; reason?: string; state?: CmsJobState }>;
  /**
   * R5: the recruitment as the page prints it (a heading with its advertisement number), with the links printed
   * under it (its notice, Apply, corrigendum, results…), instead of one job per link.
   */
  grouped?: true;
  links?: Array<{ text: string; url: string; role: ReturnType<typeof linkRole> }>;
  /** What the page says has happened since (an extension, a corrigendum, a result): a possible update, never applied. */
  updateSignals?: string[];
  /** Where the organisation came from: the title, or the official site the page is on (R5). */
  organizationFrom?: "TITLE" | "OFFICIAL_SITE";
  /** Jobs with a like title but another notice number: probably other recruitments, shown apart. */
  differentNotice?: Array<{ id: string; title: string; reason: string }>;
}

/** notJobs (R5): links that name no job (Apply, English, Corrigendum…) and sit under no recruitment heading: not shown as jobs. */
export interface DiscoverResult { ok: true; page: string; found: FoundJob[]; notJobs?: number }
export type DiscoverOutcome = DiscoverResult | { ok: false; error: string };

// robotsAllows lives in robots.ts (shared with the listing fetch, C6) and is re-exported here.
export { robotsAllows } from "@/lib/cms/importer/robots";

const STOP = new Set(["the", "and", "for", "of", "in", "out", "to", "on", "a", "check", "apply", "online", "notification", "recruitment", "vacancy", "vacancies", "posts", "post", "pdf", "link", "details", "now", "download", "form", "last", "date", "at", "with", "new"]);
/** A title's words, without years and filler; plus the initials of each run of words ("food safety officer" → "fso"). */
// Words most job titles share: they make initials ("food safety officer" →
// "fso") but do not count as a match on their own.
const GENERIC = new Set(["officer", "officers", "assistant", "junior", "senior", "exam", "examination", "manager", "grade", "group"]);

function words(s: string): { words: Set<string>; all: Set<string> } {
  const list = s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t) && !/^20\d{2}$/.test(t));
  const all = new Set(list.filter((t) => !GENERIC.has(t)));
  for (let i = 0; i < list.length; i++) {
    for (let n = 2; n <= 4 && i + n <= list.length; n++) all.add(list.slice(i, i + n).map((w) => w[0]).join(""));
  }
  return { words: new Set(list.filter((t) => !GENERIC.has(t))), all };
}

/** Jobs whose titles share the year and most of their words (or their initials) with the announcement. */
export function similarJobs(title: string, jobs: Array<{ id: string; title: string }>): Array<{ id: string; title: string }> {
  const a = words(title);
  const year = /\b20\d{2}\b/.exec(title)?.[0];
  return jobs.filter((j) => {
    if (year && !j.title.includes(year)) return false;
    const b = words(j.title);
    const shared = new Set([...a.words].filter((t) => b.all.has(t)).concat([...b.words].filter((t) => a.all.has(t))));
    return shared.size >= 2 && shared.size / Math.min(a.words.size, b.words.size) >= 0.5;
  }).slice(0, 3);
}

// A listed host, or a .gov.in site. Not every .nic.in site: NIC hosts portals
// for many bodies (pariksha.nic.in), so those count only when listed.
export const officialHost = (host: string | null) => !!host && (
  /\.gov\.in$/.test(host) || Object.values(TRUSTED_DOMAINS).flat().some((e) => host === e.host || host.endsWith(`.${e.host}`)));

// ── Dates in a listing row (listing finder, SarkariResult 10 Nov) ──
// The older readers look 100 characters either side of a link, which on a tight list is the previous row's
// "Last Date : 11/11/2026". The finder reads only the link's own text and what follows it in its row.
// The date readers are pure and shared with the inbox (discovery/dates.ts, D1).
import { firstDate, labelledLastDate, labelledLastDates, linkRowsDate, rowLastDate, todayInIndia, type LinkRow } from "@/lib/cms/discovery/dates";
import { nonRecruitment, type NonRecruitment } from "@/lib/cms/discovery/lead-facts";
export { firstDate, labelledLastDate, todayInIndia };

// ── Organisations ──
// Common bodies (a name to show, never an ID) live in discovery/bodies.ts, shared with the portal collector (D1).
import { commonBodyIn, instituteIn, structuralBodyIn } from "@/lib/cms/discovery/bodies";
export { commonBodyIn, structuralBodyIn };

const orderedWords = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/s$/, ""));
/** The words stand together in the title: their first places span no more than the words and one more. */
function together(order: string[], need: string[]): boolean {
  const at = need.map((w) => order.indexOf(w));
  return at.every((i) => i >= 0) && Math.max(...at) - Math.min(...at) <= need.length;
}
const titleWords = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/s$/, "")));
/**
 * The CMS organisation a title names, so a lead carries the CMS's own ID ("LIC HFL …" is lic-hfl-apprentice, not
 * LIC): every word of the organisation's ID, its ID run together, every distinctive word of its name when that is at
 * least two words, one of its own acronyms written in capitals ("MPESB" for Madhya Pradesh Employees Selection
 * Board), or a verified alias ("NWR RRC"). The most specific wins. When two bodies fit equally, neither is chosen:
 * the lead is left unrecognised and the bodies are named as possibilities.
 */
export function cmsOrganisationIn(title: string, jobs: Array<{ organizationId: string; organizationName?: string | null }>): { id: string; name: string | null } | { ambiguous: string[]; ambiguousIds: string[] } | null {
  const lead = title.slice(0, 150);
  const words = titleWords(lead);
  const order = orderedWords(lead);
  const acronyms = titleAcronyms(lead);
  const orgs = new Map<string, string | null>();
  for (const j of jobs) if (j.organizationId && !orgs.has(j.organizationId)) orgs.set(j.organizationId, j.organizationName ?? null);
  const scored: Array<{ id: string; name: string | null; score: number }> = [];
  for (const [id, name] of orgs) {
    const idTokens = id.toLowerCase().split("-").filter((w) => w.length > 1).map((w) => w.replace(/s$/, ""));
    const ofId = bodyWords(id);
    let score = 0;
    if (idTokens.length && ofId.words.size && idTokens.every((w) => words.has(w))) score = idTokens.length;
    if (ofId.joined && words.has(ofId.joined)) score = Math.max(score, 2);
    const nameWords = [...bodyWords(null, name).words];
    if (nameWords.length >= 2 && nameWords.every((w) => words.has(w)) && together(order, nameWords)) score = Math.max(score, nameWords.length);
    if ([...bodyAcronyms(name)].some((a) => acronyms.has(a))) score = Math.max(score, 2);
    if (name && VERIFIED_ALIASES.some((a) => a.title.test(lead) && a.body.test(name.trim()))) score = Math.max(score, 3);
    if (score) scored.push({ id, name, score });
  }
  if (!scored.length) return null;
  const top = Math.max(...scored.map((c) => c.score));
  const best = scored.filter((c) => c.score === top);
  if (best.length === 1) return { id: best[0].id, name: best[0].name };
  // A tie, in ID order: the same list whichever order the CMS's jobs were read in (the Grab and the inbox agree, C1).
  best.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return { ambiguous: best.map((c) => c.name ?? c.id), ambiguousIds: best.map((c) => c.id) };
}

/** Who a listing title names, read the same way by the Grab and the portal collector (D1). */
export interface RecognisedOrganisation {
  /** An ID only for a CMS organisation or the registry's; never made up for a body named by name only. */
  organizationId: string | null;
  organizationName: string | null;
  /** A body the title names that has no ID here (a name only), or the CMS bodies that fit equally. */
  namedBody: string | null;
  unclear: string[] | null;
  /** The CMS IDs of those bodies, in the same order (C1): shown for the admin to choose from, never chosen here. */
  unclearIds?: string[] | null;
  how: "CMS" | "REGISTRY" | "NAMED" | "STRUCTURAL" | "AMBIGUOUS" | "NONE";
}
/**
 * The CMS's own organisations first, so a lead carries the ID its jobs use; two CMS bodies that fit equally leave
 * the lead unrecognised and nothing else is guessed. Then a common body by name (never an ID), then the registry,
 * then the body's own opening words ("Allahabad High Court"). The leading 150 characters only, not a row's cells.
 */
export function recogniseOrganisation(title: string, jobs: Array<{ organizationId: string; organizationName?: string | null }>): RecognisedOrganisation {
  const lead = title.slice(0, 150);
  const found0 = cmsOrganisationIn(lead, jobs);
  const opening = /^[A-Za-z]{3,}/.exec(lead)?.[0].toLowerCase();
  const registry = detectOrgFromText(lead);
  if (found0 && "id" in found0 && registry && registry !== found0.id && opening === registry && !bodyAcronyms(found0.name).has(opening) && !found0.id.split("-").includes(opening)) {
    return { organizationId: registry, organizationName: ORG_NAMES[registry] ?? registry.toUpperCase(), namedBody: null, unclear: null, how: "REGISTRY" };
  }
  if (found0 && "id" in found0) {
    return { organizationId: found0.id, organizationName: found0.name ?? ORG_NAMES[found0.id] ?? found0.id.toUpperCase(), namedBody: null, unclear: null, how: "CMS" };
  }
  if (found0 && "ambiguous" in found0) {
    // The body whose ID the title opens with wins a tie ("IBPS RRB …" is IBPS's, not the railway boards').
    const first = /^[A-Za-z]+/.exec(lead)?.[0].toLowerCase();
    const lead0 = first ? jobs.find((j) => j.organizationId === first) : undefined;
    if (lead0) return { organizationId: lead0.organizationId, organizationName: lead0.organizationName ?? ORG_NAMES[lead0.organizationId] ?? lead0.organizationId.toUpperCase(), namedBody: null, unclear: null, how: "CMS" };
    const names = new Set(found0.ambiguous.map((n) => n.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase()));
    const same = names.size === 1 ? found0.ambiguous.reduce((a, b) => (a.length <= b.length ? a : b)) : null;
    return { organizationId: null, organizationName: same, namedBody: same ?? found0.ambiguous.join(" / "), unclear: found0.ambiguous, unclearIds: found0.ambiguousIds, how: "AMBIGUOUS" };
  }
  const institute = instituteIn(lead);
  if (institute) return { organizationId: null, organizationName: institute, namedBody: institute, unclear: null, how: "STRUCTURAL" };
  const common = commonBodyIn(lead);
  if (common) return { organizationId: null, organizationName: common, namedBody: common, unclear: null, how: "NAMED" };
  const reg = detectOrgFromText(lead);
  if (reg) return { organizationId: reg, organizationName: ORG_NAMES[reg] ?? reg.toUpperCase(), namedBody: null, unclear: null, how: "REGISTRY" };
  const own = structuralBodyIn(lead);
  if (own) return { organizationId: null, organizationName: own, namedBody: own, unclear: null, how: "STRUCTURAL" };
  return { organizationId: null, organizationName: null, namedBody: null, unclear: null, how: "NONE" };
}

export async function discoverFromPage(opts: {
  url: string;
  /** The CMS's jobs; organisation, notice number and year make the match as good as the collector's. */
  jobs: Array<{ id: string; title: string } & Partial<CmsJob>>;
  fetchSourceFn?: FetchOne;
  /** Today's date (YYYY-MM-DD) for whether a last date has passed; India's date by default. */
  today?: string;
}): Promise<DiscoverOutcome> {
  const today = opts.today ?? todayInIndia();
  const fetchOne: FetchOne = opts.fetchSourceFn ?? ((u, o) => fetchSource(u, o));
  let page: URL;
  try { page = new URL(opts.url); } catch { return { ok: false, error: "That is not a web address" }; }
  if (page.protocol !== "https:" && page.protocol !== "http:") return { ok: false, error: "Only web pages can be searched" };

  // C6: the page is read as the portal collector reads its listings: every address, redirects included, is checked
  // (same site, no https-to-http, no loop, robots.txt for its exact path) BEFORE it is requested; whatever cannot be
  // checked is not read. The safe fetch keeps its own checks (public addresses at every hop, certificates, limits).
  const listing = await fetchListing({ url: page.toString() }, fetchOne);
  if (!listing.ok) return { ok: false, error: listing.error.startsWith(page.hostname) || listing.error.startsWith(page.host) ? listing.error : `${page.host}: ${listing.error}` };
  const got = listing.got;
  if (!/html/i.test(got.contentType)) return { ok: false, error: "That address is not a web page (a PDF goes straight into Smart intake)" };

  const linkRows = new Map<string, LinkRow[]>();
  const seen = new Set<string>();
  const found: FoundJob[] = [];
  const jobs: CmsJob[] = opts.jobs.map((j) => ({ organizationId: "", organizationName: null, notificationNumber: null, year: null, ...j }));
  // R5: what a visitor sees (no commented-out links), its recruitment headings, and the organisation its site is.
  const html = stripComments(got.bytes.toString("utf8"));
  const heads = headingsOf(html);
  const pageHost = hostOf(got.finalUrl);
  const siteOrg = authorityOrganisationOf(pageHost);
  const groups = new Map<ListingHeading, FoundJob>();
  let notJobs = 0;
  const orgOfSite = (): { id: string; name: string } | null => siteOrg
    ? { id: siteOrg, name: jobs.find((j) => j.organizationId === siteOrg)?.organizationName ?? ORG_NAMES[siteOrg] ?? siteOrg.toUpperCase() } : null;
  for (const link of extractLinks(html, got.finalUrl, { minText: 4 })) {
    // Past the display limit the page is still read for the last dates of links already found (C2), nothing else.
    const full = found.length >= MAX_FOUND;
    let href: URL;
    try { href = new URL(link.href); } catch { continue; }
    if (href.protocol !== "https:" && href.protocol !== "http:") continue;
    href.hash = "";
    const key = href.toString();
    if (key === got.finalUrl) continue;
    // The collector's own rules (Stage 1): menus, courses and links with no recruitment or update wording are not leads.
    const verdict = classifyLink(link.text, link.href);
    // R5: a link that names no job of its own belongs to the recruitment printed above it, when the page prints one;
    // so does an update link (a result, a corrigendum) under a numbered heading. Without a heading such a link is no job.
    const generic = isGenericLinkText(link.text);
    const head = link.at !== undefined ? headingFor(heads, link.at, html) : null;
    const belongs = !!head && ((generic && (!("skip" in verdict) || /\.pdf/i.test(key) || /\bapply\b/i.test(link.text)))
      || (!!head.notice && !("skip" in verdict) && verdict.kind === "UPDATE"));
    if (head && belongs) {
      let job = groups.get(head);
      if (!job) {
        if (full) continue;
        job = groupJob(head, jobs, orgOfSite(), officialHost(pageHost), today);
        groups.set(head, job);
        found.push(job);
      }
      const role = linkRole(link.text, key);
      const links = job.links!;
      if (!links.some((l) => l.url === key)) links.push({ text: cleanTitle(link.text).slice(0, 120), url: key, role });
      // The job's own address: its notice where the page links one, else the first link under it.
      if (!job.url || (role === "DOCUMENT" && links.find((l) => l.url === job!.url)?.role !== "DOCUMENT")) job.url = key;
      if (role === "UPDATE") job.updateSignals = [...new Set([...(job.updateSignals ?? []), cleanTitle(link.text).slice(0, 120)])];
      continue;
    }
    if (generic && !("skip" in verdict)) { notJobs++; continue; }
    if ("skip" in verdict) continue;
    // Every row a link is printed on is read on its own (the first is the one shown); none lends another its date.
    linkRows.set(key, [...(linkRows.get(key) ?? []), { linkText: link.text, after: link.after, afterEnds: link.afterEnds }]);
    if (seen.has(key) || full) continue;
    seen.add(key);
    const title = verdict.title;
    const host = hostOf(key);
    // The organisation from the title only (the leading part, not a table row's cells): the CMS's own
    // organisations first, so a lead carries the ID its jobs use; then the registry, as the collector reads it.
    const recognised = recogniseOrganisation(title, jobs);
    // R5: a link on the official site of one organisation, whose title names no body, is that organisation's.
    const site = !recognised.organizationId && hostOf(key) === pageHost ? orgOfSite() : null;
    const org = site ? { ...recognised, organizationId: site.id, organizationName: site.name, how: "CMS" as const } : recognised;
    const orgId = org.organizationId;
    const orgName = org.organizationName;
    const unclear = org.unclear;
    const common = org.how === "NAMED" || org.how === "STRUCTURAL" ? org.namedBody : null;
    const notice = extractNotificationNumber(title) ?? null;
    const match = matchLead({ organizationId: orgId, organizationName: orgId ? orgName : null, title, notificationNumber: notice, namedBody: org.namedBody }, jobs);
    // Dates from this row only, read as the portal collector reads them (C2): the link's text, then what follows it
    // only when it runs to the row's end (text cut off by the next link may be that link's own words).
    const ownAfter = link.afterEnds === "ROW_END" ? link.after ?? "" : "";
    const lastDate = rowLastDate(link.text, link.after, link.afterEnds);
    const date = lastDate ?? firstDate(`${link.text} ${ownAfter}`);
    const not = nonRecruitment(title);
    found.push({
      title: title.slice(0, 200), url: key, kind: verdict.kind,
      ...(date ? { date } : {}),
      ...(lastDate ? { lastDate } : {}),
      applications: lastDate ? (lastDate < today ? "LAST_DATE_PASSED" : "OPEN") : "UNKNOWN",
      official: officialHost(host) && linkFlags(key, key).length === 0,
      ...(isEligibilityExam(title) ? { eligibilityExam: true as const } : {}),
      ...(not ? { nonRecruitment: not } : {}),
      ...(orgId ? { organizationId: orgId } : {}),
      ...(orgName ? { organizationName: orgName } : {}),
      ...(unclear ? { organizationUnclear: unclear.slice(0, 3) } : {}),
      ...(unclear && org.unclearIds ? { organizationUnclearIds: org.unclearIds.slice(0, 3) } : {}),
      ...(notice ? { notificationNumber: notice } : {}),
      match: match.kind,
      matchReason: match.kind === "UNRESOLVED" && common ? `${common} has no job in the CMS yet; no CMS job like it` : match.reason,
      maybe: match.candidates.map((c) => ({ id: c.id, title: c.title, kind: c.kind, reason: c.reason, ...(c.state ? { state: c.state } : {}) })),
      ...(match.differentNotice?.length ? { differentNotice: match.differentNotice } : {}),
      ...(orgId ? { organizationFrom: site ? "OFFICIAL_SITE" as const : "TITLE" as const } : {}),
    });
  }
  // The shown row's date is its own (borrowing fix, 22 Nov 2026), and the portal collector reads it the same way:
  // a date in its own link text stands; a date after its link stands only when the link is printed on that row alone,
  // or every row of it prints the same date. Otherwise none, with why. Another row's date is never given to it.
  for (const f of found) {
    const rows = linkRows.get(f.url) ?? [];
    if (rows.length < 2 || labelledLastDates(rows[0].linkText).length) continue;
    const r = linkRowsDate(rows);
    // Nothing to clear when every row agrees, or when no row prints a "Last Date" at all (nothing could be borrowed).
    if (r.state === "DATE" || r.state === "NONE") continue;
    delete f.lastDate; delete f.date;
    f.applications = "UNKNOWN";
    if (r.state === "CONFLICT") f.lastDateConflict = r.dates;
    if (r.state === "AMBIGUOUS" && r.dates.length) f.lastDateAmbiguous = r.dates;
  }
  return { ok: true, page: got.finalUrl, found, ...(notJobs ? { notJobs } : {}) };
}

/**
 * One recruitment as a page prints it (R5): its heading's title, its labelled number, the organisation the title
 * names (else the official site's), its labelled last date, and the CMS job it is, with that job's state.
 */
function groupJob(head: ListingHeading, jobs: CmsJob[], site: { id: string; name: string } | null, official: boolean, today: string): FoundJob {
  const title = cleanTitle(head.title).slice(0, 200);
  const recognised = recogniseOrganisation(title, jobs);
  // The site's own organisation when the heading gives no organisation ID (it names none, or names one by name only):
  // every recruitment on one organisation's official site is that organisation's.
  const fromSite = !recognised.organizationId && !!site;
  const orgId = fromSite ? site!.id : recognised.organizationId;
  const orgName = fromSite ? site!.name : recognised.organizationName;
  const match = matchLead({ organizationId: orgId, organizationName: orgId ? orgName : null, title, notificationNumber: head.notice, namedBody: fromSite ? null : recognised.namedBody }, jobs);
  // "Last date to apply : 02-12-2026" printed in the card's own header is a labelled last date.
  const lastDate = labelledLastDate(head.headerText.replace(/\blast\s+date\s+(?:to|for)\s+(?:apply|application|submission|registration)(?:\s+online)?\b/gi, "Last Date"));
  const verdict = classifyLink(title);
  const not = nonRecruitment(title);
  return {
    title, url: "", kind: /^\s*(?:recruitment|engagement|appointment|selection|filling\s+up)\s+(?:of|for|to)\b/i.test(title) || "skip" in verdict ? "NEW" : verdict.kind,
    grouped: true, links: [],
    ...(head.status ? { updateSignals: [head.status] } : {}),
    ...(lastDate ? { lastDate, date: lastDate } : {}),
    applications: lastDate ? (lastDate < today ? "LAST_DATE_PASSED" : "OPEN") : "UNKNOWN",
    official,
    ...(isEligibilityExam(title) ? { eligibilityExam: true as const } : {}),
    ...(not ? { nonRecruitment: not } : {}),
    ...(orgId ? { organizationId: orgId, organizationFrom: fromSite ? "OFFICIAL_SITE" as const : "TITLE" as const } : {}),
    ...(orgName ? { organizationName: orgName } : {}),
    ...(recognised.unclear && !fromSite ? { organizationUnclear: recognised.unclear.slice(0, 3), ...(recognised.unclearIds ? { organizationUnclearIds: recognised.unclearIds.slice(0, 3) } : {}) } : {}),
    ...(head.notice ? { notificationNumber: head.notice } : {}),
    match: match.kind, matchReason: match.reason,
    maybe: match.candidates.map((c) => ({ id: c.id, title: c.title, kind: c.kind, reason: c.reason, ...(c.state ? { state: c.state } : {}) })),
    ...(match.differentNotice?.length ? { differentNotice: match.differentNotice } : {}),
  };
}
