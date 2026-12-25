// ═══════════════════════════════════════════════════════════
// CMS Public Repository — read path for published_recruitments
// ═══════════════════════════════════════════════════════════
//
// Called only from the public read path (src/lib/repository.ts).
// Every query here leaves out archived jobs and jobs taken off the site, so
// one place decides what the public can see.
// Never called from admin routes — admin reads go through repository.ts.
// ═══════════════════════════════════════════════════════════

import { sql } from "@/lib/db";
import type { PublishedRecruitmentSnapshot } from "@/lib/cms/projector";
import type { UpdateRecord } from "@/types";
import { publicHistoryOnly } from "@/lib/cms/public-history";

/**
 * The announcements that were current in any published version of the job `latest.id` (owner, 25 Dec 2026: a
 * replaced draft that was never public is not public history). Read only for a job whose newest version has a
 * replaced announcement; null for every other job, and when none was ever current.
 */
const everCurrentUpdates = () => sql`
  CASE WHEN jsonb_path_exists(latest.snapshot, '$.updates[*].superseded') THEN (
    SELECT jsonb_agg(DISTINCT u->>'id')
    FROM published_recruitments v
    CROSS JOIN LATERAL jsonb_path_query(v.snapshot, '$.updates[*]') AS u
    WHERE v.recruitment_id = latest.id AND u->>'superseded' IS NULL
  ) END`;

function asPublic(snapshot: PublishedRecruitmentSnapshot, everCurrent: unknown): PublishedRecruitmentSnapshot {
  if (!Array.isArray(snapshot.updates)) return snapshot;
  const ids = new Set(Array.isArray(everCurrent) ? everCurrent.map(String) : []);
  return { ...snapshot, updates: publicHistoryOnly(snapshot.updates as UpdateRecord[], ids) };
}

/**
 * Returns the most recent published snapshot for a given slug.
 * Joins through recruitments.slug (indexed) to published_recruitments.
 * Returns null if no published record exists for this slug.
 */
export async function getPublishedBySlug(
  slug: string,
): Promise<PublishedRecruitmentSnapshot | null> {
  const rows = await sql`
    SELECT latest.snapshot, ${everCurrentUpdates()} AS ever_current_updates
    FROM (
      SELECT r.id, pr.snapshot
      FROM published_recruitments pr
      JOIN recruitments r ON r.id = pr.recruitment_id
      WHERE r.slug = ${slug}
        AND r.last_published_revision IS NOT NULL
        AND r.draft_state != 'ARCHIVED'
        AND r.taken_down IS NULL
      ORDER BY pr.published_at DESC
      LIMIT 1
    ) latest
  `;
  if (rows.length === 0) return null;
  return asPublic(rows[0].snapshot as PublishedRecruitmentSnapshot, rows[0].ever_current_updates);
}

/**
 * Returns all slugs with at least one published snapshot.
 * Used by generateStaticParams to include CMS records in the static route set.
 */
export async function getPublishedSlugs(): Promise<string[]> {
  const rows = await sql`
    SELECT DISTINCT r.slug
    FROM published_recruitments pr
    JOIN recruitments r ON r.id = pr.recruitment_id
    WHERE r.last_published_revision IS NOT NULL
      AND r.draft_state != 'ARCHIVED'
      AND r.taken_down IS NULL
    ORDER BY r.slug
  `;
  return rows.map((r) => r.slug as string);
}

/**
 * Returns the most recent published snapshot for every recruitment that has
 * ever been published, is not ARCHIVED and is not taken off the site. Includes records reverted to DRAFT
 * after publication — public pages continue to serve their last snapshot.
 * Single batch query — no N+1. Used by the /jobs marketplace listing.
 */
export async function getAllPublishedSnapshots(): Promise<PublishedRecruitmentSnapshot[]> {
  // first_published_at is the earliest publication of the record, so editing
  // and republishing a job does not make it look newly added.
  const rows = await sql`
    SELECT latest.snapshot, latest.first_published_at, ${everCurrentUpdates()} AS ever_current_updates
    FROM (
      SELECT DISTINCT ON (r.id)
        r.id,
        pr.snapshot,
        (SELECT MIN(p.published_at) FROM published_recruitments p WHERE p.recruitment_id = r.id) AS first_published_at
      FROM published_recruitments pr
      JOIN recruitments r ON r.id = pr.recruitment_id
      WHERE r.last_published_revision IS NOT NULL
        AND r.draft_state != 'ARCHIVED'
        AND r.taken_down IS NULL
      ORDER BY r.id, pr.published_at DESC
    ) latest
    ORDER BY latest.id
  `;
  return rows.map((row) => {
    const first = row.first_published_at;
    return {
      ...asPublic(row.snapshot as PublishedRecruitmentSnapshot, row.ever_current_updates),
      firstPublishedAt: first ? new Date(first as string | Date).toISOString() : undefined,
    };
  });
}
