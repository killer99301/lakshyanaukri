// ═══════════════════════════════════════════════════════════
// Discovery D3: what automatic preparation may fetch, and how
// ═══════════════════════════════════════════════════════════
//
// Server only. Owner decision 3 (22 Nov 2026): a portal's page is fetched automatically only where its current
// robots rules for the exact path AND its site terms allow it. Terms cannot be read by code, so a portal host is
// fetched only once the owner has recorded that its terms were reviewed (PORTAL_TERMS below; none yet). An official
// host (the importer's own list, or a .gov.in site) is fetched when robots allow, as a public notice.
//
// Every fetch goes through the importer's safe fetch (fetchSource): public addresses only (no internal, private or
// metadata addresses, also after a redirect), size and time limits, and certificate verification that is never
// bypassed (a failure is reported as such). Here, on top: robots.txt for the exact path (unreadable robots.txt
// other than "none there" means no fetch), no redirect to another host, and a gap between two fetches of one host.
// Anything refused is recorded with why; nothing is retried around a refusal.

import { fetchSource, type FetchedSource } from "@/lib/cms/importer/fetch-source";
import { officialHost, robotsAllows } from "@/lib/cms/importer/discover";

/** Portal hosts whose site terms the owner has reviewed for automatic fetching: none recorded yet (22 Nov 2026). */
export const PORTAL_TERMS: Record<string, { reviewedOn: string; note: string }> = {};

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
  const terms = deps.portalTerms ?? PORTAL_TERMS;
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
    if (!official && !(host in terms)) return fail(`${host}: its site terms are not recorded as reviewed for automatic fetching`, host, official);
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
