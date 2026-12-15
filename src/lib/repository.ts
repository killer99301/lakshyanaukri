// ═══════════════════════════════════════════════════════════
// Career Campus — Repository (Data Access Abstraction)
// ═══════════════════════════════════════════════════════════
// ALL data access goes through this file.
// Government recruitments: exclusively via CMS (published_recruitments).
// Private jobs and internships: via static TypeScript arrays.
// Components and pages NEVER import from data/ directly.
// ═══════════════════════════════════════════════════════════

import type { Opportunity, PrivateJob, Internship } from "@/types";
import type { PublishedRecruitmentSnapshot } from "@/lib/cms/projector";
import { PRIVATE_JOBS } from "@/data/private";
import { INTERNSHIPS } from "@/data/internships";
import { snapshotToGovernmentRecruitment } from "@/lib/cms/adapter";
import { readPublicData } from "@/lib/public-data-error";
import { rankRelatedJobs } from "@/lib/jobs-pages";
// public-repository imports db.ts which throws at module-init when DATABASE_URL is
// absent (e.g. in the browser). Import it dynamically inside the two async functions
// that need it so the client bundle for "use client" components never includes db.ts.

// ─── Internal Dataset Assembly ──────────────────────────

/**
 * Assembles ALL opportunities from static data files (including NOT_VERIFIED).
 * Government recruitments are exclusively in the CMS and not included here.
 * For internal/validation use only. Public-facing surfaces should use
 * assembleVerifiedDataset() instead.
 */
function assembleDataset(): Opportunity[] {
  return [
    ...PRIVATE_JOBS,
    ...INTERNSHIPS,
  ];
}

/**
 * Assembles only VERIFIED and PARTIALLY_VERIFIED opportunities.
 * NOT_VERIFIED records are excluded — they must never enter production listings.
 */
function assembleVerifiedDataset(): Opportunity[] {
  return assembleDataset().filter(
    (opp) =>
      opp.provenance.status === "VERIFIED" ||
      opp.provenance.status === "PARTIALLY_VERIFIED"
  );
}

// ─── Public Repository API ───────────────────────────────

/**
 * Returns ALL opportunities including NOT_VERIFIED.
 * Used only by the Trust Gate validation pipeline.
 * Pages and components MUST use getAllVerifiedOpportunities() instead.
 */
export function getAllOpportunities(): Opportunity[] {
  return assembleDataset();
}

/**
 * Returns only VERIFIED and PARTIALLY_VERIFIED opportunities.
 * This is the correct data source for all production-facing surfaces:
 * the jobs marketplace, job cards, filter counts, static params, etc.
 * NOT_VERIFIED records are never included.
 */
export function getAllVerifiedOpportunities(): Opportunity[] {
  return assembleVerifiedDataset();
}

/**
 * Returns all PUBLISHED CMS government recruitments merged with static private/internship records.
 * Uses a single batch query — no N+1. Safe for server-side use only (async, touches DB).
 *
 * The `loader` parameter is for testing only — pass a mock to avoid DB calls.
 * A database failure throws PublicDataUnavailableError (it used to return the static records only, which are
 * empty, so a page rendered during an outage was cached with no jobs). No published job is not an error.
 */
export async function getAllVerifiedOpportunitiesWithCMS(
  loader?: () => Promise<PublishedRecruitmentSnapshot[]>,
): Promise<Opportunity[]> {
  const staticOps = assembleVerifiedDataset();
  const getSnapshots = loader ?? (async () => {
    const { getAllPublishedSnapshots } = await import("@/lib/cms/public-repository");
    return getAllPublishedSnapshots();
  });
  const snapshots = await readPublicData("published jobs", getSnapshots);
  const cmsOps = snapshots.map(snapshotToGovernmentRecruitment);
  return [...cmsOps, ...staticOps];
}

/**
 * R3: the PUBLISHED CMS recruitments only (no static records), as public pages receive them: the published
 * snapshot through the adapter, so announcements are the allowlisted public copy. Taken-down and archived jobs
 * are left out by the query. An empty list only when nothing is published; a database failure throws
 * PublicDataUnavailableError instead of looking like an empty archive.
 */
