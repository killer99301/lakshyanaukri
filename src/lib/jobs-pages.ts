// SEO-1 (Nov 2026): the job list's pages as real addresses, and related jobs, both from the published jobs.
//
// /jobs is page 1; /jobs/page/2, /jobs/page/3 … are the next ones, in the list's own default order ("Latest", no
// search or filter), so every published job is one plain <a href> away from the job list. Search engines do not
// click buttons: until this change the list's later pages existed only in the browser, and 30 of 46 job pages
// were linked from nowhere but the sitemap.

import type { Opportunity } from "@/types";
import { getOpportunityApplicationStatus } from "@/lib/lifecycle";
import { sortOpportunities } from "@/lib/filters";

/** Jobs on one page of the list (the same on /jobs and /jobs/page/N). */
export const JOBS_PER_PAGE = 10;

/** The address of page n of the job list: page 1 is /jobs itself, never /jobs/page/1. */
export function jobsPageHref(n: number): string {
  return n <= 1 ? "/jobs" : `/jobs/page/${n}`;
}

/**
 * The page number in /jobs/page/[page]: a whole number from 1 written without a leading zero ("2", not "02",
 * "2.0" or "+2"), so each page has exactly one address. Anything else is null (the address is not a page).
 */
export function parseJobsPageParam(raw: string | undefined): number | null {
  return raw && /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : null;
}

/** How many pages the list has (at least 1, so an empty list still has its first page). */
export function jobsPageCount(jobCount: number): number {
  return Math.max(1, Math.ceil(jobCount / JOBS_PER_PAGE));
}

/** The list in its default order: every job, latest first, exactly as /jobs shows it before any search or filter. */
export function defaultJobsOrder(jobs: Opportunity[]): Opportunity[] {
  // "Latest" does not depend on today's date, so any date gives the same order here and in the browser.
  return sortOpportunities(jobs, "latest", new Date(0));
}

/** The jobs on page n of the default list (empty past the end). */
export function jobsOnPage(jobs: Opportunity[], n: number): Opportunity[] {
  const start = (n - 1) * JOBS_PER_PAGE;
  return defaultJobsOrder(jobs).slice(start, start + JOBS_PER_PAGE);
}

/**
 * The page numbers the list's bar shows, unchanged by SEO-1: pages 1 to 5, then "…" and the last page. With the
 * Previous and Next controls also links, every page is still reachable link by link.
 */
export function pageNumbersShown(total: number): Array<number | "gap"> {
  const first = Array.from({ length: Math.min(total, 5) }, (_, i) => i + 1);
  return total > 5 ? [...first, "gap", total] : first;
}

const STILL_OPEN = new Set(["OPEN", "CLOSING_SOON", "UPCOMING"]);

/** An open job should be linked from at least this many job pages, where enough related pages exist. */
export const MIN_RELATED_LINKS = 3;

/** How closely two jobs are related: same organisation 4, same category 2, same state 1, added up; 0 is unrelated. */
function relation(a: Opportunity, b: Opportunity): number {
  const nationwide = (s: string | undefined) => !s || /^all\s*india$/i.test(s.trim());
  let score = 0;
  if (a.organizationId && a.organizationId === b.organizationId) score += 4;
  if (a.category && a.category === b.category) score += 2;
  if (!nationwide(a.state) && a.state === b.state) score += 1;
  return score;
}

/** A weaker tie, used only where the ones above run out: both central, both state or both public-sector jobs. */
function sameGovType(a: Opportunity, b: Opportunity): boolean {
  return a.type === "government" && b.type === "government" && !!a.govType && a.govType === b.govType;
}

/**
 * Every job page's "Similar Opportunities" links, worked out together (SEO-2, Dec 2026). Ranking each page on its own
 * gave a few jobs about 20 links and five open jobs none at all. Now:
 *   1. a page first links up to two jobs of the same organisation (open ones first, then the least linked);
 *   2. its other links go to open related jobs, always to the one linked least so far;
 *   3. an open job still short of MIN_RELATED_LINKS is linked from pages of the same kind of body (central, state, PSU);
 *   4. places left over go to other related jobs, as before.
 * The result depends only on the published jobs and the date, and every page is rebuilt when a job is published.
 */
