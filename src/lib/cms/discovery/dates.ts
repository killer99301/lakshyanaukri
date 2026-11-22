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
/** The date a "Last Date" label gives ("Last Date : 13/11/2026", "Last Date Extended to 20/11/2026"); none for "Last Date : District Wise". */
export function labelledLastDate(text: string): string | undefined {
  const m = /\blast\s+date\b(.{0,40})/i.exec(text);
  if (!m) return undefined;
  // The date must come straight after the label, not after other words ("Last Date : District Wise, posted 05/11/2026").
  if (!/^[\s:\-–|]*(?:(?:is|extended|extend|revised|now)\b[\s:\-–]*)*(?:(?:to|till|upto|up to)\b[\s:\-–]*)?\d/i.test(m[1])) return undefined;
  return firstDate(m[1]);
}
/** Today's date in India. */
export const todayInIndia = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
