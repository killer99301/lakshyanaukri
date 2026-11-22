// ═══════════════════════════════════════════════════════════
// Discovery collector: portal listings → CMS discovery leads (N2)
// ═══════════════════════════════════════════════════════════
//
// Server only. For each enabled source (source-config.ts): fetch its one
// listing page or feed through the importer's safe fetch, if its robots.txt
// allows (for every address requested, each redirect's destination checked
// before it is requested; fetchListing); read it with the existing adapter's parser, keeping update notices
// and leads whose organisation is not recognised; group the items by strong
// identity only (notice number, address); compare each group with the CMS's
// own jobs; save it as a lead with every place it was seen.
//
// Research only: no recruitment is created, changed, verified or published,
// no AI is used, nothing is followed past the listing page. A later run adds
// sources and refreshes the match, and never changes the admin's status,
// reason or notes. Nothing calls this yet: no route, button or schedule.

import { createHash } from "node:crypto";
import { sql } from "@/lib/db";
import { fetchSource, type FetchedSource, type FetchOptions } from "@/lib/cms/importer/fetch-source";
import { hostOf } from "@/lib/cms/importer/trusted-domains";
import { officialHost, recogniseOrganisation, robotsAllows } from "@/lib/cms/importer/discover";
import { labelledLastDate } from "@/lib/cms/discovery/dates";
import { linkage, proposeSystemLink } from "@/lib/cms/discovery/links";
import { getEnabledSources } from "@/intelligence/multi-source/source-config";
import { parseHtmlLinks } from "@/intelligence/multi-source/adapters/html-link-adapter";
import { parseRssFeed } from "@/intelligence/multi-source/adapters/rss-adapter";
import { clusterDiscoveries } from "@/intelligence/multi-source/clusterer";
import { bigramJaccard } from "@/intelligence/dedup";
import type { DiscoveryCluster, MultiSourceConfig, RawDiscovery } from "@/intelligence/multi-source/types";
import { matchLead, noticeKey, relatedLeadTitles, type CmsJob, type LeadMatch } from "@/lib/cms/discovery/match";

export const MAX_ITEMS_PER_SOURCE = 100;
const MAX_SOURCES = 10;

export interface SourceOutcome { id: string; url: string; status: "OK" | "EMPTY" | "REFUSED" | "UNAVAILABLE" | "PARSE_ERROR"; items: number; error?: string }
export interface CollectedLead { id: string; key: string; kind: "NEW" | "UPDATE"; title: string; match: LeadMatch["kind"]; status: string; created: boolean; sourcesAdded: number }
export interface CollectorReport { sources: SourceOutcome[]; leads: CollectedLead[]; created: number; seenAgain: number; sourcesAdded: number }

