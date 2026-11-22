// ═══════════════════════════════════════════════════════════
// Reading one listing page safely (portal collector and Grab)
// ═══════════════════════════════════════════════════════════
//
// Server only. Moved out of the collector (C6, 22 Nov 2026) so the Smart intake Grab reads a page under exactly the
// rules the portal collector uses (owner fix 1, 22 Nov 2026).

import type { FetchedSource, FetchOptions } from "@/lib/cms/importer/fetch-source";
import { robotsAllows } from "@/lib/cms/importer/robots";

export type FetchOne = (url: string, opts?: Pick<FetchOptions, "beforeRedirect">) => Promise<FetchedSource>;
type Refusal = { status: "REFUSED" | "UNAVAILABLE"; error: string };
/** No robots.txt there (the site answers 404 or 410): nothing is asked of crawlers. */
const NO_ROBOTS = /(?:^|HTTP )(?:404|410)\b/;

/**
 * A source's listing page, fetched only where it may be (owner decision, 22 Nov 2026). Every address that is
 * actually requested, the configured one and each redirect's destination, is checked BEFORE the request: the
 * same site only (no other host, no https-to-http), not seen before in this chain (a loop), and that site's
 * robots.txt allows its exact path. A robots.txt that cannot be read (other than "none there") means no fetch.
 * Anything that cannot be checked is refused; the safe fetch keeps its own checks (public addresses at every
 * hop, certificates never bypassed, size, time and hop limits).
 */
export async function fetchListing(config: { url: string }, fetchOne: FetchOne): Promise<{ ok: true; got: Extract<FetchedSource, { ok: true }> } | ({ ok: false } & Refusal)> {
  const no = (status: Refusal["status"], error: string) => ({ ok: false as const, status, error });
  let page: URL;
  try { page = new URL(config.url); } catch { return no("REFUSED", "not a web address"); }
  if (page.protocol !== "https:" && page.protocol !== "http:") return no("REFUSED", "only web pages are read");
  const host = page.hostname.toLowerCase();
  const robots = new Map<string, string | null | Refusal>();
  const robotsFor = async (origin: string): Promise<string | null | Refusal> => {
    if (!robots.has(origin)) {
      const r = await fetchOne(`${origin}/robots.txt`);
      robots.set(origin, r.ok ? (/text\/plain/i.test(r.contentType) ? r.bytes.toString("utf8") : null)
        : NO_ROBOTS.test(r.error) ? null
        : { status: r.refused ? "REFUSED" : "UNAVAILABLE", error: `${host}: its robots.txt could not be read (${r.error}), so the page was not read` });
    }
    return robots.get(origin)!;
  };
  const permit = async (u: URL, redirected: boolean): Promise<Refusal | null> => {
    const where = redirected ? `it redirected to ${u.host}${u.pathname}, which` : "this page";
    if (u.protocol !== "https:" && u.protocol !== "http:") return { status: "REFUSED", error: `${host}: ${where} is not a web page` };
    if (u.hostname.toLowerCase() !== host) return { status: "REFUSED", error: `${host}: it redirected to another site (${u.hostname}), which is not followed; if ${u.origin}${u.pathname} is the page you want, give that address itself` };
    if (page.protocol === "https:" && u.protocol !== "https:") return { status: "REFUSED", error: `${host}: it redirected from https to http, which is not followed` };
    const rb = await robotsFor(u.origin);
    if (rb && typeof rb === "object") return rb;
    if (typeof rb === "string" && !robotsAllows(rb, u.pathname + u.search)) {
      return { status: "REFUSED", error: redirected ? `${host}: ${where} its robots.txt asks crawlers not to read` : `${page.host} asks crawlers not to read this page (robots.txt)` };
    }
    return null;
  };

  const first = await permit(page, false);
  if (first) return { ok: false, ...first };
  const checked = new Set([page.toString()]);
  let refusal: Refusal | null = null;
  const beforeRedirect = async (to: URL) => {
    const key = to.toString();
    if (checked.has(key)) refusal = { status: "REFUSED", error: `${host}: its redirects lead in a loop, so the page was not read` };
    else refusal = await permit(to, true);
    if (refusal) return refusal.error;
    checked.add(key);
    return null;
  };
  const got = await fetchOne(page.toString(), { beforeRedirect });
  // A private or non-public address (also after a redirect) is refused by the safe fetch itself.
  if (!got.ok) return refusal ? { ok: false, ...(refusal as Refusal) } : no(got.refused ? "REFUSED" : "UNAVAILABLE", got.error);
  // Fail closed: a page that ended anywhere this check did not approve first (a fetch that did not ask) is not used.
  let final = "";
  try { final = new URL(got.finalUrl).toString(); } catch { /* refused below */ }
  if (!checked.has(final)) return no("REFUSED", `${host}: the page ended at an address that was not checked before it was requested, so it is not used`);
  return { ok: true, got };
}

