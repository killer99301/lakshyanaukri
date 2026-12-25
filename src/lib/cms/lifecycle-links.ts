// ═══════════════════════════════════════════════════════════
// Results, admit cards and answer keys shown on the public site
// ═══════════════════════════════════════════════════════════
//
// These lists are NOT maintained by hand. Each entry is a link an admin added
// to a published recruitment record (type RESULT, CUT_OFF, ADMIT_CARD or ANSWER_KEY)
// and that is either
//   - marked official, or
//   - a saved copy: our own copy of the document, recorded together with the
//     official address it was taken from. Always shown labelled as a copy.
// Any other link is ignored, so the site never lists a third-party page.
//
// An exam city slip is not an admit card, however it was saved (there is no link type for it): it is shown on its
// own job's page as "Exam city" and never on the admit card lists (owner, 25 Dec 2026).
// A link whose type, label and address disagree about what it is (an "admit card" at an answer key's address) is
// listed nowhere: a visitor would be told it is something it may not be. The admin's Needs attention list says so.

import type { PublishedRecruitmentSnapshot } from "@/lib/cms/projector";
import { readPublicData } from "@/lib/public-data-error";
import { isUnclearDocument, purposeOfLink } from "@/lib/link-purpose";
import type { LinkPurpose } from "@/types";

export type LifecycleKind = "result" | "admitCard" | "answerKey";

export interface LifecycleLink {
  id: string;
  /** Its list; "examCity" is shown on the job's own page only. */
  kind: LifecycleKind | "examCity";
  /** What the link is for: the words on its button (lib/link-purpose.ts). */
  purpose: LinkPurpose;
  /** The link's own label, e.g. "Tier-I Result". */
  label: string;
  url: string;
  jobTitle: string;
  jobSlug: string;
  organization: string;
  /** When the record carrying the link was last published. */
  updatedAtIso: string;
  /** Present when the link is our saved copy rather than the official page. */
  savedCopy?: { from: string; host: string; on?: string };
  /**
   * True when the entry comes from a stage's status ("result declared",
   * "admit card released") and no link of that kind has been added yet. It
   * then points to the recruiting body's official website.
   */
  fromStage?: boolean;
}

export interface LifecycleLinks {
  results: LifecycleLink[];
  admitCards: LifecycleLink[];
  answerKeys: LifecycleLink[];
}

const KIND_BY_TYPE: Record<string, LifecycleKind> = {
  RESULT: "result",
  // Cut-off marks are published with results and are listed alongside them.
  CUT_OFF: "result",
  ADMIT_CARD: "admitCard",
  ANSWER_KEY: "answerKey",
};

const isHttp = (value: string | undefined): value is string => !!value && /^https?:\/\//i.test(value);

export const EMPTY_LIFECYCLE_LINKS: LifecycleLinks = { results: [], admitCards: [], answerKeys: [] };

function savedCopyOf(link: { savedFrom?: string; savedOn?: string }): LifecycleLink["savedCopy"] {
  if (!isHttp(link.savedFrom)) return undefined;
  try {
    return { from: link.savedFrom, host: new URL(link.savedFrom).hostname.replace(/^www\./, ""), on: link.savedOn };
  } catch {
    return undefined;
  }
}

/** Pure: the listable result / admit card / answer key links of one published record. */
export function lifecycleLinksOf(snap: PublishedRecruitmentSnapshot): LifecycleLink[] {
  const out: LifecycleLink[] = [];
  let savedAsAdmitCard = false;
  (snap.links ?? []).forEach((link, index) => {
    if (!isHttp(link.url)) return;
    const purpose = purposeOfLink(link);
    const kind = purpose === "EXAM_CITY" ? "examCity" : KIND_BY_TYPE[link.type];
    if (!kind) return;
    const savedCopy = savedCopyOf(link);
    if (!link.official && !savedCopy) return;
    if (link.type === "ADMIT_CARD") savedAsAdmitCard = true;
    if (isUnclearDocument(link)) return;
    out.push({
      id: `${snap.id}-${index}`,
      kind,
      purpose,
      label: link.label,
      url: link.url,
      jobTitle: snap.title ?? snap.slug,
      jobSlug: snap.slug,
      organization: snap.organizationName,
      updatedAtIso: snap.projectedAt,
      ...(savedCopy ? { savedCopy } : {}),
    });
  });

  // A stage marked "result declared" or "admit card released" belongs on those
  // pages even before its own link is added. It is listed once per kind, only
  // when the record has no link of that kind, and only when there is an
  // official website to send the visitor to.
  const website = (snap.links ?? []).find((l) => l.type === "OFFICIAL_WEBSITE" && l.official && isHttp(l.url) && !l.savedFrom)?.url;
  if (website) {
    const stages = [...(snap.examStages ?? [])].sort((a, b) => b.order - a.order);
    const fromStage = (kind: LifecycleKind, status: string, words: string) => {
      if (out.some((l) => l.kind === kind)) return;
      // A city slip saved as the admit card: what the stage calls released may be the slip, so nothing is claimed.
      if (kind === "admitCard" && savedAsAdmitCard) return;
      const stage = stages.find((s) => s.status === status);
      if (!stage) return;
      out.push({
        id: `${snap.id}-stage-${kind}`,
        kind,
        purpose: "WEBSITE",
        label: `${stage.name}: ${words}`,
        url: website,
        jobTitle: snap.title ?? snap.slug,
        jobSlug: snap.slug,
        organization: snap.organizationName,
        updatedAtIso: snap.projectedAt,
        fromStage: true,
      });
    };
    fromStage("result", "RESULT_DECLARED", "result declared");
    fromStage("admitCard", "ADMIT_CARD_OUT", "admit card released");
  }
  return out;
}

/** Pure: those links across all published records, newest first. */
export function lifecycleLinksFrom(snapshots: PublishedRecruitmentSnapshot[]): LifecycleLinks {
  const all = snapshots.flatMap(lifecycleLinksOf);
  all.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  const of = (kind: LifecycleKind) => all.filter((l) => l.kind === kind);
  return { results: of("result"), admitCards: of("admitCard"), answerKeys: of("answerKey") };
}

/**
 * Reads the lists for a page. Empty lists only when no published job has such a link; a database failure throws
 * PublicDataUnavailableError (it used to show empty lists, and the page was cached that way).
 */
export async function getLifecycleLinks(): Promise<LifecycleLinks> {
  const snapshots = await readPublicData("published jobs (lifecycle links)", async () => {
    const { getAllPublishedSnapshots } = await import("@/lib/cms/public-repository");
    return getAllPublishedSnapshots();
  });
  return lifecycleLinksFrom(snapshots);
}
