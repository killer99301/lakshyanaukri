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

/**
 * Jobs related to this one, for the job page's "Similar Opportunities" links. Only jobs that share something real:
 * the same organisation (strongest), the same category, or the same state (a nationwide job is not "the same state"
 * as every other one). Ties go to jobs still open for applications, then to the latest. Never the job itself.
 */
export function rankRelatedJobs(job: Opportunity, all: Opportunity[], limit: number, now: Date): Opportunity[] {
  const nationwide = (s: string | undefined) => !s || /^all\s*india$/i.test(s.trim());
  const scored = all
    .filter((o) => o.id !== job.id && o.slug !== job.slug)
    .map((o) => {
      let score = 0;
      if (o.organizationId && o.organizationId === job.organizationId) score += 4;
      if (o.category && o.category === job.category) score += 2;
      if (!nationwide(job.state) && o.state === job.state) score += 1;
      const open = STILL_OPEN.has(getOpportunityApplicationStatus(o, now)) ? 1 : 0;
      return { o, score, open };
    })
    .filter((x) => x.score > 0);
  const latest = defaultJobsOrder(scored.map((x) => x.o));
  const rank = new Map(latest.map((o, i) => [o, i] as const));
  return scored
    .sort((a, b) => b.score - a.score || b.open - a.open || rank.get(a.o)! - rank.get(b.o)!)
    .slice(0, limit)
    .map((x) => x.o);
}
