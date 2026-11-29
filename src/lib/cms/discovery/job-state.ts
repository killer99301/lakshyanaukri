// ═══════════════════════════════════════════════════════════
// A matched CMS job's state, in the admin's words (R5)
// ═══════════════════════════════════════════════════════════
//
// Pure and client-safe. Shown beside every match in the listing finder and the New Jobs Found inbox, so the admin
// sees at once whether a found job is already live, a draft, approved but not yet published, or archived.

import type { CmsJobState } from "@/lib/cms/discovery/match";

export const JOB_STATE_LABEL: Record<CmsJobState | "DELETED", string> = {
  PUBLISHED: "Published",
  APPROVED: "Approved, not yet published",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
  DELETED: "No longer in the CMS",
};

/** The tone a state is shown in: live is green, work in progress amber, archived or gone muted. */
export const JOB_STATE_TONE: Record<CmsJobState | "DELETED", "green" | "amber" | "muted"> = {
  PUBLISHED: "green", APPROVED: "amber", DRAFT: "amber", ARCHIVED: "muted", DELETED: "muted",
};

/**
 * What a found item is, against the CMS, in one word for the admin (R5): NEW (no CMS job like it), the matched job's
 * state for a duplicate or strong match (PUBLISHED, DRAFT, APPROVED, ARCHIVED), or POSSIBLE (for the admin to confirm).
 * A matched job with update signals is also a POSSIBLE_UPDATE; that is said beside it, never applied.
 */
export function foundStatus(f: { match?: string | null; maybe: Array<{ kind?: string; state?: CmsJobState }>; updateSignals?: string[] }):
  { status: "NEW" | "POSSIBLE" | CmsJobState | "IN_CMS"; possibleUpdate: boolean } {
  const sure = f.match === "DUPLICATE" || f.match === "STRONG";
  const job = sure ? f.maybe.find((m) => m.kind === f.match) : null;
  const possibleUpdate = sure && (f.updateSignals?.length ?? 0) > 0;
  if (job) return { status: job.state ?? "IN_CMS", possibleUpdate };
  if (f.match === "POSSIBLE" || f.maybe.length > 0) return { status: "POSSIBLE", possibleUpdate: false };
  return { status: "NEW", possibleUpdate: false };
}
