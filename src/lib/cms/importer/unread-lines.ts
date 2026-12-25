// ═══════════════════════════════════════════════════════════
// Pasted text: the lines no reader took, said for the review
// ═══════════════════════════════════════════════════════════
//
// The owner's rule (25 Dec 2026): every meaningful line of a pasted text is
// (1) read into its field, (2) kept for the admin to look at, or (3) named as
// left out. The readers say what they could not use of a line they took; this
// runs after all of them and names the lines none of them took ("Women
// candidates are exempted from payment of fee.", "Exam Date: 15 January 2027").
//
// Pure. It reads no value and guesses nothing: a line is taken as read only
// when its own words are in a value, a quote or a reason already given (or in
// a table that has its own "not read" list); any doubt names the line. The
// field it is said beside is only a place to show it. A line about nothing the
// fields hold goes under the job's admin notes.

import { parseDatesInText } from "@/lib/cms/ai-assist";
import { dateKind } from "@/lib/cms/importer/pasted-article";
import { readPastedTables } from "@/lib/cms/importer/pasted-tables";
import { findVacancyTables, linesWithPages, type Orphan, type Suspected } from "@/lib/cms/importer/vacancy-tables";
import type { ExamPatternPaper } from "@/types/recruitment-record";

/** The start of the reason given for lines no reader took. */
export const LINES_NOT_READ = "not read into any field, so shown here to check:";
const SHOWN = 300;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Every piece of text inside a value, at any depth. */
function textsOf(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) textsOf(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) textsOf(x, out);
  return out;
}

// A heading says nothing of its own: every word of it is one of these. A short line with any other word
// ("Women Candidates Exempted") is not a heading here, whatever its capitals.
const HEADING_WORDS = new Set(("a an and the of for to on in by or with how apply online application applications form forms fee fees pay payment date dates important basic information info "
  + "vacancy vacancies details detail eligibility criteria qualification qualifications educational education age limit limits relaxation post posts wise name selection process procedure "
  + "stage stages exam examination examinations pattern scheme syllabus links link official website notification notice salary scale structure stipend experience overview highlights "
  + "category categories total general other summary description events event schedule instructions documents required requirement requirements document notes note job jobs profile recruitment "
  + "serial sr sl s number amount table particulars component region state states areas covered work conducting organisation organization remarks row rows count ur sc st obc ews pwbd pwd ph gen listing quick faq faqs frequently asked questions about steps step prelims mains tier paper subject subjects "
  + "marks duration time negative marking centre centres location download pdf here click").split(" "));
const isHeading = (n: string) => !/\d/.test(n) && n.replace(/\bs(?:r|l)? no\b/g, "sr").split(" ").every((w) => HEADING_WORDS.has(w));
// A web page's own furniture, never about the job.
const PAGE_FURNITURE = /^(?:show\s+(?:more|less)|read\s+more|click\s+here|share(?:\s+(?:this|on)\b.*)?|advertisement|table\s+of\s+contents?|contents?|tags?\s*:.*|last\s+updated\s*:.*|latest\s+update\s*:.*|author\s*:.*|join\s+(?:our\s+|us\s+on\s+)?(?:telegram|whatsapp)\b.*)$/i;

const GROUP_OR_CONDITION = /\b(?:sc|st|obc|ews|ur|pwb?d|wom[ae]n|female|ex-?\s?servicem[ae]n|except|exempt\w*|relax\w*|only|unless|extended|if|candidates?\s+(?:of|from|belonging))\b/i;
const EXAM = /\b(?:exam\w*|test|cbt|cbe|prelim\w*|mains?|tier|paper|phase|stage)\b/i;

/** An article's own talk ("Here is the complete information …", an FAQ's question): shown with the notes, not beside a field. */
const TALK = /^(?:here,?\s+(?:is|are|you)|you\s+can\s+(?:find|check|get)\s+here|in\s+this\s+article|the\s+following\s+questions)\b|\?$|\(opens\s+in\s+new\s+tab\)/i;

