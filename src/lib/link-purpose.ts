// ═══════════════════════════════════════════════════════════
// What a public job link is for, and the words on it (owner, 25 Dec 2026)
// ═══════════════════════════════════════════════════════════
//
// Pure and client-safe. The one place that names a job link on a public page: the update history, the Important
// update block, the Latest updates archive, the downloads box and the admit card, result and answer key pages.
//
// A label says what the link is FOR, never just what its address looks like. The evidence, in order:
//   1. what is stored: the link's type, or the announcement's recorded kind;
//   2. the words written with it: the link's own label, or the announcement's title;
//   3. last, the address, and never to call something an admit card, a result or an application page.
// When these do not settle it, the label is neutral ("Open official link"). Nothing is guessed.
//
// Two sorts of link are kept apart:
//   - a source document, to read: Notification PDF, Official corrigendum, Official notice;
//   - an action for the candidate: Check exam city, Download admit card, Check result…
// A notice ABOUT an admit card or an answer key is a document: it gets the document's name, not the action's.
//
// An exam city slip is not an admit card. There is no link type for it, so it is saved as "other", as an exam
// notice or as an admit card, and its words say which it is (the admin's Needs attention list, attention.ts, uses
// the same words). A link or title naming both is what its stored type says.
//
// Records saved before announcements had a kind work the same way, from the type and the title. No new stored field.

import type { AnnouncementEventKind, KnownLink, LinkPurpose, Opportunity, UpdateRecord } from "@/types";
import { hostOf, originFor } from "@/lib/cms/importer/trusted-domains";
import { isAggregatorHost } from "@/lib/public-link-labels";
import { isPdfAddress } from "@/lib/pdf-address";

/** Something the candidate does there, not a document to read. */
const ACTIONS: ReadonlySet<LinkPurpose> = new Set(["EXAM_CITY", "ADMIT_CARD", "ANSWER_KEY", "MERIT_LIST", "RESULT", "CUT_OFF", "APPLY"]);
export const isCandidateAction = (p: LinkPurpose): boolean => ACTIONS.has(p);

/**
 * The words on a link. `official`: the editor marked it official, or the address is the recruiting body's or a
 * government site; without that, no label calls it official. "Notification PDF" only when the address is a PDF.
 */
export function linkLabel(purpose: LinkPurpose, { url, official }: { url: string; official: boolean }): string {
  switch (purpose) {
    case "NOTIFICATION": return isPdfAddress(url) ? "Notification PDF" : official ? "Official notification" : "Notification link";
    case "CORRIGENDUM": return official ? "Official corrigendum" : "Corrigendum";
    case "NOTICE": return official ? "Official notice" : "Notice";
    case "EXAM_CITY": return "Check exam city";
    case "ADMIT_CARD": return "Download admit card";
    case "ANSWER_KEY": return "Check answer key";
    case "MERIT_LIST": return "View merit list";
    case "RESULT": return "Check result";
    case "CUT_OFF": return "View cut-off";
    case "APPLY": return "Apply online";
    case "WEBSITE": return official ? "Official website" : "Website link";
    case "UNCLEAR": return official ? "Open official link" : "Open link";
  }
}

// ─── What words say ───────────────────────────────────────

const CITY = /\bcity[\s_-]*(?:intimation|slip|details?)|\b(?:exam(?:ination)?|test)[\s_-]*city\b/i;
const CARD = /admit|call[\s_-]*letter|hall[\s_-]*ticket|admission[\s_-]*certificate/i;
/** "(this is not the admit card)", "not an admit card": it names the card only to say it is not one. */
const NOT_CARD = /\bnot\s+(?:(?:an?|the|your)\s+)?(?:e[\s-]?)?(?:admit[\s_-]*card|call[\s_-]*letter|hall[\s_-]*ticket|admission[\s_-]*certificate)s?/gi;
const CORRIGENDUM = /corrigend|addend|\berratum\b/i;
const NOTICE_WORD = /\bnotices?\b/i;
/** "SSC notice: tentative answer keys", "Notice about the result": a notice about it, not the thing itself. */
const NOTICE_ABOUT = /^(.*?)\bnotice\b\s*(?:[:–—-]|about\b|regarding\b|reg\b|on\b)/i;

const NAMED: Array<[LinkPurpose, RegExp]> = [
  ["ANSWER_KEY", /answer[\s_-]*keys?/i],
  ["MERIT_LIST", /\bmerit[\s_-]*lists?/i],
  ["RESULT", /\bresults?\b/i],
  ["CUT_OFF", /\bcut[\s_-]*offs?\b/i],
  ["APPLY", /\bapply[\s_-]*(?:online|now|here)\b|\bapplication[\s_-]*(?:portal|link)\b/i],
  ["NOTIFICATION", /\b(?:official|detailed|full|recruitment|short)[\s_-]+(?:notification|advertisement)\b/i],
];

