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

// ─── Similar Opportunities ───
//
// Which jobs a candidate reading this one would also consider. Judged only from what the job already says: its
// category, qualification, kind of organisation, and the kind of work named in its title.

/** Kinds of work, as job titles name them. A title can name none, or more than one. */
const FIELDS: Array<[string, RegExp]> = [
  ["police", /\b(police|constable|sub[- ]?inspector|warder|jailor|prisons?|si)\b/i],
  ["forces", /\b(afcat|cds|nda|coast guard|air force|navy|army)\b/i],
  ["doctors", /\b(medical officer|surgeon|physician|microbiology)\b/i],
  ["health", /\b(paramedical|nurs\w*|pharmacist|health)\b/i],
  ["engineering", /\b(engineers?|technical services)\b/i],
  ["finance", /\b(finance|accounts officer)\b/i],
  ["trades", /\b(technician|tradesman|artisan)\b/i],
  ["agriculture", /\b(agricultur\w*|icar|seeds|veterinary)\b/i],
  ["courts", /\b(courts?|judicial|judge)\b/i],
  ["teaching", /\b(teacher|education)\b/i],
  ["civil-services", /\b(civil services examination \(cse\)|combined competitive|group[- ]?(1|2|i|ii)\b)/i],
];

/** From the title; when it names none, engineering if at least half of the posts are engineering posts. */
function fieldsOf(o: Opportunity): string[] {
  const named = FIELDS.filter(([, words]) => words.test(o.title)).map(([name]) => name);
  const posts = (o.type === "government" && o.vacancyBreakdown) || [];
  const engineers = posts.filter((p) => /\b(engineer|mechanical|electrical|electronics|civil(?! (police|judge|services?)))\b/i.test(p.post ?? "")).length;
  return named.length === 0 && engineers > 0 && engineers * 2 >= posts.length ? ["engineering"] : named;
}

/** Categories that are one family of exams, where a board's own jobs go together at any qualification level. */
const EXAM_FAMILIES = new Set(["railway", "ssc", "defence"]);

const isApprentice = (o: Opportunity) => /\bapprentices?\b/i.test(o.title);

/** The job's category; "government" covers everything from doctors to clerks, so there the kind of body decides. */
function sectorOf(o: Opportunity): string | null {
  if (o.category !== "government") return o.category || null;
  if (o.type === "government" && o.govType === "PSU") return "psu";
  if ((o.type === "government" && o.govType === "PSU Bank") || /\bbank\b/i.test(o.organizationName ?? "")) return "banking";
  return null;
}

const LEVEL: Record<string, number> = { "10th Pass": 1, "12th Pass": 2, ITI: 2, Diploma: 3, Graduate: 4, "Post Graduate": 5 };

/** Steps between the two jobs' qualifications (0 is the same), or null when either is not known. */
function qualificationGap(a: Opportunity, b: Opportunity): number | null {
  const x = LEVEL[a.qualification], y = LEVEL[b.qualification];
  return x && y ? Math.abs(x - y) : null;
}

/**
 * How similar two jobs are for a candidate; 0 means not similar, and the pair is never linked. Apprenticeships go
 * with apprenticeships only. Otherwise the jobs must share the kind of work, the category or the organisation, ask
 * for the same or the next qualification level (a board's own exams and doctors' posts aside), and not name different
 * kinds of work. The same state or the same
 * kind of body never makes two jobs similar; they only put one similar job before another.
 */
export function similarity(a: Opportunity, b: Opportunity): number {
  if (isApprentice(a) !== isApprentice(b)) return 0;
  const gap = qualificationGap(a, b);
  const near = gap !== null && gap <= 1;
  const fa = fieldsOf(a), fb = fieldsOf(b);
  const sameField = fa.some((f) => fb.includes(f));
  // A teacher's or an engineer's job is no match for one that names no such work.
  const otherField = (fa.length > 0 || fb.length > 0) && !sameField;
  const sector = sectorOf(a);
  const sameSector = sector !== null && sector === sectorOf(b);
  const sameOrg = !!a.organizationId && a.organizationId === b.organizationId;

  // Notices with doctors' posts often cover other health posts too and list only the lowest level.
  const alike = (sameField && (near || sameOrg || (fa.includes("doctors") && fb.includes("doctors"))))
    || (isApprentice(a) && near && (sector === "banking") === (sectorOf(b) === "banking"))
    || (sameOrg && sameSector && (near || EXAM_FAMILIES.has(sector!)))
    // One organisation's jobs also when a qualification is not known; other organisations' only when it is.
    || (sameOrg && (near || gap === null) && !otherField) || (sameSector && near && !otherField);
  if (!alike) return 0;

  const state = (o: Opportunity) => (!o.state || /all\s*india/i.test(o.state) ? null : o.state);
  let score = 1;
  if (sameOrg) score += 4;
  if (sameField) score += 4;
  if (sameSector) score += 3;
  if (gap === 0) score += 2; else if (near) score += 1;
  if (a.type === "government" && b.type === "government" && a.govType === b.govType) score += 1;
  if (state(a) && state(a) === state(b)) score += 1;
  return score;
}

