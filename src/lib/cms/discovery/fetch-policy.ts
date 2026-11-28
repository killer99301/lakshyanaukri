// ═══════════════════════════════════════════════════════════
// Discovery D3: what automatic preparation may fetch, and how
// ═══════════════════════════════════════════════════════════
//
// Server only. Owner decision 3 (22 Nov 2026): a portal's page is fetched automatically only where its current
// robots rules for the exact path AND its site terms allow it. Terms cannot be read by code, so a portal host is
// fetched only once its terms were reviewed and found to permit it (PORTAL_ACCESS_REVIEWS below; none does). An official
// host (the importer's own list, or a .gov.in site) is fetched when robots allow, as a public notice.
//
// Every fetch goes through the importer's safe fetch (fetchSource): public addresses only (no internal, private or
// metadata addresses, also after a redirect), size and time limits, and certificate verification that is never
// bypassed (a failure is reported as such). Here, on top: robots.txt for the exact path (unreadable robots.txt
// other than "none there" means no fetch), no redirect to another host, and a gap between two fetches of one host.
// Anything refused is recorded with why; nothing is retried around a refusal.

import { fetchSource, type FetchedSource } from "@/lib/cms/importer/fetch-source";
import { officialHost, robotsAllows } from "@/lib/cms/importer/discover";

/**
 * The review of each discovery portal's published terms for automatic page fetching (owner decision, 28 Nov 2026):
 * a portal's pages are fetched automatically only where its published terms or an explicit permission support that
 * access. robots.txt alone, public accessibility or terms that say nothing are not permission. Reviewed 28 Nov 2026:
 * none of the three permits it, so preparation fetches none of them. A host is marked permitted only with the terms
 * text or written permission that supports it.
 */
export interface PortalAccessReview { hosts: string[]; reviewedOn: string; pages: string[]; finding: string; permitted: boolean }
export const PORTAL_ACCESS_REVIEWS: PortalAccessReview[] = [
  {
    hosts: ["www.freejobalert.com", "freejobalert.com"], reviewedOn: "2026-11-28",
    pages: ["https://www.freejobalert.com/policy/", "https://www.freejobalert.com/privacy-policy/", "https://www.freejobalert.com/robots.txt"],
    finding: "The terms say nothing about automated access. The policy page allows quoting only a short summary (3 to 5 sentences) with credit and a link, and forbids publishing a full article without permission. robots.txt allows article pages for all agents, which is not permission.",
    permitted: false,
  },
  {
    hosts: ["www.sarkariresult.com", "sarkariresult.com"], reviewedOn: "2026-11-28",
    pages: ["https://www.sarkariresult.com/terms-and-conditions/", "https://www.sarkariresult.com/robots.txt"],
    finding: "The terms and conditions say nothing about automated access; they cover the trademark and brand only. robots.txt names only Google's crawlers and has no rule for other agents.",
    permitted: false,
  },
  {
    hosts: ["www.govtjobguru.in", "govtjobguru.in"], reviewedOn: "2026-11-28",
    pages: ["https://govtjobguru.in/disclaimer/", "https://govtjobguru.in/privacy-policy/", "https://www.govtjobguru.in/robots.txt"],
    finding: "The disclaimer and privacy policy say nothing about automated access; content and data are stated to be copyrighted by their owners. robots.txt disallows only uploaded PDFs and comment pages, which is not permission.",
    permitted: false,
  },
];

/** Portal hosts whose published terms support automatic fetching, from the review above: none as of 28 Nov 2026. */
export const PORTAL_TERMS: Record<string, { reviewedOn: string; note: string }> = Object.fromEntries(
  PORTAL_ACCESS_REVIEWS.filter((r) => r.permitted).flatMap((r) => r.hosts.map((h) => [h, { reviewedOn: r.reviewedOn, note: r.finding }])));

let reviewedOverride: Record<string, unknown> | null = null;
/** Tests only: stand-in permitted portals for every caller (the fetcher, eligibility, the inbox); null restores the record. */
export function useReviewedPortals(terms: Record<string, unknown> | null): void { reviewedOverride = terms; }
export const reviewedPortals = (): Record<string, unknown> => reviewedOverride ?? PORTAL_TERMS;