export interface CollectorOptions {
  sources?: MultiSourceConfig[];
  /** The fetch (the importer's safe fetch by default). It is handed `beforeRedirect`, and must ask it before it
   * requests a redirect's destination; a page that ends anywhere not checked first is refused. */
  fetchSourceFn?: FetchOne;
  /** Pause between two sources (their rateLimitDelayMs); tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
  now?: Date;
}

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
export async function fetchListing(config: Pick<MultiSourceConfig, "url">, fetchOne: FetchOne): Promise<{ ok: true; got: Extract<FetchedSource, { ok: true }> } | ({ ok: false } & Refusal)> {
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
    if (u.hostname.toLowerCase() !== host) return { status: "REFUSED", error: `${host}: it redirected to another site (${u.hostname}), which is not followed` };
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

/** One source's listing page or feed, read; or why it was not. */
async function readSource(config: MultiSourceConfig, fetchOne: FetchOne, now: string, jobs: CmsJob[]): Promise<{ outcome: SourceOutcome; items: RawDiscovery[] }> {
  const fail = (status: SourceOutcome["status"], error: string) => ({ outcome: { id: config.id, url: config.url, status, items: 0, error }, items: [] as RawDiscovery[] });
  const listing = await fetchListing(config, fetchOne);
  if (!listing.ok) return fail(listing.status, listing.error);
  const got = listing.got;
  if (!/html|xml/i.test(got.contentType)) return fail("UNAVAILABLE", `not a listing page (${got.contentType || "no content type"})`);
  const text = got.bytes.toString("utf8");
  const opts = { keepUnknownOrg: true, keepUpdates: true, now };
  let items: RawDiscovery[];
  if (config.type === "RSS") {
    const read = parseRssFeed(config, text, opts);
    if (read.status === "PARSE_ERROR") return fail("PARSE_ERROR", read.error ?? "the feed could not be read");
    items = read.discoveries;
  } else {
    items = parseHtmlLinks(config, text, opts);
  }
  items = items.slice(0, MAX_ITEMS_PER_SOURCE).map((d) => {
    // Who the title names, the Grab's way (D1): the CMS's own organisations first, then a common body or the
    // body's own opening words by name only (never an ID), then the registry. An ID the adapter read is kept
    // only when nothing better is known; two CMS bodies that fit equally leave it unrecognised.
    const org = recogniseOrganisation(d.title, jobs);
    const organizationId = org.how === "CMS" || org.how === "REGISTRY" ? org.organizationId! : org.how === "NONE" ? d.organizationId : "";
    const organizationName = org.organizationName ?? (organizationId ? d.organizationName : "") ?? "";
    return {
      ...d, organizationId, organizationName, namedBody: org.namedBody,
      // A date is kept only when the item's own title prints it after "Last Date"; the adapters' nearby date may
      // be the next row's (real pages, 21 Nov 2026).
      nearbyDate: labelledLastDate(d.title),
      // A notice number is identity only when one was printed; never the title standing in for it.
      normalizedNotifNumber: d.notificationNumber && organizationId ? noticeKey(d.notificationNumber) ?? "" : "",
    };
  });
  return { outcome: { id: config.id, url: config.url, status: items.length ? "OK" : "EMPTY", items: items.length }, items };
}

const fingerprint = (d: RawDiscovery) => d.sourceUrlFingerprint || createHash("sha256").update(d.href).digest("hex").slice(0, 24);

function leadKey(c: DiscoveryCluster, kind: "NEW" | "UPDATE"): string {
  const p = c.primaryHit;
  const notice = p.organizationId && p.normalizedNotifNumber ? `n:${p.normalizedNotifNumber}` : `u:${fingerprint(p)}`;
  return `${kind}:${p.organizationId || "?"}:${notice}`;
}

/** The CMS jobs leads are matched against (also the listing-page Grab, G1). */
export async function cmsJobs(): Promise<CmsJob[]> {
  const rows = await sql`
    SELECT id, organization_id, organization_name, coalesce(title_text, identity->'title'->>'value', '') AS title,
           identity->'notificationNumber'->>'value' AS notification_number,
           CASE WHEN identity->>'recruitmentYear' ~ '^[0-9]{4}$' THEN (identity->>'recruitmentYear')::int END AS year
    FROM recruitments WHERE draft_state <> 'ARCHIVED'`;
  return rows.map((r) => ({ id: String(r.id), organizationId: String(r.organization_id), organizationName: (r.organization_name as string | null) ?? null, title: String(r.title),
    notificationNumber: (r.notification_number as string | null) ?? null, year: (r.year as number | null) ?? null }));
}

/** Save one group as a lead (or as the lead it already is), with every place it was seen. */
async function saveLead(c: DiscoveryCluster, kind: "NEW" | "UPDATE", jobs: CmsJob[], now: string, linksReady = false): Promise<CollectedLead> {
  const hits = [c.primaryHit, ...c.additionalHits];
  const p = c.primaryHit;
  const key = leadKey(c, kind);
  const org = hits.find((h) => h.organizationId)?.organizationId || null;
  const orgName = hits.find((h) => h.organizationName)?.organizationName || null;
  const notice = hits.find((h) => h.notificationNumber)?.notificationNumber ?? null;
  const namedBody = (hits as Array<RawDiscovery & { namedBody?: string | null }>).find((h) => h.namedBody)?.namedBody ?? null;
  const match = matchLead({ organizationId: org, organizationName: org ? orgName : null, title: p.title, notificationNumber: notice, namedBody }, jobs);
  const fps = hits.map(fingerprint);
  const found = await sql`
    SELECT l.id, l.status FROM discovery_leads l
    WHERE l.lead_key = ${key}
       OR (l.kind = ${kind} AND EXISTS (SELECT 1 FROM discovery_lead_sources s WHERE s.lead_id = l.id AND s.item_fingerprint = ANY(${fps})))
    ORDER BY l.first_seen_at, l.id LIMIT 1`;
  let id: string;
  let status: string;
  let created = false;
  if (found.length) {
    id = String(found[0].id);
    status = String(found[0].status);
    // Seen again: the match is worked out again; the admin's status, reason and notes are left alone.
    await sql`
      UPDATE discovery_leads SET last_seen_at = ${now}, seen_runs = seen_runs + 1,
        organization_id = coalesce(organization_id, ${org}), organization_name = coalesce(organization_name, ${orgName}),
        notification_number = coalesce(notification_number, ${notice}),
        match_kind = ${match.kind}, match_recruitment_id = ${match.recruitmentId}, match_reason = ${match.reason},
        match_confidence = ${match.confidence}, match_candidates = ${JSON.stringify(match.candidates)}::jsonb
      WHERE id = ${id}`;
  } else {
    // A new announcement the CMS already has (same notice number, same organisation) starts as a duplicate.
    const dup = kind === "NEW" && match.kind === "DUPLICATE";
    status = dup ? "DUPLICATE" : "NEW";
    const reason = dup ? `the CMS already has this job: ${match.candidates[0].title} (${match.reason})` : null;
    const rows = await sql`
      INSERT INTO discovery_leads (lead_key, kind, title, organization_id, organization_name, notification_number, status, status_reason,
        match_kind, match_recruitment_id, match_reason, match_confidence, match_candidates, first_seen_at, last_seen_at)
      VALUES (${key}, ${kind}, ${p.title.slice(0, 500)}, ${org}, ${orgName}, ${notice}, ${status}, ${reason},
        ${match.kind}, ${match.recruitmentId}, ${match.reason}, ${match.confidence}, ${JSON.stringify(match.candidates)}::jsonb, ${now}, ${now})
      ON CONFLICT (lead_key) DO NOTHING RETURNING id`;
    if (rows.length) { id = String(rows[0].id); created = true; }
    else {
      const again = await sql`SELECT id, status FROM discovery_leads WHERE lead_key = ${key}`;
      id = String(again[0].id);
      status = String(again[0].status);
    }
  }
  let sourcesAdded = 0;
  for (const h of hits) {
    const r = await sql`
      INSERT INTO discovery_lead_sources (lead_id, source_id, source_name, source_tier, listing_url, item_url, item_fingerprint, pdf_url,
        title_seen, nearby_date, official, first_seen_at, last_seen_at)
      VALUES (${id}, ${h.sourceId}, ${h.sourceName}, ${h.sourceTier}, ${h.sourceUrl}, ${h.href}, ${fingerprint(h)}, ${h.pdfUrl ?? null},
        ${h.title.slice(0, 500)}, ${h.nearbyDate ?? null}, ${officialHost(hostOf(h.pdfUrl ?? h.href))}, ${now}, ${now})
      ON CONFLICT (lead_id, item_fingerprint) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at, seen_runs = discovery_lead_sources.seen_runs + 1
      RETURNING (xmax = 0) AS inserted`;
    if (r[0]?.inserted) sourcesAdded++;
  }
  // D2: a proposal only with both kinds of evidence: the lead's organisation ID IS the job's, and so is the notice
  // number (the matcher's DUPLICATE). Never confirmed here; a rejected pair is never proposed again (links.ts).
  if (linksReady && match.kind === "DUPLICATE" && match.recruitmentId) {
    const job = jobs.find((j) => j.id === match.recruitmentId);
    const sameOrganisationId = !!org && !!job && job.organizationId === org;
    const sameNotice = !!job && !!noticeKey(notice) && noticeKey(job.notificationNumber) === noticeKey(notice);
    await proposeSystemLink({ leadId: id, leadKind: kind, recruitmentId: match.recruitmentId, evidence: { sameOrganisationId, sameNotice },
      reason: `portal check: same organisation (${org}) and notice number (${notice})` });
  }
  return { id, key, kind, title: p.title, match: match.kind, status, created, sourcesAdded };
}

/** Leads of this run that may be the same recruitment by title only: said on both, never merged. */
async function relate(groups: Array<{ cluster: DiscoveryCluster; lead: CollectedLead }>) {
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j];
      if (a.lead.id === b.lead.id || a.lead.kind !== b.lead.kind) continue;
      const pa = a.cluster.primaryHit, pb = b.cluster.primaryHit;
      // A recognised organisation and closely alike titles, as before; or, for any two leads, the same body,
      // exam, year and post count or exam wording (relatedLeadTitles: Stage 1, the same job on two portals
      // whose organisation is not recognised). Never merged.
      const sim = pa.organizationId && pa.organizationId === pb.organizationId ? bigramJaccard(pa.titleSimilarityKey, pb.titleSimilarityKey) : 0;
      const reason = sim >= 0.75
        ? `titles ${Math.round(sim * 100)}% alike (not merged: no shared notice number or address)`
        : relatedLeadTitles({ title: pa.title, organizationId: pa.organizationId || null }, { title: pb.title, organizationId: pb.organizationId || null });
      if (!reason) continue;
      for (const [x, y] of [[a, b], [b, a]] as const) {
        await sql`
          UPDATE discovery_leads SET related_leads = related_leads || ${JSON.stringify([{ leadId: y.lead.id, reason }])}::jsonb
          WHERE id = ${x.lead.id} AND NOT related_leads @> ${JSON.stringify([{ leadId: y.lead.id }])}::jsonb`;
      }
    }
  }
}