/** Where a line is shown: the field it seems to be about, or the admin notes. */
export function topicOf(line: string): string {
  if (TALK.test(line)) return "conditions";
  const dated = parseDatesInText(line).length > 0 || /^[^:：\t]{0,60}\b(?:dates?|deadline|schedule|window)\b[^:：\t]{0,30}[:：\t]/i.test(line) || /\btentative\w*\b|\bto\s+be\s+(?:announced|notified|held|declared)\b|\blast\s+date\b/i.test(line)
    || /\b(?:january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\w*\.?,?\s+(?:19|20)\d{2}\b/i.test(line);
  if (dated && !/\b(?:born|birth|age|relax\w*)\b/i.test(line)) {
    if (/\badmit\s*cards?\b|\bhall\s*tickets?\b|\bcall\s+letters?\b/i.test(line)) return "dates.admitCardDate";
    if (/\bcorrection\b|\bedit\s+window\b|\bmodif/i.test(line)) return "dates.correctionWindowEnd";
    if (/\bresults?\b|\bmerit\s+list\b/i.test(line)) return "dates.resultDate";
    if (/\bdocument\s+verification\b/i.test(line)) return "dates.documentVerificationDate";
    if (/\binterviews?\b/i.test(line)) return "dates.interviewDate";
    if (/\bfees?\b|\bpayment\b/i.test(line)) return "dates.feePaymentCloseDate";
    const kind = dateKind(line.split(/[:：\t]/)[0]);
    if (kind === "open" || kind === "range") return "dates.applicationOpenDate";
    if (kind === "close") return "dates.applicationCloseDate";
    if (/\b(?:apply|appl(?:y|ying|ication\w*)|registration)\b/i.test(line)) return /\b(?:start|begin|open|commence)/i.test(line) ? "dates.applicationOpenDate" : "dates.applicationCloseDate";
    if (/\bprelim/i.test(line)) return "dates.prelimsDate";
    if (/\bmains?\b/i.test(line)) return "dates.mainsDate";
    if (EXAM.test(line)) return "dates.examDate";
    if (/\bnotification\b|\bnotice\b|\badvertisement\b/i.test(line)) return "dates.notificationDate";
  }
  if (/^\s*(?:name\s+of\s+(?:the\s+)?posts?|post\s+names?|posts?)\s*[:：]/i.test(line)) return "eligibility"; // kept post by post
  if (/\bfees?\b|शुल्क|फीस/i.test(line)) return "financial.feeGeneral";
  if (/\bupload\b|\bdocuments?\b/i.test(line)) return "howToApply";
  if (/\bage[ds]?\b|\bborn\b|\bdate\s+of\s+birth\b|\brelax(?:ation|able|ed)\b|आयु|उम्र/i.test(line)) return "age";
  if (/\bsyllabus\b/i.test(line)) return "syllabus";
  if (/\bnegative\s+marking\b|\bmarks\b|\bquestions\b|\bmcqs?\b/i.test(line)) return "examPattern";
  if (/\bqualif\w*|\beligib\w*|\bdegree\b|\bdiploma\b|\bgraduat\w*|\bexperience\w*|\b(?:10|12)th\b|\bmatric\w*|\biti\b|\bnationality\b|\bcitizens?\b|\bdomicile\b|\bcertificate\b|\blanguage\b|\bmust\s+(?:have|possess|know)\b|योग्यता|अनुभव/i.test(line)) return "eligibility";
  if (/\bsalary\b|\bpay\b|\bstipend\b|\bctc\b|\ballowances?\b|\bemoluments\b|\bremuneration\b/i.test(line)) return "financial.payScale";
  if (/\bvacanc\w*|\bbacklog\b|\breserv(?:ed|ation)\b|\bno\.?\s+of\s+posts\b/i.test(line)) return "vacancies.total";
  if (/\bselect(?:ion|ed)\b|\binterview\b|\bmerit\b|\bshort-?list\w*|\bskill\s+test\b/i.test(line)) return "selection";
  if (/\bapply\b|\bregist(?:er|ration)\b|\bupload\b|\bapplication\s+form\b/i.test(line)) return "howToApply";
  return "conditions";
}

export interface ReadSoFar {
  values: Array<{ fieldPath: string; value: unknown; quote?: string; doubt?: string; notes?: string[] }>;
  refused: Array<{ fieldPath: string; reason: string }>;
  links: Array<{ url: string }>;
  /** Lines a reader has already accounted for part by part. */
  accounted?: string[];
}

/** The lines of a pasted text no reader took, each with the field it is shown beside. */
export function unreadLines(text: string, read: ReadSoFar): Array<{ fieldPath: string; text: string }> {
  const pad = (s: string) => ` ${norm(s)} `;
  const valueTexts = read.values.flatMap((v) => textsOf(v.value)).map(pad);
  const said = [...valueTexts, ...read.values.flatMap((v) => [v.quote ?? "", v.doubt ?? "", ...(v.notes ?? [])]).filter(Boolean).map(pad)];
  const reasons = read.refused.map((r) => pad(r.reason));
  const accounted = new Set((read.accounted ?? []).map(norm));
  const has = (texts: string[], n: string) => texts.some((t) => t.includes(` ${n} `));

  // Vacancy tables are read, and their unread lines listed, by their own reader (service.ts): its rows and totals here.
  const tableLines = new Set<string>();
  const addLines = (s: string) => { for (const l of s.split("\n")) tableLines.add(norm(l)); };
  const extra: { orphans: Orphan[]; suspected: Suspected[] } = { orphans: [], suspected: [] };
  const found = findVacancyTables(linesWithPages(text), extra).filter((t) => t.columns);
  for (const t of found) { for (const r of [...t.rows, ...t.totals]) addLines(r.printed); for (const l of t.unread) addLines(l.text); }
  if (!found.length) for (const t of readPastedTables(text, { retrievalId: "", prepared: false })) for (const l of t.lines) addLines(l);

  const pattern = read.values.filter((v) => v.fieldPath === "examPattern").flatMap((v) => (Array.isArray(v.value) ? v.value as ExamPatternPaper[] : []));
  const patternFigures = new Set(JSON.stringify(pattern).match(/\d+(?:\.\d+)?/g) ?? []);
  const patternRow = (line: string) => {
    const n = pad(line);
    if (!pattern.some((p) => (p.sections ?? []).some((s) => n.includes(pad(s.subject)))) && !/^\W*total\b/i.test(line)) return false;
    const figures = [...line.matchAll(/(\d+(?:\.\d+)?)(\s*hours?)?/gi)].map((m) => (m[2] ? String(Number(m[1]) * 60) : m[1]));
    return figures.length > 0 && figures.every((f) => patternFigures.has(f));
  };

  const dates = new Set(read.values.filter((v) => v.fieldPath.startsWith("dates.") && typeof v.value === "string").map((v) => v.value as string));
  const urls = new Set(read.links.map((l) => l.url.replace(/\/+$/, "")));

  const covered = (raw: string): boolean => {
    const line = clean(raw);
    const n = norm(line.replace(/^(?:[-*•]|\d{1,2}[.)])\s+/, ""));
    if (accounted.has(norm(line)) || accounted.has(n)) return true;
    if (has(said, n) || has(said, norm(line))) return true;
    // A reason may show only the start of a long line: the line is named all the same.
    if (has(reasons, n) || (n.length > 60 && reasons.some((r) => r.includes(` ${n.slice(0, 60)}`)))) return true;
    // "Organisation: State Bank of India": said beside the job's own organisation.
    const body = /^\W*(?:conducting\s+|recruiting\s+)?(?:organi[sz]ation(?:\s+name)?|body)\s*[:：|\t]\s*\|?\s*([^|\t]+)/i.exec(raw)?.[1];
    if (body && has(reasons, norm(body))) return true;
    if (tableLines.has(norm(line)) || tableLines.has(n)) return true;
    if (patternRow(line)) return true;
    // "Label (post): item; item", "Post: name" and table rows: every part after the label is in a value, as written.
    const cells = /[|\t]/.test(raw) ? raw.split(/[|\t]/) : /^\s*(?:[-*•]\s*)?(?:name\s+of\s+(?:the\s+)?posts?|post\s+names?|posts?|[^:()]{3,40}\((?:[^()]|\([^()]*\))+\))\s*[:：]/i.test(raw) ? [raw.replace(/^.*?[:：]\s*/, "")] : [];
    const parts = cells.flatMap((c) => c.split(/;\s+/)).map(norm).filter(Boolean);
    if (parts.some((p) => /\p{L}{2}/u.test(p)) && parts.every((p) => has(valueTexts, p) || isHeading(p))) return true;
    // An address the links hold, with no more than a label beside it.
    const addresses = line.match(/https?:\/\/[^\s|]+/gi) ?? [];
    if (addresses.length && addresses.every((u) => urls.has(u.replace(/[.,;)\]]+$/, "").replace(/\/+$/, "")))
      && norm(line.replace(/https?:\/\/[^\s|]+/gi, " ")).split(" ").length <= 6) return true;
    // The application's dates are also read from sentences, with no quote: a line giving only those dates, and no condition.
    const days = parseDatesInText(line);
    return days.length > 0 && days.every((d) => dates.has(d)) && !GROUP_OR_CONDITION.test(line) && !/[;]/.test(line) && line.length <= 160
      && /^dates\.(?:application(?:Open|Close)Date|notificationDate)$/.test(topicOf(line)) && !/\b(?:interview|exam\w*|admit|result|fees?)\b/i.test(line);
  };

  const out: Array<{ fieldPath: string; text: string }> = [];
  const seen = new Set<string>();
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = clean(raw.replace(/\|/g, " | "));
    const n = norm(line);
    if (!/\p{L}[\p{L}\p{M}]/u.test(n) || seen.has(n) || isHeading(n) || PAGE_FURNITURE.test(line) || covered(raw)) continue;
    seen.add(n);
    out.push({ fieldPath: topicOf(line), text: line });
  }
  return out;
}

/** The unread lines as left-out entries, one for each field, every line named in it. */
export function unreadLineReasons(text: string, read: ReadSoFar): Array<{ fieldPath: string; reason: string }> {
  const byField = new Map<string, string[]>();
  for (const l of unreadLines(text, read)) byField.set(l.fieldPath, [...(byField.get(l.fieldPath) ?? []), l.text]);
  return [...byField].map(([fieldPath, lines]) => ({ fieldPath,
    reason: `${LINES_NOT_READ} ${lines.map((l) => `“${l.length > SHOWN ? `${l.slice(0, SHOWN)}…` : l}”`).join("; ")}` }));
}