export function relatedJobsPlan(all: Opportunity[], limit: number, now: Date): Map<string, Opportunity[]> {
  // By slug first, so jobs added at the same moment always come in the same order.
  const jobs = defaultJobsOrder([...all].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)));
  const rank = new Map(jobs.map((o, i) => [o.slug, i] as const));
  const openJobs = jobs.filter((o) => STILL_OPEN.has(getOpportunityApplicationStatus(o, now)));
  const isOpen = new Set(openJobs.map((o) => o.slug));
  const rows = new Map<string, Opportunity[]>(jobs.map((o) => [o.slug, []]));
  const inbound = new Map<string, number>(jobs.map((o) => [o.slug, 0]));

  // Closest first, then open jobs, then the latest.
  const ranked = (page: Opportunity, min: number) => jobs
    .filter((o) => o.slug !== page.slug && relation(page, o) >= min)
    .sort((a, b) => relation(page, b) - relation(page, a) || Number(isOpen.has(b.slug)) - Number(isOpen.has(a.slug))
      || rank.get(a.slug)! - rank.get(b.slug)!);
  const add = (page: Opportunity, o: Opportunity) => {
    rows.get(page.slug)!.push(o);
    inbound.set(o.slug, inbound.get(o.slug)! + 1);
  };
  const hasRoom = (page: Opportunity, o: Opportunity) => {
    const row = rows.get(page.slug)!;
    return page.slug !== o.slug && row.length < limit && !row.includes(o);
  };
  // Links the least-linked open job from its closest page with room, again and again, until none is below `upTo`.
  const share = (score: (page: Opportunity, o: Opportunity) => number, upTo: number) => {
    const left = new Set(openJobs);
    while (left.size > 0) {
      let target: Opportunity | undefined;
      for (const o of left) if (!target || inbound.get(o.slug)! < inbound.get(target.slug)!) target = o;
      if (!target || inbound.get(target.slug)! >= upTo) return;
      let from: Opportunity | undefined;
      let best = 0;
      for (const page of jobs) {
        const s = hasRoom(page, target) ? score(page, target) : 0;
        // Equally close pages: the one with the most room, so no page is filled before the others.
        if (s > best || (s > 0 && s === best && rows.get(page.slug)!.length < rows.get(from!.slug)!.length)) { best = s; from = page; }
      }
      if (from) add(from, target); else left.delete(target);
    }
  };
  const weak = (page: Opportunity, o: Opportunity) => (sameGovType(page, o) ? 1 : 0);

  for (const page of jobs) {
    const sameOrg = jobs.filter((o) => o.slug !== page.slug && !!o.organizationId && o.organizationId === page.organizationId)
      .sort((a, b) => Number(isOpen.has(b.slug)) - Number(isOpen.has(a.slug)) || inbound.get(a.slug)! - inbound.get(b.slug)!
        || relation(page, b) - relation(page, a) || rank.get(a.slug)! - rank.get(b.slug)!);
    for (const o of sameOrg.slice(0, Math.min(2, limit))) add(page, o);
  }
  share(relation, MIN_RELATED_LINKS);
  share(weak, MIN_RELATED_LINKS);
  share(relation, Infinity);
  for (const page of jobs) for (const o of ranked(page, 1)) if (hasRoom(page, o)) add(page, o);
  share(weak, Infinity);

  for (const page of jobs) {
    const order = new Map(ranked(page, 0).map((o, i) => [o.slug, i] as const));
    rows.get(page.slug)!.sort((a, b) => order.get(a.slug)! - order.get(b.slug)!);
  }
  return rows;
}

// The plan is the same for every page, so a build or a refresh works it out once, not once per page. Only slugs are
// kept: the jobs handed back always come from the list just read. Anything the plan depends on is in the key.
let lastPlan: { key: string; slugs: Map<string, string[]> } | null = null;

/** Jobs related to this one, for its "Similar Opportunities" links (see relatedJobsPlan). Never the job itself. */
export function rankRelatedJobs(job: Opportunity, all: Opportunity[], limit: number, now: Date): Opportunity[] {
  const key = JSON.stringify([limit, defaultJobsOrder(all).map((o) => [o.slug, o.organizationId, o.category, o.state,
    o.type === "government" ? o.govType : o.type, STILL_OPEN.has(getOpportunityApplicationStatus(o, now))])]);
  if (lastPlan?.key !== key) {
    const plan = relatedJobsPlan(all, limit, now);
    lastPlan = { key, slugs: new Map([...plan].map(([slug, jobs]) => [slug, jobs.map((o) => o.slug)])) };
  }
  const bySlug = new Map(all.map((o) => [o.slug, o] as const));
  return (lastPlan.slugs.get(job.slug) ?? []).flatMap((slug) => bySlug.get(slug) ?? []);
}
