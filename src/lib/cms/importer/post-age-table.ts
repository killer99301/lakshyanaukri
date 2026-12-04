// ═══════════════════════════════════════════════════════════
// Ages printed post by post in the notice's list of posts (B2.6)
// ═══════════════════════════════════════════════════════════
//
// SSC CGL 2026 lists its posts in a table whose last column is each post's
// age ("Name of Post | Ministry/Department | Classification | Age Limit"),
// in groups by pay level. Its text layer runs each row over several lines,
// ending with the age: "…Group “B” 20-30 years". The AI read it as four age
// groups in one run and as one range for every post in the other.
//
// Code reads the table row by row: a row starts at its serial number and ends
// at its age; its lines as printed are its quote. A row that ends without an
// age of its own (a merged cell: SSC's posts 10 and 11 share post 12's cells)
// is reported as not read, never given a neighbour's range.

//
// Fast import D1: a row may give only the upper age ("45 years", "Maximum 45 years", "up to 45 years",
// "Max. 45 years"). It is read as that maximum, with no minimum (none is invented). A row ending in a
// minimum alone ("Minimum 21 years") ends the row but is reported as not read.

/** min is absent when the row prints only the upper age. */
export interface PostAgeRow { post: string; group: string | null; serial: string; min?: number; max: number; quote: string }
export interface PostAgeTable { rows: PostAgeRow[]; unread: Array<{ serial: string; text: string; group: string | null }>; heading: string }

const AGE_AT_END = /(\d{2})\s*[-–]\s*(\d{2})\s*years?\.?\s*$/i;
/** One figure at the end of a row: an upper age (bare, "Maximum", "Max.", "up to", …) or, said apart, a minimum alone. */
const ONE_AGE_AT_END = /(?:^|[\s(|:,;–-])(?:(minimum|min\.?|at\s+least)\s*:?\s*|(maximum|max\.?|up\s*to|upto|not\s+more\s+than|not\s+exceeding)\s*:?\s*)?(\d{2})\s*(?:years?|yrs?)\.?\s*\)?\s*$/i;
/** A line that is only an age ("18-30 years", "45 years", "Maximum 45 years"): the open row's age, never a new row. */
const AGE_ONLY_LINE = /^(?:(?:minimum|min\.?|at\s+least|maximum|max\.?|up\s*to|upto|not\s+more\s+than|not\s+exceeding)\s*:?\s*)?\d{2}(?:\s*[-–]\s*\d{2})?\s*(?:years?|yrs?)\.?$/i;

