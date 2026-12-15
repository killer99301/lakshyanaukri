// ═══════════════════════════════════════════════════════════
// Places: the states and union territories, and what a search or a job says about them
// ═══════════════════════════════════════════════════════════
//
// A job's place is where the recruitment belongs (the body's state, or All India), never who may apply: a Bihar
// body open to all Indians is a Bihar job, and a nationwide notice is not a Bihar job because Biharis can apply.
// Domicile and age rules stay in the job's eligibility.
//
// Pure: no database, no React.

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

/** Union territories and special regions (Delhi NCR treated as a region). */
export const REGIONS_AND_UTS = [
  "Delhi NCR", "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu", "Jammu & Kashmir",
  "Ladakh", "Lakshadweep", "Puducherry",
];

export const ALL_PLACES = [...INDIAN_STATES, ...REGIONS_AND_UTS];

/** The place choice that leaves nothing out: every recruitment. The default. */
export const ALL_STATES = "All States";
/** The place choice for nationwide recruitments only. */
export const ALL_INDIA_JOBS = "All India jobs";

/** Lower case, "&" as "and", other punctuation as spaces, one space at each end, so whole words can be matched. */
export function placeText(text: string): string {
  return ` ${text.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
}

/**
 * One spelling for a state or UT, so "Jammu and Kashmir" on a job matches
 * "Jammu & Kashmir" in the picker, and "Delhi" matches "Delhi NCR".
 */
export function stateKey(name: string): string {
  return placeText(name).replace(/ ncr | nct of | national capital territory of /g, " ").trim();
}

// Other names and common spellings. Any of them, anywhere in a search, means the place.
const OTHER_NAMES: Record<string, string[]> = {
  "Andhra Pradesh": ["andhra", "ap"],
  "Arunachal Pradesh": ["arunachal"],
  Chhattisgarh: ["chattisgarh", "chhatisgarh", "chatisgarh", "cg"],
  "Himachal Pradesh": ["himachal", "hp"],
  "Madhya Pradesh": ["madhyapradesh", "mp"],
  Odisha: ["orissa"],
  Rajasthan: ["rajsthan"],
  "Tamil Nadu": ["tamilnadu", "tn"],
  Telangana: ["telengana"],
  "Uttar Pradesh": ["uttarpradesh", "utter pradesh", "up"],
  Uttarakhand: ["uttrakhand", "uttaranchal", "uk"],
  "West Bengal": ["westbengal", "bengal", "wb"],
  "Delhi NCR": ["new delhi", "delhi", "ncr"],
  "Andaman & Nicobar Islands": ["andaman and nicobar", "andaman"],
  "Dadra & Nagar Haveli and Daman & Diu": ["dadra and nagar haveli", "daman and diu"],
  "Jammu & Kashmir": ["jammu kashmir", "jammu", "kashmir", "j and k", "jk"],
  Puducherry: ["pondicherry"],
};

// Vehicle-style codes that also mean other things ("TR", "CH", "SK"). They mean the place only when the search
// has nothing else in it but general words and a qualification: "RJ jobs", never "AR VR engineer".
// AS, HR, ML, AN, OR, LA, LD and DN are left out: they are ordinary words or other job terms ("HR jobs").
const SHORT_CODES: Record<string, string[]> = {
  "Arunachal Pradesh": ["ar"], Bihar: ["br"], Goa: ["ga"], Gujarat: ["gj"], Jharkhand: ["jh"], Karnataka: ["ka"],
  Kerala: ["kl"], Maharashtra: ["mh"], Manipur: ["mn"], Mizoram: ["mz"], Nagaland: ["nl"], Odisha: ["od"],
  Punjab: ["pb"], Rajasthan: ["rj"], Sikkim: ["sk"], Telangana: ["ts", "tg"], Tripura: ["tr"],
  Chandigarh: ["ch"], "Delhi NCR": ["dl"], Puducherry: ["py"],
};

type Alias = { place: string; words: string };
const longestFirst = (a: Alias, b: Alias) => b.words.length - a.words.length;
const NAMES: Alias[] = ALL_PLACES
  .flatMap((place) => [placeText(place).trim(), ...(OTHER_NAMES[place] ?? [])].map((words) => ({ place, words })))
  .sort(longestFirst);
const CODES: Alias[] = Object.entries(SHORT_CODES).flatMap(([place, codes]) => codes.map((words) => ({ place, words })));
// Names a job's saved place is read by: never the two- and three-letter short forms ("goa" is a full name).
const FULL_NAMES: Alias[] = NAMES.filter((a) => a.words.length > 3 || placeText(a.place).trim() === a.words);

// "age up to 45" is not Uttar Pradesh, and the All India Institute of Medical Sciences is not a nationwide search.
const NOT_A_PLACE = / up (to|till|gradation) | all india (institute|radio|council|bar|management) /g;
const ALL_INDIA = / (all india|pan india|all over india|across india|nationwide) /;
const EVERY_STATE = / (all states|all state|every state) /;

export interface PlaceInText {
  /** A state or UT as the picker spells it, ALL_INDIA_JOBS or ALL_STATES. */
  place: string;
  /** The text without the words that named the place. */
  rest: string;
  /** True for a short code, which counts only when the rest of the search is general words. */
  code: boolean;
}

/** The place a search names, or null. One place: the longest name wins, so "Uttar Pradesh" is never "Pradesh". */
export function placeInSearch(query: string): PlaceInText | null {
  // "U.P." and "M. P." are written as often as UP and MP.
  const text = placeText(query.replace(/\b([umah])\.\s?(p)\b\.?/gi, "$1$2"));
  // Words that look like a place but are not are hidden while looking, and kept in what is left.
  const visible = text.replace(NOT_A_PLACE, (m) => ` ${"#".repeat(m.length - 2)} `);
  const cut = (at: number, words: string) => `${text.slice(0, at)} ${text.slice(at + words.length + 2)}`.replace(/\s+/g, " ").trim();
  const everywhere = EVERY_STATE.exec(visible);
  if (everywhere) return { place: ALL_STATES, rest: cut(everywhere.index, everywhere[1]), code: false };
  const nationwide = ALL_INDIA.exec(visible);
  if (nationwide) return { place: ALL_INDIA_JOBS, rest: cut(nationwide.index, nationwide[1]), code: false };
  // "J&K", "J & K" and "J K" are the same.
  for (const { place, words } of NAMES) {
    const at = visible.indexOf(` ${words} `);
    if (at >= 0) return { place, rest: cut(at, words), code: false };
  }
  const jk = visible.indexOf(" j k ");
  if (jk >= 0) return { place: "Jammu & Kashmir", rest: cut(jk, "j k"), code: false };
  for (const { place, words } of CODES) {
    const at = visible.indexOf(` ${words} `);
    if (at >= 0) return { place, rest: cut(at, words), code: true };
  }
  return null;
}

/**
 * A place choice (a link's ?location= or the picker's value) as the picker spells it. "All India" has always meant
 * "show everything" in this site's links, so it still does: nationwide-only is ALL_INDIA_JOBS.
 */
export function placeChoice(value: string | null | undefined): string {
  const key = placeText(value ?? "").trim();
  if (key === "" || key === "all states" || key === "all india" || key === "pan india") return ALL_STATES;
  if (key === placeText(ALL_INDIA_JOBS).trim()) return ALL_INDIA_JOBS;
  return NAMES.find((a) => a.words === key)?.place ?? value!.trim();
}

export function isAllStates(choice: string): boolean {
  return placeChoice(choice) === ALL_STATES;
}

/** Where a job belongs: the whole country, one or more states, or not known. */
export type JobPlace = { kind: "nationwide" } | { kind: "states"; keys: string[] } | { kind: "unknown" };

/**
 * Reads a job's saved place. Only what is written counts: text that says "All India" is nationwide, text that names
 * states or UTs in full belongs to them, and anything else, above all a blank, is unknown. Unknown is never
 * nationwide: the job stays under All States until its place is filled in.
 */
export function jobPlace(state: string | null | undefined): JobPlace {
  let text = placeText(state ?? "");
  if (/ (all|pan) india /.test(text)) return { kind: "nationwide" };
  const keys: string[] = [];
  for (const { place, words } of FULL_NAMES) {
    if (!text.includes(` ${words} `)) continue;
    text = text.replace(` ${words} `, " | ");
    if (!keys.includes(stateKey(place))) keys.push(stateKey(place));
  }
  return keys.length > 0 ? { kind: "states", keys } : { kind: "unknown" };
}
