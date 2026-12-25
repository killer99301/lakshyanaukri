// ═══════════════════════════════════════════════════════════
// Which of a job's links belongs to which update (owner, 25 Dec 2026)
// ═══════════════════════════════════════════════════════════
//
// Pure. A recruitment can have a result for each stage, two admit cards, three corrigenda. An update's button must
// open ITS link, never just the first one saved of that kind. This is worked out once, when the page data is built
// (the adapter), because only there are all the stored links known; the pages receive the outcome (updateLinks).
//
// The evidence, in order:
//   1. the update's own address (sourceUrl), when it is stored as a link of the right kind;
//   2. the one link whose label names the same stage, number or post as the update;
//   3. the only link of that kind, unless it names something else, or another update could equally claim it;
//   4. the update's own address, when it is on an official site and the update says it is the thing itself.
// When these leave a doubt there is no button: the update's own notice stays linked beside it. No address is ever
// made up, a job-news site is never used, and our saved copies are never presented as the official link.

import type { ExamStage, LinkPurpose, UpdateLink, UpdateRecord } from "@/types";
import { currentUpdates } from "@/lib/cms/announcements";
import { hostOf } from "@/lib/cms/importer/trusted-domains";
import { kindOf } from "@/lib/important-update";
import { announcementLink, knownLinks, namesExamCity, newsPurpose, purposeOfLink } from "@/lib/link-purpose";
import { isAggregatorHost } from "@/lib/public-link-labels";

export interface StoredLink { type: string; label: string; url: string; official: boolean; savedFrom?: string; appliesTo?: string }

// ─── What an update's button is for ───────────────────────

const BY_ACTION: Partial<Record<string, LinkPurpose>> = {
  ADMIT_CARD: "ADMIT_CARD", RESULT: "RESULT", CUT_OFF: "CUT_OFF", ANSWER_KEY: "ANSWER_KEY", CORRIGENDUM: "CORRIGENDUM",
  APPLY_ONLINE: "APPLY", EXTENSION: "APPLY", OFFICIAL_NOTIFICATION: "NOTIFICATION", OFFICIAL_WEBSITE: "WEBSITE",
};

/** The sort of link an update's button opens, or null when it has none (a postponement, routine news). */
function wantedBy(u: UpdateRecord): LinkPurpose | null {
  const as = BY_ACTION[u.action ?? kindOf(u).kind] ?? null;
  // An exam city slip is not an admit card, whatever it was saved as.
  return (as === "ADMIT_CARD" || (as === null && !u.action)) && newsPurpose(u) === "EXAM_CITY" ? "EXAM_CITY" : as;
}

/** Cut-offs come out with results, so the two are told apart only when the links do so. */
const family = (p: LinkPurpose): LinkPurpose => (p === "CUT_OFF" || p === "MERIT_LIST" ? "RESULT" : p);

/** Whether a stored link is of the sort wanted. Only links marked official count where the page shows only those. */
function serves(l: StoredLink, as: LinkPurpose): boolean {
  const purpose = purposeOfLink(l);
  switch (as) {
    case "EXAM_CITY": return l.official && (purpose === "EXAM_CITY" || (l.type === "ADMIT_CARD" && namesExamCity(l.label)));
    // UNCLEAR: its label says admit card and its address says exam city.
    case "ADMIT_CARD": return l.type === "ADMIT_CARD" && purpose !== "EXAM_CITY" && purpose !== "UNCLEAR";
    case "RESULT": return l.type === "RESULT";
    case "CUT_OFF": return l.type === "RESULT" || (l.type === "CUT_OFF" && l.official);
    case "ANSWER_KEY": return l.type === "ANSWER_KEY" && l.official;
    case "CORRIGENDUM": return l.type === "CORRIGENDUM";
    case "APPLY": return l.type === "APPLY_ONLINE";
    case "NOTIFICATION": return l.type === "OFFICIAL_NOTIFICATION";
    case "WEBSITE": return l.type === "OFFICIAL_WEBSITE";
    default: return false;
  }
}

