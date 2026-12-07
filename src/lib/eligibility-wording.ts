// ═══════════════════════════════════════════════════════════
// How eligibility results are worded (Eligibility Engine 2.0, Phase P1)
// ═══════════════════════════════════════════════════════════
//
// Presentation only. Every verdict comes, unchanged, from the age engine (eligibility.ts) and the finder
// (eligibility-finder.ts); this file only names them for the visitor. Two checks exist today: age on the
// notice's cut-off date, and the lowest qualification level any post asks for. Nothing here says more was
// checked than that, and no result here means a visitor can apply: overall eligibility always rests with the
// official notification.

import type { AgeVerdict } from "@/lib/eligibility";
import type { FinderVerdict, PartVerdict } from "@/lib/eligibility-finder";

// ─── One check at a time ──────────────────────────────────

export type CheckStatus = "MEETS" | "DOES_NOT_MEET" | "CANNOT_DETERMINE";

/** The age engine's verdict as one of three states. The verdict itself is never changed. */
export function ageStatusOf(verdict: AgeVerdict): CheckStatus {
  switch (verdict) {
    case "WITHIN":
    case "WITHIN_RELAXED":
      return "MEETS";
    case "TOO_YOUNG":
    case "TOO_OLD":
      return "DOES_NOT_MEET";
    default:
      // CHECK_NOTICE, RELAXATION_UNKNOWN, UNKNOWN
      return "CANNOT_DETERMINE";
  }
}

/** A finder part (age or qualification) as one of three states. */
export function partStatusOf(verdict: PartVerdict): CheckStatus {
  return verdict === "OK" ? "MEETS" : verdict === "NO" ? "DOES_NOT_MEET" : "CANNOT_DETERMINE";
}

export const AGE_STATUS_LABEL: Record<CheckStatus, string> = {
  MEETS: "Meets the age requirement",
  DOES_NOT_MEET: "Does not meet the age requirement",
  CANNOT_DETERMINE: "Cannot determine automatically",
};

/** The qualification check compares only the level held with the lowest level any post asks for. */
export const QUALIFICATION_STATUS_LABEL: Record<CheckStatus, string> = {
  MEETS: "Appears to meet the minimum level on record",
  DOES_NOT_MEET: "Does not meet the minimum level on record",
  CANNOT_DETERMINE: "Cannot determine automatically",
};

/** A private job or internship with no age limit stated has no age requirement to meet. */
export const NO_AGE_LIMIT_LABEL = "No age limit stated";

export const CHECK_NAMES = {
  age: "Age",
  qualification: "Basic qualification",
  other: "Other requirements",
} as const;

// ─── The finder's three groups ────────────────────────────

export const FINDER_GROUP_TEXT: Record<FinderVerdict, { title: string; blurb: string }> = {
  ELIGIBLE: {
    title: "Age and basic qualification appear to meet the requirements checked",
    blurb:
      // Some jobs in this group state no age limit at all (a private job or internship), so the age half is worded
      // for both: never "within the limit" where no limit is recorded.
      "Your age is within the age limit on record, or the job states no age limit, and you hold at least the lowest "
      + "qualification level on record. This is not a full eligibility check: other conditions in each notice have not "
      + "been assessed. Open the job and check the official notification before applying.",
  },
  CHECK: {
    title: "Cannot be determined automatically",
    blurb:
      "Something could not be settled from what is on record, or a restriction is recorded. Check the official "
      + "notification before applying.",
  },
  NOT_ELIGIBLE: {
    title: "Does not meet a requirement checked",
    blurb: "Your age or basic qualification is outside what is on record for these jobs.",
  },
};

/** Shown when no job meets both checks. */
export const FINDER_NONE_MEET_BOTH = "None of the open jobs meet both the age check and the basic qualification check. Look at the list below.";

/** On every job card that is not ruled out: what the two checks did not cover. */
export const OTHER_REQUIREMENTS_CARD = "Not assessed here. Check the official notification.";

// ─── What was not checked ─────────────────────────────────

export const OVERALL_NOT_CONFIRMED = {
  title: "Overall eligibility not yet confirmed",
  ageOnly:
    "This checks your age only. It does not verify your qualification or the other conditions in the notice. "
    + "Check the official notification before applying.",
} as const;

/** Disability conditions are not assessed in full; only an explicitly recorded post restriction is flagged. */
export const PWBD_ITEM =
  "Disability (PwBD) conditions in full. Only a PwBD restriction already recorded for a post is flagged, and it is "
  + "shown separately";

export const OTHER_REQUIREMENTS = {
  title: "Other requirements not assessed",
  intro:
    "These were not checked. Not every job has them; where a notice sets any of them, the notice decides who can apply:",
  items: [
    // A PwBD restriction already recorded for a post is flagged on its own (pwbdExclusion); nothing else about
    // disability is assessed, so the line says both.
    PWBD_ITEM,
    "Specific subjects, trades, marks or certificates",
    "Experience",
    "Physical and medical standards",
    "Gender or domicile (state) conditions",
    "Other relaxations, such as for ex-servicemen",
  ],
  outro: "Check the official notification for the conditions that apply to you.",
} as const;

/** What each tool checks, in one sentence, so no result is read as more than it is. */
export const WHAT_IS_CHECKED = {
  ageChecker: "This checks your age only, using the limits shown above.",
  finder:
    "This checks two things only: your age on each notice’s cut-off date, and the lowest qualification level any post "
    + "of the job asks for.",
} as const;