export async function collectLeads(opts: CollectorOptions = {}): Promise<CollectorReport> {
  const fetchOne: FetchOne = opts.fetchSourceFn ?? ((u, o) => fetchSource(u, o));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = (opts.now ?? new Date()).toISOString();
  const sources = (opts.sources ?? getEnabledSources()).filter((s) => s.enabled).slice(0, MAX_SOURCES);

  // The CMS's jobs first: their organisations are how titles are recognised (D1).
  const jobs = await cmsJobs();
  const outcomes: SourceOutcome[] = [];
  const items: RawDiscovery[] = [];
  for (const [i, config] of sources.entries()) {
    if (i > 0 && config.rateLimitDelayMs) await sleep(config.rateLimitDelayMs);
    try {
      const r = await readSource(config, fetchOne, now, jobs);
      outcomes.push(r.outcome);
      items.push(...r.items);
    } catch (err) {
      outcomes.push({ id: config.id, url: config.url, status: "UNAVAILABLE", items: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const groups: Array<{ cluster: DiscoveryCluster; lead: CollectedLead }> = [];
  const linksReady = (await linkage()).state === "READY";
  for (const kind of ["NEW", "UPDATE"] as const) {
    for (const cluster of clusterDiscoveries(items.filter((d) => (d.kind ?? "NEW") === kind), { strongOnly: true })) {
      groups.push({ cluster, lead: await saveLead(cluster, kind, jobs, now, linksReady) });
    }
  }
  await relate(groups);
  const leads = groups.map((g) => g.lead);
  return {
    sources: outcomes, leads,
    created: leads.filter((l) => l.created).length,
    seenAgain: leads.filter((l) => !l.created).length,
    sourcesAdded: leads.reduce((n, l) => n + l.sourcesAdded, 0),
  };
}