// ─── What words tell one stage, number or post from another ───────────────────────

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const ORDINAL: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4", "1st": "1", "2nd": "2", "3rd": "3", "4th": "4" };
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** Lower case, single spaces, one way of writing each number: "Tier-II (CBT)" → "tier 2 cbt". */
function plain(raw: string): string {
  return raw.toLowerCase()
    .replace(/computer[\s-]*based[\s-]*(?:test|exam(?:ination)?)s?|\bcbe\b/g, "cbt")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(new RegExp(`\\b\\d{1,2}(?: ?(?:st|nd|rd|th))? ${MONTH}\\b`, "g"), " ")   // "CBT 2 March" is not CBT 2
    .replace(/\b(tier|phase|stage|paper|cbt|round|part|corrigendum|addendum) ?(?:no )?(vi|iv|v|i{1,3}|\d{1,2})\b(?: (?:and|to|or) (vi|iv|v|i{1,3}|\d{1,2})\b)?/g,
      (_m, w: string, a: string, b?: string) => ` ${w} ${ROMAN[a] ?? a}${b ? ` ${w} ${ROMAN[b] ?? b}` : ""} `)
    .replace(/\b(first|second|third|fourth|1st|2nd|3rd|4th) (tier|phase|stage|paper|round|corrigendum|addendum|list|merit list)\b/g,
      (_m, o: string, w: string) => `${w} ${ORDINAL[o]}`)
    .replace(/\s+/g, " ").trim();
}

type Marks = Map<string, Set<string>>;
const add = (m: Marks, dim: string, value: string) => { const s = m.get(dim); if (s) s.add(value); else m.set(dim, new Set([value])); };

/** Parts of a recruitment that are held one after another. */
const STEPS: Array<[string, RegExp]> = [
  ["prelims", /\bprelim(?:s|inary)?\b/], ["mains", /\bmains?\b/], ["interview", /\binterviews?\b|\bviva\b|\bpersonality test\b/],
  ["skill", /\b(?:skill|typing|trade|stenography) tests?\b/], ["physical", /\bp[es]t\b|\bpmt\b|\bphysical\b/],
  ["medical", /\bmedical\b/], ["documents", /\bdocuments? verification\b|\bdv\b/],
];

/** What the words say about stage, number and version, each sort on its own. */
function marksOf(raw: string, stages: readonly string[]): { stage: Marks; other: Marks } {
  const t = plain(raw);
  const stage: Marks = new Map(), other: Marks = new Map();
  for (const m of t.matchAll(/\b(tier|phase|stage|paper|cbt|round|part) (\d{1,2})\b/g)) add(stage, m[1], m[2]);
  for (const m of t.matchAll(/\b(corrigendum|addendum|merit list|list) (\d{1,2})\b/g)) add(other, m[1].replace("merit ", ""), m[2]);
  for (const [step, re] of STEPS) if (re.test(t)) add(stage, "step", step);
  if (/\bfinal\b/.test(t)) add(other, "version", "final");
  if (/\b(?:provisional|tentative)\b/.test(t)) add(other, "version", "provisional");
  if (/\bcbt\b|\bwritten\b/.test(t)) add(stage, "mode", "written");
  // The job's own names for its stages; the longer name wins ("Trade Skill Test", not "Skill Test").
  const named = stages.filter((s) => ` ${t} `.includes(` ${s} `));
  for (const s of named) if (!named.some((o) => o !== s && ` ${o} `.includes(` ${s} `))) add(stage, "name", s);
  return { stage, other };
}

const equal = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x));
const within = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].every((x) => b.has(x));
const shares = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].some((x) => b.has(x));

// Words that say nothing about WHICH result, admit card or notice it is.
const COMMON = new Set(("a an the of for and or to on in is are has have been be by at from with this that not its it all your you as " +
  "exam examination test recruitment notice notification update released release declared out now available published issued check download view see open here " +
  "link login log official website portal page site pdf file date dated dates admit card cards call letter letters hall ticket tickets e " +
  "result results merit list lists cut off offs answer key keys response sheet sheets objection objections corrigendum addendum city intimation slip details detail " +
  "apply online application candidates candidate selected qualified shortlisted roll number numbers no wise marks score scores posts post new latest important information").split(" "));

/** The words left when everything common, every stage word and every number is taken away: often the post. */
function ownWords(raw: string, stages: readonly string[]): Set<string> {
  let t = ` ${plain(raw)} `;
  for (const s of [...stages].sort((a, b) => b.length - a.length)) t = t.replaceAll(` ${s} `, " ");
  t = t.replace(/\b(?:tier|phase|stage|paper|cbt|round|part|written|final|provisional|tentative)\b/g, " ");
  for (const [, re] of STEPS) t = t.replace(new RegExp(re, "g"), " ");
  return new Set(t.split(/\s+/).filter((w) => w.length > 1 && !/^\d+$/.test(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)).filter((w) => !COMMON.has(w) && !COMMON.has(`${w}s`)));
}

// ─── Settling it ──────────────────────────────────────────