type AgeAtEnd = { min?: number; max?: number; minOnly?: boolean; at: number };
/** The age a row ends with, and where its words stop: a range first, else one figure. */
export function ageAtEnd(line: string): AgeAtEnd | null {
  const r = AGE_AT_END.exec(line);
  if (r) return { min: Number(r[1]), max: Number(r[2]), at: r.index };
  const o = ONE_AGE_AT_END.exec(line);
  if (!o) return null;
  const at = o.index + (/^[\s(|:,;–-]/.test(o[0]) ? 1 : 0);
  return o[1] ? { min: Number(o[3]), minOnly: true, at } : { max: Number(o[3]), at };
}
const SERIAL = /^(\d{1,2})\.?(?:\s+(.*))?$/;
const GROUP = /^\d+\.\d+\s+(\S.*?)\s*:?\s*$/;
const MARKER = /^-- \d+ of \d+ --$/;
const PAGE_HEADER = /^page\s+\d+\s+of\s+\d+$/i;
const CLASSIFICATION = /\s+Group\s+["“”'‘’„‟]*[A-D]\b.*$/;

export function readPostAgeTable(text: string): PostAgeTable | null {
  const lines = text.split("\n");
  // The heading: "Age Limit" with "Post" in it or in the few lines above it (the heading wraps).
  const at = lines.findIndex((l, i) => /\bage\s*limit\b/i.test(l) && lines.slice(Math.max(0, i - 6), i + 1).some((x) => /name\s+of\s+(?:the\s+)?posts?|\bposts?\b/i.test(x)));
  if (at < 0) return null;
  const heading = lines.slice(Math.max(0, at - 6), at + 1).join(" ").replace(/\s+/g, " ").trim();
  const rows: PostAgeRow[] = [];
  const unread: PostAgeTable["unread"] = [];
  // The first group's heading is often printed just above the table's heading ("2.1 Pay Level-8 …").
  let group: string | null = lines.slice(Math.max(0, at - 8), at).map((l) => GROUP.exec(l.trim())?.[1] ?? null).filter(Boolean).pop() ?? null;
  let cur: { serial: string; start: number; words: string[] } | null = null;
  const close = () => {
    if (cur && cur.words.join(" ").trim()) unread.push({ serial: cur.serial, text: cur.words.join(" ").replace(/\s+/g, " ").trim(), group });
    cur = null;
  };
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    // A lone number is a serial when no row is open, else (between rows) a page number; page markers are skipped.
    if (!line || MARKER.test(line) || PAGE_HEADER.test(line)) continue;
    if (/^(?:note\b|n\.b\.)/i.test(line)) break; // the notes under the table end it
    // Fast import: in a prepared text, the next section's heading ends the table, so its numbered list
    // ("How to Apply: 1. …") is never read as more posts.
    if (/^(?:how\s+to\s+apply|important\s+(?:links|dates)|selection\s+process|eligibility(?:\s+and\s+age)?|fees?\s+and\s+pay|application\s+fees?|basic\s+information|vacancy\s+table)\s*:?$/i.test(line)) break;
    const g = GROUP.exec(line);
    if (g && !ageAtEnd(line)) { close(); group = g[1]; continue; }
    const s = SERIAL.exec(line);
    // An age alone on a line ("18-30 years", "45 years", "Maximum 45 years") is the open row's age, not a new row.
    if (s && !AGE_ONLY_LINE.test(line)) {
      close();
      cur = { serial: s[1], start: i, words: s[2] ? [s[2]] : [] };
    } else if (cur) {
      cur.words.push(line);
    } else {
      continue; // the rest of the heading, before the first row
    }
    if (!cur || !ageAtEnd(line)) continue;
    const row: { serial: string; start: number; words: string[] } = cur;
    const joined = row.words.join(" ");
    const age = ageAtEnd(joined)!;
    const words = joined.slice(0, age.at).replace(/\s+/g, " ").trim();
    const post = words.replace(CLASSIFICATION, "").replace(/[\s|:–-]+$/, "").trim().slice(0, 160);
    // The quote: the row's lines as printed, from its serial to its age (after a page break inside it, the part on the age's page).
    const span = lines.slice(row.start, i + 1);
    const lastBreak = span.findLastIndex((l) => MARKER.test(l.trim()) || PAGE_HEADER.test(l.trim()));
    const quote = span.slice(lastBreak + 1).join("\n").trim();
    const { min, max } = age;
    const range = min !== undefined && max !== undefined && min >= 14 && max <= 70 && min < max;
    const upperOnly = min === undefined && max !== undefined && max >= 18 && max <= 70;
    if (post && range) rows.push({ post, group, serial: row.serial, min, max, quote });
    else if (post && upperOnly) rows.push({ post, group, serial: row.serial, max, quote });
    else unread.push({ serial: row.serial, text: joined.replace(/\s+/g, " ").trim(), group });
    cur = null;
  }
  close();
  // Three rows or more; fewer only under a heading that is plainly a table of posts' ages ("Post-wise age limit",
  // "Name of Post | Age Limit"). Rows not read are reported (unread), each by its serial, never given another's age.
  const postTableHeading = [lines[at], lines[at + 1] ?? ""].some((l) => /post[\s-]*wise|name\s+of\s+(?:the\s+)?posts?\b|\bposts?\s*[|\t].*\bage\b/i.test(l));
  return rows.length >= 3 || (rows.length >= 1 && postTableHeading) ? { rows, unread, heading } : null;
}

/**
 * Fast import D1: the age heading or table the text prints, when there is one ("Age Limit: …", "Post-wise age limit",
 * "Name of Post | Age Limit"). Used to say so when no age was read from it, instead of leaving the age out silently.
 */
export function ageSectionLine(text: string): string | null {
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.length > 200) continue;
    if (/\bage[\s-]*limits?\b|\b(?:upper|maximum|minimum|lower)\s+age\b|^\s*(?:[-*•]\s*)?age\s*(?:\(|:|as\s+on\b)/i.test(line) && !/\brelax/i.test(line)) return line;
  }
  return null;
}

/** The start of the reason given when the text prints an age limit and none was read (D1); the review warns on it. */
export const AGE_NOT_READ = "the text gives an age limit, but no age could be read from it";
