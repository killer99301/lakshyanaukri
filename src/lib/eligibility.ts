// ═══════════════════════════════════════════════════════════
// "Am I eligible?" — the age part, worked out from the notice
// ═══════════════════════════════════════════════════════════
//
// Pure functions, run in the visitor's browser. Nothing they type is stored
// or sent anywhere.
//
// The answer is only ever as good as the age limit on the record, so:
//   - no cut-off date on record → no answer, never "as of today"
//   - only relaxations printed on the record are used, and only those for the
//     category the visitor picked; nothing is assumed from general rules
//   - a visitor who has completed the upper age but not the next birthday is
//     told to check the notice, because notices word this two different ways
//   - relaxations are never added together, and ticking PwBD never takes a
//     category's own relaxation away
//   - when the answer hangs on a relaxation printed without its years, on
//     whether two relaxations may be combined, or on which of two printed upper
//     ages governs, it is "cannot be determined automatically", never a
//     definite yes or no and never an assumed number

import type { AgeLimit, AgeRelaxation, CategoryMaxAge, PostAgeRange } from "@/types";

export type CasteCategory = "GEN" | "EWS" | "OBC" | "SC" | "ST";

export const CATEGORY_LABELS: Record<CasteCategory, string> = {
  GEN: "General (UR)",
  EWS: "EWS",
  OBC: "OBC",
  SC: "SC",
  ST: "ST",
};