interface Context { stages: readonly ExamStage[]; names: string[]; posts: Set<string> }
interface Described { stage: Marks; other: Marks; words: Set<string>; post: Set<string> }
interface News extends Described { u: UpdateRecord; as: LinkPurpose; purpose: LinkPurpose; recorded: boolean; url?: string }
interface Candidate { url: string; links: Array<Described & { purpose: LinkPurpose }> }

function describe(raw: string, ctx: Context): Described {
  const words = ownWords(raw, ctx.names);
  return { ...marksOf(raw, ctx.names), words, post: new Set([...words].filter((w) => ctx.posts.has(w))) };
}

function describeNews(u: UpdateRecord, as: LinkPurpose, ctx: Context): News {
  const title = describe(u.title ?? "", ctx);
  const isStage = !!u.field && ctx.names.includes(plain(u.field));
  const stageName = u.event?.stage ?? (isStage ? u.field : undefined);
  const fromStage = stageName ? marksOf(stageName, ctx.names).stage : undefined;
  // The stage recorded with the update says which one it is about; its title may also name the next one.
  const recorded = !!fromStage && fromStage.size > 0;
  return { ...title, ...(recorded ? { stage: fromStage } : {}), u, as, purpose: newsPurpose(u), recorded, ...(u.sourceUrl?.trim() ? { url: u.sourceUrl.trim() } : {}) };
}

/** The two name different things: another tier, another post, a final key and a provisional one. */
function conflict(a: Described, b: Described): boolean {
  for (const part of ["stage", "other"] as const) {
    for (const [dim, values] of a[part]) { const theirs = b[part].get(dim); if (theirs && !shares(values, theirs)) return true; }
  }
  return a.post.size > 0 && b.post.size > 0 && !within(a.post, b.post) && !within(b.post, a.post);
}

/** The label names what the update is about: the same stage, or, when the update names no stage, the same number or post. */
function names(news: News, link: Described): boolean {
  if (conflict(news, link)) return false;
  const same = (part: "stage" | "other", dim: string) => { const a = news[part].get(dim), b = link[part].get(dim); return !!a && !!b && equal(a, b); };
  const dims = [...news.stage.keys()];
  const exact = dims.filter((d) => d !== "mode");
  if (exact.length > 0) {
    // From a title alone, every stage it names must be on the label ("Tier-I result; interview from 5 March").
    const missing = exact.filter((d) => d !== "name" && !same("stage", d));
    return exact.some((d) => same("stage", d)) && (news.recorded || missing.length === 0);
  }
  if (dims.length > 0) return same("stage", "mode");
  return [...news.other.keys()].some((d) => same("other", d)) || (news.post.size > 0 && link.post.size > 0);
}

/** Two updates telling of the same event ("Tier-I: result declared", written by the stage change, and one by hand). */
function sameNews(a: News, b: News): boolean {
  if (conflict(a, b)) return false;
  const da = [...a.stage].filter(([d]) => d !== "mode"), named = da.some(([d, v]) => { const o = b.stage.get(d); return !!o && equal(v, o); });
  if (named) return true;
  return a.stage.size === 0 && b.stage.size === 0 && equal(a.words, b.words);
}

function belongs(news: News, candidates: Candidate[], all: News[]): Candidate | null {
  // 1. The update's own address is one of these links.
  const own = candidates.find((c) => c.url === news.url);
  if (own) return own;
  // The body's website and the notification are the whole recruitment's, not one update's: the page's own one.
  if (news.as === "NOTIFICATION" || news.as === "WEBSITE") return candidates[0] ?? null;

  const possible = candidates.filter((c) => c.links.some((l) => !conflict(news, l)));
  const rivals = all.filter((o) => o !== news && family(o.as) === family(news.as) && !sameNews(o, news));
  // 2. The label names it.
  const named = possible.filter((c) => c.links.some((l) => names(news, l)));
  if (named.length === 1) return named[0];
  // 3. The only link of its kind. An application page serves the whole recruitment.
  if (candidates.length === 1 && possible.length === 1) {
    const [only] = possible;
    if (news.as === "APPLY") return only;
    const elsewhere = news.stage.size > 0 && only.links.every((l) => l.stage.size > 0 && ![...news.stage.keys()].some((d) => l.stage.has(d)));
    if (elsewhere || rivals.some((o) => o.url === only.url)) return null;
    // Several updates and one link that does not say whose it is: only for an update recorded as using the job's link.
    return rivals.length === 0 || news.u.action !== undefined ? only : null;
  }
  // Several could be it: told apart by the sort of list ("merit list", "cut-off"), then by the post.
  const pool = named.length > 0 ? named : possible;
  const alike = pool.filter((c) => c.links.some((l) => l.purpose === news.purpose));
  const close = alike.length > 0 ? alike : pool;
  if (named.length > 0 && close.length === 1) return close[0];
  if (named.length > 0 || news.stage.size === 0 || rivals.length === 0) {
    const score = (c: Candidate) => Math.max(...c.links.map((l) => (within(l.words, news.words) ? l.words.size : -1)));
    const best = Math.max(...close.map(score));
    const top = close.filter((c) => score(c) === best);
    if (top.length === 1 && (best > 0 || (best === 0 && named.length > 0))) return top[0];
  }
  const bare = close.length === 1 && close[0].links.every((l) => l.stage.size === 0 && l.words.size === 0 && l.purpose === news.purpose);
  return bare && news.stage.size === 0 && !rivals.some((o) => o.purpose === news.purpose) ? close[0] : null;
}