/** The one purpose these words name; null when they name none, or more than one. */
function purposeInWords(raw: string): LinkPurpose | null {
  const text = raw.replace(NOT_CARD, " ");
  if (CORRIGENDUM.test(text)) return "CORRIGENDUM";
  const found: LinkPurpose[] = NAMED.filter(([, re]) => re.test(text)).map(([p]) => p);
  if (CITY.test(text)) found.push("EXAM_CITY");
  if (CARD.test(text)) found.push("ADMIT_CARD");
  // A merit list is a result, and cut-offs come out with results: the closer word wins.
  const named = found.includes("MERIT_LIST") ? found.filter((p) => p !== "RESULT") : found.includes("RESULT") ? found.filter((p) => p !== "CUT_OFF") : found;
  if (NOTICE_WORD.test(text) && (named.length !== 1 || aboutNotice(text, named[0]))) return "NOTICE";
  return named.length === 1 ? named[0] : null;
}

/**
 * Whether words naming `purpose` are a notice about it. A login page or an answer key is never itself a "notice"; a
 * result, merit list or cut-off is often published AS one ("Result notice"), so there only "notice: …" and the like count.
 */
function aboutNotice(text: string, purpose: LinkPurpose): boolean {
  if (purpose === "EXAM_CITY" || purpose === "ADMIT_CARD" || purpose === "ANSWER_KEY" || purpose === "APPLY") return NOTICE_WORD.test(text);
  if (!isCandidateAction(purpose)) return false;
  const before = NOTICE_ABOUT.exec(text)?.[1];
  return before !== undefined && !NAMED.some(([, re]) => re.test(before));
}

/** What a candidate opens to get an admit card, a result or an answer key. A merit list and cut-offs come with results. */
const documentKind = (p: LinkPurpose | null): "ADMIT_CARD" | "RESULT" | "ANSWER_KEY" | null =>
  p === "MERIT_LIST" || p === "CUT_OFF" || p === "RESULT" ? "RESULT" : p === "ADMIT_CARD" || p === "ANSWER_KEY" ? p : null;

const cityOnly = (raw: string): boolean => { const t = raw.replace(NOT_CARD, " "); return CITY.test(t) && !CARD.test(t); };

/** The words name an exam city, alone or together with the admit card. */
export const namesExamCity = (raw: string): boolean => CITY.test(raw ?? "");

/** The words in an address: its path and query, readable. */
function addressWords(url: string): string {
  try {
    const u = new URL(url);
    const raw = `${u.pathname} ${u.search}`;
    let text = raw;
    try { text = decodeURIComponent(raw); } catch { /* a stray % sign: read it as it is */ }
    return text.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[+_\-/.=&?%]+/g, " ");
  } catch { return ""; }
}

/** What an address alone may say. It may never make a link an admit card, a result or an application page. */
function purposeInAddress(url: string): LinkPurpose | null {
  const p = purposeInWords(addressWords(url));
  return p === "ADMIT_CARD" || p === "RESULT" || p === "APPLY" || p === "NOTIFICATION" ? null : p;
}

/** The document these words name. "Candidates admitted to the interview" names no admit card. */
const documentNamed = (raw: string) => documentKind(purposeInWords(raw.replace(/\badmitted\b/gi, " ")));

/** The document the end of an address names (its last part and query); folders such as /results/ hold everything. */
function documentInAddress(url: string): ReturnType<typeof documentKind> {
  try {
    const u = new URL(url);
    return documentNamed(addressWords(`${u.origin}/${u.pathname.split("/").filter(Boolean).at(-1) ?? ""}${u.search}`));
  } catch { return null; }
}

/** Saved as one document (an admit card, a result, an answer key) while its label or its address names another. */
function contradicts(link: { type: string; label: string; url: string }): boolean {
  const as = documentKind(link.type as LinkPurpose);
  if (!as) return false;
  return [documentNamed(link.label ?? ""), documentInAddress(link.url)].some((named) => named !== null && named !== as);
}