/**
 * Every job page's "Similar Opportunities" links, worked out together (SEO-2, Dec 2026). Only similar jobs are ever
 * linked (see similarity), so a page shows fewer than `limit`, or no box, when there are no more of them.
 *   1. a page with similar open jobs shows open jobs only; without any, similar closed ones;
 *   2. its first two links are its closest matches, the least linked first among equals;
 *   3. its other places go to the similar job linked least so far, so no similar open job is left out.
 * The result depends only on the published jobs and the date, and every page is rebuilt when a job is published.
 */
export function relatedJobsPlan(all: Opportunity[], limit: number, now: Date): Map<string, Opportunity[]> {
  // By slug first, so jobs added at the same moment always come in the same order.
  const jobs = defaultJobsOrder([...all].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)));
  const rows = new Map<string, Opportunity[]>(jobs.map((o) => [o.slug, []]));
  const inbound = new Map<string, number>(jobs.map((o) => [o.slug, 0]));
  const open = new Set(jobs.filter((o) => STILL_OPEN.has(getOpportunityApplicationStatus(o, now))).map((o) => o.slug));

  // Each page's candidates, closest first, then the latest (sort keeps the list's order among equals).
  type Match = { o: Opportunity; score: number };
  const matches = new Map<string, Match[]>(jobs.map((page) => {
    const similar = jobs.filter((o) => o.slug !== page.slug).map((o) => ({ o, score: similarity(page, o) })).filter((m) => m.score > 0);
    const openOnes = similar.filter((m) => open.has(m.o.slug));
    return [page.slug, (openOnes.length > 0 ? openOnes : similar).sort((a, b) => b.score - a.score)];
  }));
  const add = (page: Opportunity, o: Opportunity) => {
    rows.get(page.slug)!.push(o);
    inbound.set(o.slug, inbound.get(o.slug)! + 1);
  };

  for (const page of jobs) {
    for (let n = 0; n < Math.min(2, limit); n++) {
      const left = matches.get(page.slug)!.filter((m) => !rows.get(page.slug)!.includes(m.o));
      const best = left.filter((m) => m.score === left[0].score)
        .reduce<Match | null>((a, m) => (!a || inbound.get(m.o.slug)! < inbound.get(a.o.slug)! ? m : a), null);
      if (best) add(page, best.o);
    }
  }

  const left = new Set(jobs);
  while (left.size > 0) {
    let target: Opportunity | null = null;
    for (const o of left) if (!target || inbound.get(o.slug)! < inbound.get(target.slug)!) target = o;
    let from: Opportunity | null = null;
    let best = 0;
    for (const page of jobs) {
      const row = rows.get(page.slug)!;
      if (row.length >= limit || row.includes(target!)) continue;
      const score = matches.get(page.slug)!.find((m) => m.o === target)?.score ?? 0;
      // Equally close pages: the one with the most room, so no page is filled before the others.
      if (score > best || (from && score === best && row.length < rows.get(from.slug)!.length)) { best = score; from = page; }
    }
    if (from) add(from, target!); else left.delete(target!);
  }

  for (const page of jobs) {
    const order = new Map(matches.get(page.slug)!.map((m, i) => [m.o.slug, i] as const));
    rows.get(page.slug)!.sort((a, b) => order.get(a.slug)! - order.get(b.slug)!);
  }
  return rows;
}

// The plan is the same for every page, so a build or a refresh works it out once, not once per page. Only slugs are
// kept: the jobs handed back always come from the list just read. Anything the plan depends on is in the key.
let lastPlan: { key: string; slugs: Map<string, string[]> } | null = null;

/** Jobs similar to this one, for its "Similar Opportunities" links (see relatedJobsPlan). Never the job itself. */
export function rankRelatedJobs(job: Opportunity, all: Opportunity[], limit: number, now: Date): Opportunity[] {
  const key = JSON.stringify([limit, defaultJobsOrder(all).map((o) => [o.slug, o.title, fieldsOf(o), o.organizationId, o.organizationName,
    o.category, o.state, o.qualification, o.type === "government" ? o.govType : o.type,
    STILL_OPEN.has(getOpportunityApplicationStatus(o, now))])]);
  if (lastPlan?.key !== key) {
    const plan = relatedJobsPlan(all, limit, now);
    lastPlan = { key, slugs: new Map([...plan].map(([slug, jobs]) => [slug, jobs.map((o) => o.slug)])) };
  }
  const bySlug = new Map(all.map((o) => [o.slug, o] as const));
  return (lastPlan.slugs.get(job.slug) ?? []).flatMap((slug) => bySlug.get(slug) ?? []);
}