export async function getPublishedCmsOpportunities(): Promise<Opportunity[]> {
  const snapshots = await readPublicData("published jobs", async () => {
    const { getAllPublishedSnapshots } = await import("@/lib/cms/public-repository");
    return getAllPublishedSnapshots();
  });
  return snapshots.map(snapshotToGovernmentRecruitment);
}

/**
 * Find an opportunity by its URL slug. Returns undefined if not found.
 * CMS-first: checks published_recruitments before the static repository; a slug the CMS does not have is
 * looked up in the static records (undefined, so a normal 404, when neither has it). A database failure throws
 * PublicDataUnavailableError: it used to fall through to "not found", and the job page was cached as a 404.
 */
export async function getBySlug(slug: string): Promise<Opportunity | undefined> {
  const snapshot = await readPublicData("published job by slug", async () => {
    const { getPublishedBySlug } = await import("@/lib/cms/public-repository");
    return getPublishedBySlug(slug);
  });
  if (snapshot) return snapshotToGovernmentRecruitment(snapshot);
  return assembleVerifiedDataset().find((opp) => opp.slug === slug);
}

/**
 * Find an opportunity by its ID. Returns undefined if not found.
 * Only searches verified records.
 */
export function getById(id: string): Opportunity | undefined {
  return assembleVerifiedDataset().find((opp) => opp.id === id);
}

/**
 * Get slugs from the static data layer only — no DB call.
 * Used by validate.ts and other tooling that doesn't need CMS records.
 */
export function getAllStaticSlugs(): string[] {
  return assembleVerifiedDataset().map((opp) => opp.slug);
}

/**
 * Get all URL slugs — used for generateStaticParams() in Next.js.
 * CMS-first: CMS-published slugs take precedence over static.
 * Falls back to static slugs if the CMS is unreachable.
 */
export async function getAllSlugs(): Promise<string[]> {
  const staticSlugs = assembleVerifiedDataset().map((opp) => opp.slug);
  try {
    const { getPublishedSlugs } = await import("@/lib/cms/public-repository");
    const cmsSlugs = await getPublishedSlugs();
    const seen = new Set(cmsSlugs);
    for (const s of staticSlugs) seen.add(s);
    return Array.from(seen);
  } catch {
    return staticSlugs;
  }
}

/**
 * Get only private jobs. Returns verified only.
 */
export function getPrivateJobs(): PrivateJob[] {
  return PRIVATE_JOBS.filter(
    (j) =>
      j.provenance.status === "VERIFIED" ||
      j.provenance.status === "PARTIALLY_VERIFIED"
  );
}

/**
 * Get only internships. Returns verified only.
 */
export function getInternships(): Internship[] {
  return INTERNSHIPS.filter(
    (i) =>
      i.provenance.status === "VERIFIED" ||
      i.provenance.status === "PARTIALLY_VERIFIED"
  );
}

/**
 * Jobs related to the given one (shared out so every open job is linked; see relatedJobsPlan), for the job page's
 * "Similar Opportunities" links. Excludes the given job. Published jobs and verified static records only.
 *
 * SEO-1: it used to read the static records only, which hold no government job, so those links were always
 * empty. A database failure throws, like the job page's own read, so a cached page keeps its links.
 */
export async function getRelated(
  opportunity: Opportunity,
  limit = 4,
  loader?: () => Promise<PublishedRecruitmentSnapshot[]>,
): Promise<Opportunity[]> {
  const all = await getAllVerifiedOpportunitiesWithCMS(loader);
  return rankRelatedJobs(opportunity, all, limit, new Date());
}

/**
 * Get opportunities matching a predicate. Uses verified dataset.
 */
export function getFilteredCount(predicate: (opp: Opportunity) => boolean): number {
  return assembleVerifiedDataset().filter(predicate).length;
}

/**
 * Total count of verified opportunities in the repository.
 */
export function getTotalCount(): number {
  return assembleVerifiedDataset().length;
}