const isDocument = (url: string): boolean => isPdfAddress(url) || /\.(?:docx?|jpe?g|png)(?:$|[?#])/i.test(url);
const isFrontPage = (url: string): boolean => { try { const u = new URL(url); return /^\/*(?:index\.\w+)?$/i.test(u.pathname) && !u.search && !u.hash; } catch { return false; } };

// ─── A stored link ────────────────────────────────────────

/** What a job's stored link is for. */
export function purposeOfLink(link: { type: string; label: string; url: string }): LinkPurpose {
  const label = link.label ?? "";
  const words = purposeInWords(label);
  if (contradicts(link)) return "UNCLEAR";
  switch (link.type) {
    case "OFFICIAL_NOTIFICATION": return "NOTIFICATION";
    case "CORRIGENDUM": return "CORRIGENDUM";
    case "OFFICIAL_WEBSITE": return "WEBSITE";
    case "APPLY_ONLINE": return "APPLY";
    case "ADMIT_CARD":
      if (cityOnly(label)) return NOTICE_WORD.test(label) ? "NOTICE" : "EXAM_CITY";
      if (words === "NOTICE" && aboutNotice(label, "ADMIT_CARD")) return "NOTICE";
      // The address says exam city: an admit card only if its label says so, and then the two disagree.
      if (cityOnly(addressWords(link.url))) return CARD.test(label.replace(NOT_CARD, " ")) ? "UNCLEAR" : "EXAM_CITY";
      return "ADMIT_CARD";
    case "RESULT":
      if (words === "MERIT_LIST") return "MERIT_LIST";
      if (words === "NOTICE" && aboutNotice(label, "RESULT")) return "NOTICE";
      return words === null && purposeInAddress(link.url) === "MERIT_LIST" ? "MERIT_LIST" : "RESULT";
    case "ANSWER_KEY":
    case "CUT_OFF":
      return words === "NOTICE" && aboutNotice(label, link.type) ? "NOTICE" : link.type;
    // The other kinds have link types of their own, so what is saved as an exam notice is one, unless it is a city slip.
    case "EXAM_NOTICE":
      if (words === "EXAM_CITY" || words === "CORRIGENDUM") return words;
      return words === null && cityOnly(addressWords(link.url)) && !isDocument(link.url) ? "EXAM_CITY" : "NOTICE";
    default: return words ?? purposeInAddress(link.url) ?? "UNCLEAR";
  }
}

/**
 * A link saved as an admit card, a result, an answer key or cut-offs whose label or address says it is something else.
 * It is never a button and never listed as one of these (owner, 26 Dec 2026).
 */
export const isUnclearDocument = (link: { type: string; label: string; url: string }): boolean =>
  documentKind(link.type as LinkPurpose) !== null && purposeOfLink(link) === "UNCLEAR";

// ─── An announcement's own link ───────────────────────────

/** What an announcement is about, by its recorded kind, then its type, then its title. */
export function newsPurpose(u: Pick<UpdateRecord, "type" | "title" | "event">): LinkPurpose {
  const title = u.title ?? "";
  const words = purposeInWords(title);
  const kind: AnnouncementEventKind | undefined = u.event?.kind;
  if (kind && kind !== "OTHER") {
    switch (kind) {
      case "ADMIT_CARD": return cityOnly(title) ? "EXAM_CITY" : "ADMIT_CARD";
      case "RESULT": return words === "MERIT_LIST" ? "MERIT_LIST" : "RESULT";
      case "ANSWER_KEY": case "CUT_OFF": case "CORRIGENDUM": return kind;
      case "NEW_RECRUITMENT": return "NOTIFICATION";
      default: return words === "CORRIGENDUM" ? "CORRIGENDUM" : "NOTICE";
    }
  }
  if (u.type === "CORRIGENDUM" || words === "CORRIGENDUM") return "CORRIGENDUM";
  if (u.type === "DEADLINE_EXTENSION" || u.type === "POSTPONEMENT" || u.type === "RESCHEDULE" || u.type === "CANCELLATION" || u.type === "VACANCY_REVISION") return "NOTICE";
  // Only the title is left. It names the thing itself only when it says it is out: "Admit card from 5 Jan" is not one.
  if (words && isCandidateAction(words)) return IS_OUT.test(title) && !NOT_YET.test(title) ? words : "UNCLEAR";
  return words ?? "UNCLEAR";
}
const IS_OUT = /\b(?:out|released|available|declared|published|issued|download|check|log[\s-]?in|view)\b/i;
const NOT_YET = /\b(?:to be|will be|awaited|soon|expected|not yet|not out|likely|delayed|closed|over)\b/i;

/** What an address is for, from the job's stored links and what `own` says of it (the news, or the button wanted). */
function settle(url: string, stored: readonly LinkPurpose[], own: LinkPurpose): LinkPurpose {
  const known: LinkPurpose[] = stored.filter((p) => p !== "UNCLEAR");
  if (known.includes(own)) return own;
  if (known.length > 0) {
    // One login page may serve both the exam city and the admit card: the news says which it is about.
    if (own === "EXAM_CITY" && known.includes("ADMIT_CARD")) return own;
    if ((own === "RESULT" || own === "CUT_OFF") && known.includes("MERIT_LIST")) return "MERIT_LIST";
    if ((own === "MERIT_LIST" || own === "CUT_OFF") && known.includes("RESULT")) return own === "CUT_OFF" ? "RESULT" : own;
    // Stored as one thing, announced as another, or stored twice for different things: not ours to settle.
    if (known.length > 1 || (isCandidateAction(own) && isCandidateAction(known[0]))) return "UNCLEAR";
    return known[0];
  }
  // Not one of the job's stored links: the address may only correct the claim, or fill it in when there is none.
  const address = addressWords(url);
  if (own === "UNCLEAR") return purposeInAddress(url) ?? "UNCLEAR";
  if (!isCandidateAction(own)) return own;
  if (isFrontPage(url)) return "WEBSITE";
  if (own === "ADMIT_CARD" && cityOnly(address)) return "UNCLEAR";
  const named = documentInAddress(url), claimed = documentKind(own);
  if (named && claimed && named !== claimed) return "UNCLEAR";
  // The page where one logs in is not a file: a file here is the notice that announces it.
  if ((own === "ADMIT_CARD" || own === "EXAM_CITY" || own === "APPLY") && isDocument(url)) return "NOTICE";
  return NOTICE_WORD.test(address) ? "NOTICE" : own;
}

const GOVERNMENT_HOST = /(?:^|\.)(?:gov|nic)\.in$/i;

/** One link of a public page: what it is for, and the words on it. */
export interface NamedLink {
  url: string;
  purpose: LinkPurpose;
  label: string;
  official: boolean;
  /** Official by the editor's mark or the reviewed list of the body's own sites, not only by a government address. */
  confirmed: boolean;
}

type JobLinks = Pick<Opportunity, "organizationId"> & { linkPurposes?: Record<string, KnownLink> };

function nameLink(job: JobLinks, url: string, own: LinkPurpose, unlessKnown: readonly LinkPurpose[] = []): NamedLink {
  const host = hostOf(url);
  // A job-news site is never named as an official step, whatever is stored with it.
  if (isAggregatorHost(host)) return { url, purpose: "UNCLEAR", label: linkLabel("UNCLEAR", { url, official: false }), official: false, confirmed: false };
  const known = job.linkPurposes?.[url];
  const confirmed = known?.official === true || originFor(job.organizationId ?? "", host).role === "AUTHORITY";
  const official = confirmed || (host !== null && GOVERNMENT_HOST.test(host));
  // What the editor saved contradicts itself, so the news cannot settle it either (an exam city says so in its address).
  const purpose = known?.unclear && own !== "EXAM_CITY" ? "UNCLEAR" : settle(url, known?.purposes ?? unlessKnown, own);
  return { url, purpose, label: linkLabel(purpose, { url, official }), official, confirmed };
}

/**
 * The link an announcement carries (its sourceUrl), named by what it opens. Undefined when it has none.
 * `applicationsClosed`: an application page is no longer named "Apply online".
 */
export function announcementLink(
  job: JobLinks, u: Pick<UpdateRecord, "type" | "title" | "event" | "sourceUrl">, opts: { applicationsClosed?: boolean } = {},
): NamedLink | undefined {
  const url = u.sourceUrl?.trim();
  if (!url) return undefined;
  const link = nameLink(job, url, newsPurpose(u));
  return link.purpose === "APPLY" && opts.applicationsClosed ? { ...link, purpose: "UNCLEAR", label: linkLabel("UNCLEAR", link) } : link;
}

/** One of the job's own links, stored as `as` (the admit card button, the result button…). */
export function jobLink(job: JobLinks, url: string, as: LinkPurpose): NamedLink {
  return nameLink(job, url, as, [as]);
}

/** An exam stage's link: "Stage notice", unless the job's links show it is something the candidate does there. */
export function stageNoticeLabel(job: JobLinks, url: string): string {
  const link = nameLink(job, url, "UNCLEAR");
  const known = !!job.linkPurposes?.[url];
  return isCandidateAction(link.purpose) && (known || !isDocument(url)) ? link.label : "Stage notice";
}

/**
 * For the page data: what the job's stored links say about the addresses its page already shows. Links that are
 * not on the page are left out, so nothing new becomes public. A saved copy is our file, not the official link.
 */
export function knownLinks(
  links: ReadonlyArray<{ type: string; label: string; url: string; official: boolean; savedFrom?: string }>,
  shown: Iterable<string | undefined>,
): Record<string, KnownLink> | undefined {
  const onPage = new Set([...shown].filter((u): u is string => !!u).map((u) => u.trim()));
  const out: Record<string, KnownLink> = {};
  for (const l of links) {
    if (l.savedFrom || !onPage.has(l.url)) continue;
    const had = (out[l.url] ??= { purposes: [], official: false });
    const p = purposeOfLink(l);
    if (!had.purposes.includes(p)) had.purposes.push(p);
    if (l.official) had.official = true;
  }
  for (const [url, k] of Object.entries(out)) if (k.purposes.every((p) => p === "UNCLEAR") && links.some((l) => l.url === url && isUnclearDocument(l))) k.unclear = true;
  return Object.keys(out).length > 0 ? out : undefined;
}