/** A stage's last day; unknown when it is written as a period ("30 Sep – 30 Oct") and only its first day is stored. */
const lastDay = (s: ExamStage) => (s.dateIso && s.dateEndIso && s.dateEndIso > s.dateIso ? s.dateEndIso
  : /\d.*(?:[–—-]|\bto\b|,|&|\band\b).*\d/.test(s.dateDisplay ?? "") ? undefined : s.dateIso);

/** The last day of the stage an admit card or exam city link is for, when its label names one with a known date. */
function usableUntil(c: Candidate, ctx: Context): string | undefined {
  const days = c.links.map((l) => {
    const hits = ctx.stages.filter((s) => { const m = marksOf(s.name, ctx.names).stage; return [...m].some(([d, v]) => { const o = l.stage.get(d); return d !== "mode" && !!o && equal(v, o); }); });
    return hits.length === 1 ? lastDay(hits[0]) : undefined;
  });
  return days.length > 0 && days.every((d): d is string => !!d) ? [...days].sort().at(-1) : undefined;
}

export interface UpdateLinkInput {
  organizationId: string;
  links: readonly StoredLink[];
  updates: readonly UpdateRecord[] | undefined;
  stages: readonly ExamStage[];
  /** The posts, as the job names them, so "Driver result" is not opened for conductors. */
  posts?: readonly string[];
}

/** For every current update that may have a button: the link that belongs to it, by the update's id. */
export function linksOfUpdates(job: UpdateLinkInput): Record<string, UpdateLink> | undefined {
  const ctx: Context = { stages: job.stages, names: [...new Set(job.stages.map((s) => plain(s.name)).filter(Boolean))], posts: new Set() };
  ctx.posts = new Set((job.posts ?? []).flatMap((p) => [...ownWords(p, ctx.names)]));
  const all = currentUpdates(job.updates).flatMap((u) => { const as = wantedBy(u); return as ? [describeNews(u, as, ctx)] : []; });
  const usable = job.links.filter((l) => !l.savedFrom && /^https?:\/\//i.test(l.url));
  const out: Record<string, UpdateLink> = {};
  for (const news of all) {
    const stored = usable.filter((l) => serves(l, news.as));
    const candidates: Candidate[] = [];
    for (const l of stored) {
      if (isAggregatorHost(hostOf(l.url))) continue;
      const d = { ...describe(`${l.label ?? ""} ${l.appliesTo ?? ""}`, ctx), purpose: purposeOfLink(l) };
      const had = candidates.find((c) => c.url === l.url);
      if (had) had.links.push(d); else candidates.push({ url: l.url, links: [d] });
    }
    const hit = belongs(news, candidates, all);
    if (hit) {
      const until = news.as === "ADMIT_CARD" || news.as === "EXAM_CITY" ? usableUntil(hit, ctx) : undefined;
      out[news.u.id] = { as: news.as, url: hit.url, ...(until ? { until } : {}) };
      continue;
    }
    // 4. The update's own address, on an official site, named by the update as the thing itself.
    const own = announcementLink({ organizationId: job.organizationId, linkPurposes: knownLinks(usable, [news.url]) }, news.u);
    if (own?.official && family(own.purpose) === family(news.as) && news.as !== "APPLY") { out[news.u.id] = { as: news.as, url: own.url }; continue; }
    // Nothing of that kind for this update. Said on the page, but not when there are some and it is unclear which is its own.
    const none = stored.length === 0 || (candidates.length > 0 && candidates.every((c) => c.links.every((l) => conflict(news, l))));
    out[news.u.id] = { as: news.as, ...(none ? { missing: true } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
