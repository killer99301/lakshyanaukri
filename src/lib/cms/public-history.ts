// Which of a job's announcements the public reads (lib/cms/public-repository.ts). Pure, and on its own so that the
// scheduled refresh, which only reads, loads nothing that writes or sends announcements.

import type { UpdateRecord } from "@/types";

type SupersededNote = NonNullable<UpdateRecord["superseded"]>;

/**
 * Public history holds only what was public (owner, 25 Dec 2026). An announcement replaced before it ever went out
 * is a draft: shown under "Earlier notices, since corrected" it would tell of a correction nobody saw. So a
 * superseded one is kept only when `everCurrent` has its id: it was current in some published version of the job.
 * Being in the newest version already superseded does not count. One that was public and points to such a draft as its
 * replacement is pointed on to what replaced the draft. For what the public reads only: the record, the published
 * version and the change history keep every entry.
 */
export function publicHistoryOnly(list: readonly UpdateRecord[] | undefined | null, everCurrent: ReadonlySet<string>): UpdateRecord[] {
  const all = [...(list ?? [])];
  const drafts = new Map(all.filter((u) => u.superseded && !everCurrent.has(u.id)).map((u) => [u.id, u.superseded!]));
  if (drafts.size === 0) return all;
  return all.filter((u) => !drafts.has(u.id)).map((u) => {
    let by = u.superseded?.replacedBy;
    if (!u.superseded || !by || !drafts.has(by)) return u;
    let sourceUrl = u.superseded.sourceUrl;
    const seen = new Set<string>();
    while (by && drafts.has(by)) {
      const note: SupersededNote | undefined = seen.has(by) ? undefined : drafts.get(by);
      seen.add(by);
      sourceUrl = sourceUrl ?? note?.sourceUrl;
      by = note?.replacedBy;
    }
    const { replacedBy: _draft, sourceUrl: _was, ...rest } = u.superseded;
    void _draft; void _was;
    return { ...u, superseded: { ...rest, ...(by ? { replacedBy: by } : {}), ...(sourceUrl ? { sourceUrl } : {}) } };
  });
}
