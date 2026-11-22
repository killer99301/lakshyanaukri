// ═══════════════════════════════════════════════════════════
// Discovery: dates in a listing row (pure, client-safe)
// ═══════════════════════════════════════════════════════════
//
// Moved from importer/discover.ts (D1) so the inbox and the collector read a row's dates the same way as the Grab.
// The older readers look 100 characters either side of a link, which on a tight list is the previous row's
// "Last Date : 11/11/2026". These read only a row's own text.

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
function isoDate(d: string, m: string, y: string): string | undefined {
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : undefined;
}
/** The first date in a text: 13/11/2026, 13-11-2026, 13.11.2026 or 13 Nov 2026. */
export function firstDate(text: string): string | undefined {
  const re = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b|\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})\b/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const month = m[1] ? m[2] : MONTHS[m[5].slice(0, 3).toLowerCase()];
    const iso = month ? (m[1] ? isoDate(m[1], month, m[3]) : isoDate(m[4], month, m[6])) : undefined;
    if (iso) return iso;
  }
  return undefined;
}
/**
 * Every date a "Last Date" label gives in a text, in order ("Last Date : 13/11/2026", "Last Date Extended to
 * 20/11/2026"); none for "Last Date : District Wise". Each label is read only up to the next label, so "Last Date
 * Extended Last Date : 31/12/2099" gives 31/12/2099 (C3, 22 Nov 2026). Only "Last Date" labels count: an exam,
 * admit-card or posting date is never read as one.
 */
export function labelledLastDates(text: string | null | undefined): string[] {
  const out: string[] = [];
  if (!text) return out;
  const labels = [...text.matchAll(/\blast\s+date\b/gi)];
  for (const [i, m] of labels.entries()) {
    const start = m.index! + m[0].length;
    const stop = Math.min(start + 40, labels[i + 1]?.index ?? text.length);
    const rest = text.slice(start, stop);
    // The date must come straight after the label, not after other words ("Last Date : District Wise, posted 05/11/2026").
    if (!/^[\s:\-–|]*(?:(?:is|extended|extend|revised|now)\b[\s:\-–]*)*(?:(?:to|till|upto|up to)\b[\s:\-–]*)?\d/i.test(rest)) continue;
    const d = firstDate(rest);
    if (d) out.push(d);
  }
  return out;
}

/**
 * The date a text's "Last Date" labels give, when they agree. Labels that give different dates ("Last Date :
 * 10/11/2026 … Last Date : 20/11/2026") are not resolved here: no date (C3: never resolved silently).
 */
export function labelledLastDate(text: string | null | undefined): string | undefined {
  const dates = [...new Set(labelledLastDates(text))];
  return dates.length === 1 ? dates[0] : undefined;
}

/**
 * The last date a listing item's own row gives (C2): its link text first; then the text after the link, only when
 * that text is the item's own beyond doubt (it ran to the row's end, not into the next link or past the limit). The
 * Grab and the portal collector both read a row this way, so they agree. A link text with its own "Last Date"
 * label(s) decides alone, even when they disagree (no date then).
 */
export function rowLastDate(linkText: string, after?: string, afterEnds?: "ROW_END" | "NEXT_LINK" | "LIMIT"): string | undefined {
  if (labelledLastDates(linkText).length) return labelledLastDate(linkText);
  return after && afterEnds === "ROW_END" ? labelledLastDate(after) : undefined;
}
/** One row a link is printed on: the link's own text, and the text after it with where that text stopped. */
export interface LinkRow { linkText: string; after?: string; afterEnds?: "ROW_END" | "NEXT_LINK" | "LIMIT" }
/**
 * What a link's rows on one page say about its last date (borrowing fix, 22 Nov 2026). Each row's date is its own
 * (rowLastDate); a row is never given another row's date. Sharing a link does not make two rows one announcement
 * (a form and its correction form, a re-opening, another year, the mains): so a date stands for the link only when
 * EVERY row prints its own and they all agree. Rows that print different dates are a conflict; a link some of whose
 * rows print no date is ambiguous (which announcement the date belongs to is not known). Neither gives a date.
 */
export type LinkRowsDate =
  | { state: "DATE"; date: string }
  | { state: "NONE" }
  | { state: "CONFLICT"; dates: string[] }
  | { state: "AMBIGUOUS"; dates: string[]; rows: number };
export function linkRowsDate(rows: LinkRow[]): LinkRowsDate {
  const own = rows.map((r) => rowLastDate(r.linkText, r.after, r.afterEnds));
  const dated = own.filter((d): d is string => !!d);
  if (!dated.length) return { state: "NONE" };
  const dates = [...new Set(dated)].sort();
  if (dated.length < rows.length) return { state: "AMBIGUOUS", dates, rows: rows.length };
  return dates.length === 1 ? { state: "DATE", date: dates[0] } : { state: "CONFLICT", dates };
}

/** Today's date in India. */
export const todayInIndia = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