const reviewedNotPermitted = (host: string) => PORTAL_ACCESS_REVIEWS.find((r) => !r.permitted && r.hosts.includes(host));

/**
 * Whether preparation may fetch this address at all, before robots.txt is asked: an official host, or a portal whose
 * terms permit it. A lead none of whose addresses passes is not prepared, and uses none of the day's budget (C1).
 */
export function mayFetchHost(url: string, terms: Record<string, unknown> = reviewedPortals()): boolean {
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return officialHost(host) || host in terms;
}

/** One fetch, said as it happened. officialLookingHost: the host is on the official list; it is never a check that the document is authentic. */
export interface FetchRecord { url: string; host: string; fetched: boolean; why?: string; officialLookingHost: boolean; contentType?: string; bytes?: number }
export interface PolicyDeps {
  fetchSourceFn?: (url: string) => Promise<FetchedSource>;
  sleep?: (ms: number) => Promise<void>;
  /** Milliseconds between two fetches of one host. */
  gapMs?: number;
  /** Reviewed portal hosts; the owner's record by default. */
  portalTerms?: Record<string, unknown>;
  now?: () => number;
}

const NO_ROBOTS = /HTTP 404|HTTP 410/;

/** A fetcher that applies the policy; it remembers robots.txt and the last fetch per host for one preparation. */
export function policyFetcher(deps: PolicyDeps = {}) {
  const fetchOne = deps.fetchSourceFn ?? ((u: string) => fetchSource(u));
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const gap = deps.gapMs ?? 5_000;
  const terms = deps.portalTerms ?? reviewedPortals();
  const now = deps.now ?? (() => Date.now());
  const robots = new Map<string, string | null | { refused: string }>();
  const last = new Map<string, number>();
  const records: FetchRecord[] = [];

  const polite = async (host: string) => {
    const t = last.get(host);
    if (t !== undefined && now() - t < gap) await sleep(gap - (now() - t));
    last.set(host, now());
  };
  const robotsFor = async (origin: string, host: string) => {
    if (!robots.has(origin)) {
      await polite(host);
      const r = await fetchOne(`${origin}/robots.txt`);
      robots.set(origin, r.ok ? (/text\/plain/i.test(r.contentType) ? r.bytes.toString("utf8") : null) : NO_ROBOTS.test(r.error) ? null : { refused: `its robots.txt could not be read (${r.error})` });
    }
    return robots.get(origin)!;
  };

  const fetchUrl = async (raw: string): Promise<{ ok: true; got: Extract<FetchedSource, { ok: true }>; record: FetchRecord } | { ok: false; record: FetchRecord }> => {
    let u: URL;
    const fail = (why: string, host = "", official = false) => { const record = { url: raw, host, fetched: false, why, officialLookingHost: official }; records.push(record); return { ok: false as const, record }; };
    try { u = new URL(raw); } catch { return fail("not a web address"); }
    if (u.protocol !== "https:" && u.protocol !== "http:") return fail("only web pages are fetched", u.hostname);
    const host = u.hostname.toLowerCase();
    const official = officialHost(host);
    if (!official && !(host in terms)) {
      const reviewed = reviewedNotPermitted(host);
      return fail(reviewed ? `${host}: its published terms do not permit automatic fetching (reviewed ${reviewed.reviewedOn})`
        : `${host}: its site terms are not recorded as reviewed for automatic fetching`, host, official);
    }
    const rb = await robotsFor(u.origin, host);
    if (rb && typeof rb === "object") return fail(`${host}: ${rb.refused}`, host, official);
    if (typeof rb === "string" && !robotsAllows(rb, u.pathname + u.search)) return fail(`${host} asks crawlers not to read this page (robots.txt)`, host, official);
    await polite(host);
    const got = await fetchOne(u.toString());
    if (!got.ok) return fail(`${host}: ${got.error}`, host, official);
    let finalHost = "";
    try { finalHost = new URL(got.finalUrl).hostname.toLowerCase(); } catch { /* checked below */ }
    if (finalHost !== host) return fail(`${host}: it redirected to another site (${finalHost || "unknown"}), which is not followed`, host, official);
    const record = { url: u.toString(), host, fetched: true, officialLookingHost: official, contentType: got.contentType, bytes: got.bytes.length };
    records.push(record);
    return { ok: true, got, record };
  };
  return { fetchUrl, records };
}