export interface ExactAge { years: number; months: number; days: number }

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date from "YYYY-MM-DD", or null. */
function parseIsoDate(iso: string): { y: number; m: number; d: number } | null {
  const match = ISO_DATE.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * A date of birth from separate day, month and year fields, as "YYYY-MM-DD", or "" until all three are given
 * (the year as four digits). An impossible day (31 February) is returned as typed, for the date check to name.
 */
export function isoFromParts(day: string, month: string, year: string): string {
  const d = Number(day), m = Number(month);
  if (!/^\d{4}$/.test(year.trim()) || !(d >= 1 && d <= 31) || !(m >= 1 && m <= 12)) return "";
  return `${year.trim()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Completed years, months and days between a date of birth and a cut-off date. */
export function ageOn(dobIso: string, asOfIso: string): ExactAge | null {
  const dob = parseIsoDate(dobIso);
  const on = parseIsoDate(asOfIso);
  if (!dob || !on) return null;
  // Whole months first, then the days left over from that monthly anniversary.
  let totalMonths = (on.y - dob.y) * 12 + (on.m - dob.m);
  if (on.d < dob.d) totalMonths -= 1;
  if (totalMonths < 0) return null;
  const annMonthIndex = dob.m - 1 + totalMonths;
  const annYear = dob.y + Math.floor(annMonthIndex / 12);
  const annMonth = (annMonthIndex % 12) + 1;
  // Born on the 31st: the anniversary in a shorter month is its last day.
  const annDay = Math.min(dob.d, daysInMonth(annYear, annMonth));
  const days = Math.round((Date.UTC(on.y, on.m - 1, on.d) - Date.UTC(annYear, annMonth - 1, annDay)) / 86_400_000);
  return { years: Math.floor(totalMonths / 12), months: totalMonths % 12, days };
}

// Hindi notices (BPSC) name categories in Hindi: दिव्यांग, महिला, भूतपूर्व सैनिक, अनारक्षित… (B2.6).
const DISABILITY = /pwbd|pwd|\bph\b|benchmark|disab|handicap|divyang|दिव्यांग|निःशक्त/i;
// Relaxations that depend on things the checker does not ask about.
const OTHER_GROUNDS = /ex-?\s?service|widow|divorc|women|female|department|in-?service|employee|sports|apprentice|domicile|resident|j\s?&\s?k|kashmir|riot|contract|महिला|भूतपूर्व सैनिक|विधवा|तलाकशुदा|सरकारी सेवक|कर्मी/i;
/** "(Male and Female)" opens a row to both: it does not make it a women's row. */
const BOTH = /\(?\s*(?:male\s*(?:and|&)\s*female|men\s*(?:and|&)\s*women|पुरुष\s*(?:एवं|और|व)\s*महिला)\s*\)?/gi;

const CATEGORY_PATTERNS: Record<CasteCategory, RegExp> = {
  GEN: /\bur\b|unreserved|un-reserved|general|अनारक्षित|सामान्य/i,
  EWS: /\bews\b|economically weaker|आर्थिक\s*रूप\s*से\s*कमजोर/i,
  // Karnataka names its backward classes "Category-1, 2A, 2B, 3A and 3B"; Bihar पिछड़ा वर्ग / अत्यंत पिछड़ा वर्ग.
  OBC: /\bobc\b|\bbc\b|\bmbc\b|\bebc\b|backward|\bcategory[\s-]*(?:1|i)\b|\b[23][ab]\b|पिछ(?:ड़|ड़)ा/i,
  // "अनुसूचित जनजाति" (ST) contains "जाति": SC is the whole phrase "अनुसूचित जाति".
  SC: /\bsc\b|scheduled castes?|अनुसूचित\s*जाति/i,
  ST: /\bst\b|scheduled tribes?|अनुसूचित\s*जन\s*जाति/i,
};

const namesAnyCategory = (text: string) =>
  (Object.keys(CATEGORY_PATTERNS) as CasteCategory[]).some((c) => CATEGORY_PATTERNS[c].test(text));

const hasYears = (r: AgeRelaxation) => typeof r.years === "number" && r.years > 0;

// Words that say there is no relaxation ("Nil", "Not admissible", "छूट अनुमन्य नहीं"): such a row grants nothing, so it
// is neither a relaxation nor one of unknown length.
const NO_RELAXATION =
  /\b(?:nil|none|no (?:age )?relaxation|not (?:applicable|admissible|allowed|available|permissible|permitted|granted|eligible))\b|(?:छूट|शिथिलता)\s*(?:नहीं|(?:अनुमन्य|देय|लागू|मान्य)\s*नहीं)|कोई\s*छूट\s*नहीं/i;

/** The relaxation rows that apply to one visitor, by what the record says about them. */
export interface VisitorRelaxations {
  /** Rows with a number of years. Each is a relaxation on its own: their years are never added together. */
  withYears: AgeRelaxation[];
  /** Rows printed without a number of years. Never turned into years: they only stop a definite "over the limit". */
  withoutYears: AgeRelaxation[];
  /**
   * A disability row that names no category, and the visitor's own category row (both with years). They are two
   * different grounds, and whether a notice lets a candidate combine them is not on record.
   */
  combinable?: [AgeRelaxation, AgeRelaxation];
}

/**
 * Every relaxation row that applies to this visitor.
 * - A plain category row ("SC/ST: 5 years") applies to every candidate of that category, whether or not the
 *   disability box is ticked: ticking it never takes a category's relaxation away.
 * - A disability row applies only when the box is ticked. One that names the visitor's category ("PwBD (SC/ST): 15")
 *   is that group's own figure; without one, a disability row naming no category ("PwBD: 10") applies to every category.
 * - Rows for other grounds (ex-servicemen, women, government service…), rows of 0 years and rows that say there is no
 *   relaxation are never used.
 */
export function relaxationsFor(
  relaxations: AgeRelaxation[] | undefined,
  category: CasteCategory,
  pwbd: boolean,
): VisitorRelaxations {
  const usable = (relaxations ?? []).filter(
    (r) => (hasYears(r) || typeof r.years !== "number") && !OTHER_GROUNDS.test(r.category) && !NO_RELAXATION.test(`${r.category} ${r.text ?? ""}`),
  );
  const forCategory = (r: AgeRelaxation) => CATEGORY_PATTERNS[category].test(r.category);
  const own = usable.filter((r) => !DISABILITY.test(r.category) && forCategory(r));
  let disability: AgeRelaxation[] = [];
  let generic = false;
  if (pwbd) {
    const rows = usable.filter((r) => DISABILITY.test(r.category));
    disability = rows.filter(forCategory);
    if (!disability.length) {
      disability = rows.filter((r) => !namesAnyCategory(r.category));
      generic = disability.length > 0;
    }
  }
  const all = [...disability, ...own];
  const withYears = all.filter(hasYears);
  const disabilityYears = generic ? disability.filter(hasYears).sort(byYears)[0] : undefined;
  const ownYears = own.filter(hasYears).sort(byYears)[0];
  return {
    withYears,
    withoutYears: all.filter((r) => !hasYears(r)),
    ...(disabilityYears && ownYears ? { combinable: [disabilityYears, ownYears] as [AgeRelaxation, AgeRelaxation] } : {}),
  };
}

const byYears = (a: AgeRelaxation, b: AgeRelaxation) => (b.years ?? 0) - (a.years ?? 0);

/**
 * The relaxation with years that does the most for this visitor, if any applies (see relaxationsFor). Rows are never
 * added together.
 */
export function findRelaxation(
  relaxations: AgeRelaxation[] | undefined,
  category: CasteCategory,
  pwbd: boolean,
): AgeRelaxation | undefined {
  return [...relaxationsFor(relaxations, category, pwbd).withYears].sort(byYears)[0];
}

/**
 * A relaxation printed for this visitor's category without its number of years
 * ("SC, ST and other notified categories: as set by the Government"). It is
 * matched to visitors exactly as a row with years is, but its length is
 * unknown, so it is never added to an age: it only stops a definite "over the limit".
 */
export function findUnquantifiedRelaxation(
  relaxations: AgeRelaxation[] | undefined,
  category: CasteCategory,
  pwbd: boolean,
): AgeRelaxation | undefined {
  return relaxationsFor(relaxations, category, pwbd).withoutYears[0];
}

/** Every printed upper age that could govern this visitor, lowest first, one row per figure. */
export interface CategoryMaxOptions {
  rows: CategoryMaxAge[];
  /**
   * PwBD is ticked and the only figure that applies is a disability row naming no category, with nothing printed for
   * the visitor's category itself: the category's own relaxation, if one is printed, is then the other reading.
   */
  genericDisabilityOnly: boolean;
}

/**
 * The printed upper ages that could govern this visitor. Rows for other grounds (women, ex-servicemen…) are never
 * used. Where the rows on record do not settle which figure governs, every figure that could is returned, so the
 * verdict can be definite only when it is the same under each of them (owner's category-maximum fix, 6 Dec 2026):
 *   - not ticked: the rows printed for the category;
 *   - ticked, a disability row naming the category ("PwBD (SC)"): that row, as printed;
 *   - ticked, only a disability row naming no category: that row, unless the category's own printed figure is higher.
 *     A disabled candidate's upper age printed below the same category's own is a conflict the record does not
 *     resolve (a flat cap, or the general candidates' disability figure saved without its category), so both stand.
 *     Words in a row's label are not read as an override: the record has no field that says so.
 */
export function categoryMaxOptions(
  rows: CategoryMaxAge[] | undefined,
  category: CasteCategory,
  pwbd: boolean,
): CategoryMaxOptions {
  // A row may name several groups ("अनारक्षित (महिला), पिछड़ा वर्ग … (पुरुष एवं महिला)"): each part is judged on its own,
  // a women-only or other-grounds part is left out, and "(Male and Female)" opens a part to both.
  const parts = (r: CategoryMaxAge) => r.category.split(/[,;]/).map((p) => p.replace(BOTH, " ").trim()).filter(Boolean);
  const usable = (rows ?? []).filter((r) => parts(r).some((p) => !OTHER_GROUNDS.test(p)));
  const forCategory = (r: CategoryMaxAge) => parts(r).some((p) => !OTHER_GROUNDS.test(p) && CATEGORY_PATTERNS[category].test(p));
  const categoryRows = usable.filter((r) => !DISABILITY.test(r.category) && forCategory(r));
  const distinct = (found: CategoryMaxAge[]) =>
    [...found].sort((a, b) => a.max - b.max).filter((r, i, all) => i === 0 || all[i - 1].max !== r.max);
  if (!pwbd) return { rows: distinct(categoryRows), genericDisabilityOnly: false };

  const disability = usable.filter((r) => DISABILITY.test(r.category));
  const own = disability.filter(forCategory);
  if (own.length) return { rows: distinct(own), genericDisabilityOnly: false };
  const generic = disability.filter((r) => !namesAnyCategory(r.category));
  // No upper age printed for disability: the category's own still holds. Ticking the box never takes it away.
  if (!generic.length) return { rows: distinct(categoryRows), genericDisabilityOnly: false };
  if (!categoryRows.length) return { rows: distinct(generic), genericDisabilityOnly: true };
  const lowestDisability = Math.min(...generic.map((r) => r.max));
  const highestOwn = Math.max(...categoryRows.map((r) => r.max));
  return { rows: distinct(lowestDisability >= highestOwn ? generic : [...generic, ...categoryRows]), genericDisabilityOnly: false };
}

/**
 * The upper age printed for this visitor's category, if exactly one printed figure could govern. Rows for other
 * grounds are not used, and rows that disagree are no single answer: nothing is chosen.
 */
export function findCategoryMax(
  rows: CategoryMaxAge[] | undefined,
  category: CasteCategory,
  pwbd: boolean,
): CategoryMaxAge | undefined {
  const { rows: found } = categoryMaxOptions(rows, category, pwbd);
  return found.length === 1 ? found[0] : undefined;
}

// Words that say a group may not apply at all ("not eligible for this post"), as against "no relaxation" or "not
// applicable", which only take a relaxation away.
const NOT_OPEN =
  /\b(?:not\s+(?:eligible|open)|ineligible|can\s*not\s+apply|not\s+(?:allowed|permitted)\s+to\s+apply)\b|अपात्र|पात्र\s*नहीं|आवेदन\s*नहीं\s*कर\s*सकते/i;
// A row that names a benefit ("not eligible for additional age relaxation", "not eligible for fee concession") denies
// that benefit, not the right to apply: it is never read as a restriction (owner's final guard, 7 Dec 2026).
const BENEFIT = /relax|concession|exempt|reservation|\bfees?\b|benefit|छूट|शिथिलता|शुल्क|आरक्षण/i;

/**
 * A row recording that persons with benchmark disabilities may not apply ("Persons with benchmark disability: not
 * eligible for this post"), for a visitor who ticked the disability box (owner's F1 fix, 7 Dec 2026).
 * - It is read only from the record's own rows for what the visitor chose: the chosen post's own rows where ages are set
 *   post by post (never the recruitment's rows, which may name only some posts), or the recruitment's rows where they
 *   are not. Posts and recruitments whose own rows say nothing get no restriction: none is assumed for any organisation.
 * - A row naming a caste category applies only to that category; rows of years, rows for other grounds, and rows that
 *   deny a benefit (an age relaxation, a fee concession…) rather than the right to apply are not restrictions.
 * It is not an age rule, so checkAge never reads it: the age result stays the age result, and is shown beside it.
 */
export function pwbdExclusion(
  limit: AgeLimit | undefined,
  post: PostAgeRange | undefined,
  category: CasteCategory,
  pwbd: boolean,
): AgeRelaxation | undefined {
  if (!pwbd || !limit) return undefined;
  const rows = post ? post.relaxations : limit.postWise?.length ? undefined : limit.relaxation;
  return (rows ?? []).find(
    (r) => !hasYears(r) && DISABILITY.test(r.category) && !OTHER_GROUNDS.test(r.category)
      && NOT_OPEN.test(`${r.category} ${r.text ?? ""}`) && !BENEFIT.test(`${r.category} ${r.text ?? ""}`)
      && (!namesAnyCategory(r.category) || CATEGORY_PATTERNS[category].test(r.category)),
  );
}

const sameCategory = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The age limit for one post of a recruitment that sets ages post by post:
 * the post's own range or date-of-birth window, its own cut-off date if it
 * has one, and the recruitment's relaxations with the post's own added (a
 * post row replaces the recruitment's row for the same category). Category
 * maximums are the post's own only: one printed for the recruitment as a
 * whole is not assumed to hold for every post.
 */
export function limitForPost(limit: AgeLimit, post: PostAgeRange): AgeLimit {
  const own = post.relaxations ?? [];
  const relaxation = [...(limit.relaxation ?? []).filter((r) => !own.some((o) => sameCategory(o.category, r.category))), ...own];
  return {
    min: post.min, max: post.max, bornFrom: post.bornFrom, bornTo: post.bornTo,
    asOf: post.asOf ?? limit.asOf,
    ...(relaxation.length ? { relaxation } : {}),
    ...(post.categoryMax?.length ? { categoryMax: post.categoryMax } : {}),
  };
}

export type AgeVerdict =
  | "WITHIN"            // inside the printed limits
  | "WITHIN_RELAXED"    // inside only because of a printed relaxation
  | "CHECK_NOTICE"      // has already turned the upper age: over the limit under most notices
  | "TOO_YOUNG"
  | "TOO_OLD"
  | "RELAXATION_UNKNOWN" // a relaxation that applies has no years on record, two may combine, or printed upper ages conflict
  | "UNKNOWN";          // the record cannot answer

export interface AgeCheck {
  verdict: AgeVerdict;
  age?: ExactAge;
  /** Upper limit after the relaxation, or as printed for the category, when one was used. */
  effectiveMax?: number;
  relaxation?: AgeRelaxation;
  /** For RELAXATION_UNKNOWN: the relaxation row printed for the category without its number of years. */
  unquantified?: AgeRelaxation;
  /**
   * For RELAXATION_UNKNOWN: a disability row and a category row that both apply. Neither is enough on its own, both
   * together would be, and whether they may be combined is not on record.
   */
  combinable?: [AgeRelaxation, AgeRelaxation];
  /** The upper age printed for the visitor's category, when that was used. */
  categoryMax?: CategoryMaxAge;
  /**
   * Every upper age that could govern this visitor, lowest first, when the record does not settle which one does
   * (or, for RELAXATION_UNKNOWN from a printed figure, the figures past which a relaxation without years may apply).
   * A row may be the category's own relaxation over the standard limit rather than a printed figure: its label says so.
   */
  maxOptions?: CategoryMaxAge[];
  /** Why there is no answer, for UNKNOWN. */
  reason?: string;
}

/** "2005-11-01" moved N years earlier, keeping the day (29 Feb falls back to 28 Feb). */
function yearsEarlier(iso: string, years: number): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  const y = d.y - years;
  const day = Math.min(d.d, daysInMonth(y, d.m));
  return `${String(y).padStart(4, "0")}-${String(d.m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * For notices that print a date-of-birth window ("born between 1 Nov 2005 and
 * 1 May 2009, both dates inclusive"). The date of birth is compared with the
 * window directly, so there is no rounding of ages and no borderline case.
 * A relaxation moves only the earliest date back.
 */
function checkBornWindow(limit: AgeLimit, dobIso: string, category: CasteCategory, pwbd: boolean): AgeCheck {
  if (!parseIsoDate(dobIso)) return { verdict: "UNKNOWN", reason: "Enter your date of birth." };
  const age = limit.asOf ? ageOn(dobIso, limit.asOf) ?? undefined : undefined;
  const withAge = age ? { age } : {};

  if (limit.bornTo && dobIso > limit.bornTo) return { verdict: "TOO_YOUNG", ...withAge };
  // Half a window (one date of birth on record): the printed age on the other side still applies (B2.6).
  if (!limit.bornTo && limit.min != null) {
    if (!age) return { verdict: "UNKNOWN", reason: "The latest date of birth allowed is not on record, and neither is the date age is counted on." };
    if (age.years < limit.min) return { verdict: "TOO_YOUNG", age };
  }
  if (!limit.bornFrom && limit.max != null) return checkAge({ ...limit, bornFrom: undefined, bornTo: undefined }, dobIso, category, pwbd);
  if (!limit.bornFrom || dobIso >= limit.bornFrom) return { verdict: "WITHIN", ...withAge };

  const rows = relaxationsFor(limit.relaxation, category, pwbd);
  const relaxation = [...rows.withYears].sort(byYears)[0];
  if (relaxation?.years && dobIso >= yearsEarlier(limit.bornFrom, relaxation.years)) {
    return { verdict: "WITHIN_RELAXED", relaxation, ...withAge };
  }
  // A relaxation that applies with no years on record could still bring the date inside.
  if (rows.withoutYears.length) return { verdict: "RELAXATION_UNKNOWN", unquantified: rows.withoutYears[0], ...withAge };
  // Two grounds that would bring the date inside only if they may be combined.
  const [a, b] = rows.combinable ?? [];
  if (a?.years && b?.years && dobIso >= yearsEarlier(limit.bornFrom, a.years + b.years)) {
    return { verdict: "RELAXATION_UNKNOWN", combinable: [a, b], ...withAge };
  }
  return { verdict: "TOO_OLD", ...(relaxation ? { relaxation } : {}), ...withAge };
}

/**
 * The verdict against printed upper ages. With one figure it is used as printed. With several that could govern, the
 * answer is definite only when it is the same under every one of them; otherwise it is "cannot be determined
 * automatically", never the lower or the higher figure chosen silently. Figures are never added together.
 * A relaxation that applies to the visitor and is recorded without its years keeps a visitor past every figure from a
 * definite "over the limit": the record does not establish that the printed figure already includes it (owner's RU06
 * correction, 6 Dec 2026). Denials and rows for other grounds are not relaxations, and no years are assumed.
 */
function checkPrintedMax(limit: AgeLimit, printed: CategoryMaxOptions, age: ExactAge, category: CasteCategory, pwbd: boolean): AgeCheck {
  const options = [...printed.rows];
  const unquantified = relaxationsFor(limit.relaxation, category, pwbd).withoutYears[0];
  // Only a generic disability figure is printed and nothing for the category itself: the category's own relaxation over
  // the standard limit is the other reading. A number of years gives one more figure, if it is higher.
  if (printed.genericDisabilityOnly && limit.max != null) {
    const best = [...relaxationsFor(limit.relaxation, category, false).withYears].sort(byYears)[0];
    if (best?.years && limit.max + best.years > options[0].max) {
      options.push({ category: `${best.category} relaxation (${limit.max} + ${best.years} years)`, max: limit.max + best.years });
    }
  }
  options.sort((a, b) => a.max - b.max);
  const outcome = (max: number) => (age.years < max ? "IN" : age.years === max ? "EDGE" : "OUT");
  const outcomes = new Set(options.map((r) => outcome(r.max)));
  const several = options.length > 1 ? { maxOptions: options } : {};
  const lowest = options[0];
  if (outcomes.size === 1 && outcomes.has("IN")) {
    const over = limit.max != null && lowest.max > limit.max;
    return { verdict: over ? "WITHIN_RELAXED" : "WITHIN", age, categoryMax: lowest, effectiveMax: lowest.max, ...several };
  }
  if (unquantified) return { verdict: "RELAXATION_UNKNOWN", age, unquantified, maxOptions: options };
  if (outcomes.size > 1) return { verdict: "RELAXATION_UNKNOWN", age, maxOptions: options };
  // The same outcome under every figure. Only a single figure can put the age exactly on it.
  if (outcomes.has("EDGE")) return { verdict: "CHECK_NOTICE", age, categoryMax: lowest, effectiveMax: lowest.max };
  const highest = options[options.length - 1];
  const highestPrinted = [...printed.rows].sort((a, b) => b.max - a.max)[0];
  return { verdict: "TOO_OLD", age, categoryMax: highestPrinted, effectiveMax: highest.max, ...several };
}

export function checkAge(limit: AgeLimit | undefined, dobIso: string, category: CasteCategory, pwbd: boolean): AgeCheck {
  if (limit && (limit.bornFrom || limit.bornTo)) return checkBornWindow(limit, dobIso, category, pwbd);
  if (!limit || (limit.min == null && limit.max == null && !limit.categoryMax?.length)) {
    return { verdict: "UNKNOWN", reason: "The age limit for this recruitment is not on record yet." };
  }
  if (!limit.asOf) {
    return { verdict: "UNKNOWN", reason: "The notice’s cut-off date for age is not on record yet, so the age cannot be worked out." };
  }
  const age = ageOn(dobIso, limit.asOf);
  if (!age) {
    return { verdict: "UNKNOWN", reason: "Enter a date of birth that is before the cut-off date." };
  }

  if (limit.min != null && age.years < limit.min) return { verdict: "TOO_YOUNG", age };

  // An upper age printed for the visitor's own category is used as printed:
  // nothing is added to it and nothing is worked out from it.
  const printed = categoryMaxOptions(limit.categoryMax, category, pwbd);
  if (printed.rows.length) return checkPrintedMax(limit, printed, age, category, pwbd);
  if (limit.max == null) {
    return limit.categoryMax?.length
      ? { verdict: "UNKNOWN", age, reason: "The notice prints upper ages by category, and none on record clearly matches yours. Check the notification." }
      : { verdict: "WITHIN", age };
  }

  // "18 to 27 as on 1 June" is printed by SSC, RRB, UPSC, IBPS and most others
  // as a date-of-birth range that stops one day short of the 27th birthday: the
  // candidate must not have turned 27 by that date. So only someone who has not
  // yet completed the upper age is clearly inside; someone who turns it on the
  // cut-off date itself is not.
  const under = (max: number) => age.years < max;

  if (under(limit.max)) return { verdict: "WITHIN", age };

  // Each relaxation is tried on its own, the one with the most years first; their years are never added together.
  const rows = relaxationsFor(limit.relaxation, category, pwbd);
  const relaxation = [...rows.withYears].sort(byYears)[0];
  const effectiveMax = relaxation?.years ? limit.max + relaxation.years : limit.max;
  if (relaxation && under(effectiveMax)) return { verdict: "WITHIN_RELAXED", age, relaxation, effectiveMax };

  // None with years is enough, but one that applies is printed without its years: it could bring the visitor inside,
  // by an amount not on record. Never a definite "over the limit", and never an assumed number.
  if (rows.withoutYears.length) return { verdict: "RELAXATION_UNKNOWN", age, unquantified: rows.withoutYears[0] };

  // A disability row naming no category and the visitor's category row: neither is enough on its own, and together
  // they would be. Whether they may be combined is not on record, so the answer is left open, not "eligible".
  const [a, b] = rows.combinable ?? [];
  if (a?.years && b?.years && age.years <= limit.max + a.years + b.years) {
    return { verdict: "RELAXATION_UNKNOWN", age, combinable: [a, b] };
  }

  // Completed the upper age, not yet the next birthday: "up to 27" and
  // "must not have attained 27" give different answers here.
  if (age.years === effectiveMax) {
    return { verdict: "CHECK_NOTICE", age, ...(relaxation ? { relaxation, effectiveMax } : {}) };
  }
  return { verdict: "TOO_OLD", age, ...(relaxation ? { relaxation, effectiveMax } : {}) };
}

export function describeAge(age: ExactAge): string {
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return [part(age.years, "year"), part(age.months, "month"), part(age.days, "day")].join(", ");
}
