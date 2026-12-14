import { formatDate } from "@/lib/utils";

/** What the page can say about the day applications open. */
export type OpeningDate =
  | { state: "none" } // the notice gives no opening date: no row at all
  | { state: "shown"; text: string }
  | { state: "unreadable" }; // a date is saved but cannot be read: never hidden, flagged instead

const WORDS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\btb[ac]\b|\bto be\b/i;

/** Only a missing or blank value counts as "no opening date"; anything else is shown or flagged. */
export function readOpeningDate(value: unknown): OpeningDate {
  if (value === undefined || value === null) return { state: "none" };
  if (typeof value !== "string") return { state: "unreadable" };
  const v = value.trim();
  if (!v) return { state: "none" };
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(v);
  if (iso) {
    // 31 Feb parses in some engines by rolling over, so the day must survive the round trip.
    const d = new Date(`${iso[1]}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso[1] ? { state: "shown", text: formatDate(v) } : { state: "unreadable" };
  }
  // Words from the notice ("December 2026") are shown as written, as formatDate does.
  return WORDS.test(v) ? { state: "shown", text: v } : { state: "unreadable" };
}
