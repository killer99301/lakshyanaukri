// ═══════════════════════════════════════════════════════════
// A listing page's own structure: which recruitment each link belongs to (R5)
// ═══════════════════════════════════════════════════════════
//
// Pure. Official listing pages (a bank's or a commission's "current openings") often print the recruitment as a
// heading, "RECRUITMENT OF … " then "ADVERTISEMENT NO: CRPD/SCO/2026-27/29", and under it links that say only
// "English (1 MB)", "APPLY ONLINE (20.11.2026 TO 10.12.2026)", "CORRIGENDUM" or "FINAL RESULT – …". Read alone, each
// such link looked like a job of its own with no organisation (validation, 29 Nov 2026: 42 links, none matched).
//
// Here a link is given to the recruitment heading printed above it, only when that is supported by the page:
//   • a heading is a block that names a recruitment ("Recruitment of …", "Engagement of …") or prints a labelled
//     advertisement or notice number ("Advertisement No: …"); the two printed together are one heading;
//   • a link belongs to the nearest heading above it, within one card's distance, never across another heading;
//   • only links that name no job of their own (generic wording: Apply, English, Corrigendum, Call letter…), or
//     update links under a numbered heading, are given to a heading; a link that names its own job stays its own.
// Nothing is guessed: a notice number is read only where it is labelled, a date only where it is labelled "Last
// date", and a generic link with no heading above it makes no job at all (it is counted, not shown as one).

import { decodeEntities } from "@/lib/cms/discovery/link-rules";
import { TRUSTED_DOMAINS } from "@/lib/cms/importer/trusted-domains";

/** Comments are not on the page a visitor sees: links inside them (old, withdrawn items) are not read. */
export function stripComments(html: string): string {
  // Same length, so positions in the result are positions in the page.
  return html.replace(/<!--[\s\S]*?-->/g, (c) => " ".repeat(c.length));
}

const text = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/**
 * A notice number printed after its label: "Advertisement No: CRPD/SCO/2026-27/29", "Advt. No. 14/2026",
 * "Notification No. 11/2026", "CEN No. 05/2026", "Employment Notice No. 01/2026". The whole printed number, never a
 * part of it; null when there is no label.
 */
export function labelledNoticeNumber(s: string): string | null {
  const m = /\b(?:advertisement|advt\.?|notification|employment\s+notice|notice|cen|vacancy\s+notice)\s*(?:no\.?|number|num\.?)\s*[:.\-–]?\s*([A-Z0-9][A-Z0-9/.\-_()]*[A-Z0-9])/i.exec(s);
  if (!m) return null;
  const n = m[1].replace(/\)+$/, (p) => (m[1].split("(").length - 1 >= p.length ? p : "")).replace(/[.\-_/]+$/, "");
  // A number has a digit; "No. of posts" is not a notice number.
  return /\d/.test(n) && n.length >= 3 ? n : null;
}

/** A block that names a recruitment by its own words: "Recruitment of …", "Engagement of …", "Appointment of …". */
const NAMES_RECRUITMENT = /^\s*(?:recruitment|engagement|appointment|selection|filling\s+up)\s+(?:of|for|to)\b/i;

export interface ListingHeading {
  /** The recruitment as the page names it (its status in brackets left on, as printed). */
  title: string;
  /** The labelled advertisement or notice number printed with it, when there is one. */
  notice: string | null;
  /** The status the heading prints in brackets ("Online Registration Extended till 02.12.2026"): an update, said, never applied. */
  status: string | null;
  /** The heading's last printed "Last date …" (its card's header), when labelled. */
  headerText: string;
  /** Where it starts and ends in the page. */
  at: number;
  end: number;
}

interface Block { text: string; at: number; end: number; hasLink: boolean }

/**
 * The page's text blocks, with where they are: the text between two block-level tags (opening or closing), so an
 * unclosed <li> or <p> on a real page never swallows the blocks after it (SBI's page, 29 Nov 2026: a pairing pattern
 * read 21 of its 91 headings). Inline tags (a span, a strong) stay inside their block.
 */
function blocksOf(html: string): Block[] {
  const out: Block[] = [];
  const re = /<\/?(?:p|div|h[1-6]|td|th|tr|li|ul|ol|table|tbody|thead|button|dt|dd|dl|caption|label|section|article|header|footer|nav|br|hr)\b[^>]*>/gi;
  let from = 0;
  let m: RegExpExecArray | null;
  const push = (to: number) => {
    const seg = html.slice(from, to);
    const t = text(seg);
    if (t) out.push({ text: t, at: from, end: to, hasLink: /<a\b/i.test(seg) });
  };
  while ((m = re.exec(html)) !== null) {
    push(m.index);
    from = m.index + m[0].length;
  }
  push(html.length);
  return out;
}

/** How far below its heading a link may be and still be read as that heading's (one card), in printed characters. */
export const CARD_REACH = 6_000;

/**
 * The recruitment headings a page prints, in page order. A block naming a recruitment and the numbered block printed
 * right after it (no link between them) are one heading.
 */
export function headingsOf(html: string): ListingHeading[] {
  const blocks = blocksOf(html);
  const heads: ListingHeading[] = [];
  const statusOf = (t: string) => /\(([^()]*(?:extended|result|selected|shortlist|corrigendum|addendum|postpone|revised|re-?open|cancel|admit|call\s+letter|interview|announced)[^()]*)\)\s*$/i.exec(t)?.[1].trim() ?? null;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.hasLink || b.text.length > 400) continue;
    const notice = labelledNoticeNumber(b.text);
    const names = NAMES_RECRUITMENT.test(b.text) && b.text.split(" ").length >= 4;
    if (!notice && !names) continue;
    const prev = heads[heads.length - 1];
    // "Recruitment of …" then "Advertisement No: …" right below it, nothing linked between: one heading.
    if (notice && prev && !prev.notice && b.at - prev.end < 1_500 && !/<a\b/i.test(html.slice(prev.end, b.at))) {
      prev.notice = notice;
      prev.end = b.end;
      continue;
    }
    heads.push({ title: b.text, notice, status: names ? statusOf(b.text) : null, headerText: b.text, at: b.at, end: b.end });
  }
  // The header's own text (up to its first link): where a labelled "Last date to apply" is printed.
  for (const h of heads) {
    const next = html.slice(h.end, h.end + 1_500);
    const stop = next.search(/<a\b/i);
    h.headerText = `${h.headerText} ${text(stop >= 0 ? next.slice(0, stop) : next)}`.trim();
  }
  return heads;
}

/**
 * The heading a link at `at` belongs to: the nearest one above it, within one card's reach. The reach is counted in
 * the page's own characters, spaces aside, so the blanks left by stripped comments and indentation do not count.
 */
export function headingFor(heads: ListingHeading[], at: number, html?: string): ListingHeading | null {
  let best: ListingHeading | null = null;
  for (const h of heads) {
    if (h.end <= at) best = h;
    else break;
  }
  if (!best) return null;
  const between = html ? html.slice(best.end, at).replace(/\s+/g, "").length : at - best.end;
  return between <= CARD_REACH ? best : null;
}

/** Words that name no job: what a link to a recruitment's document, form or stage says. */
const GENERIC_WORDS = new Set(("apply online now here click download view see english hindi pdf kb mb document file link links " +
  "notification advertisement advt detailed short notice official website corrigendum addendum biodata bio data format formats form " +
  "ctc negotiation call letter letters admit card hall ticket result results final revised schedule interview registration register " +
  "extended extension till to from upto up date dates last new latest important instructions how guide step by details information " +
  "preliminary prelims prelim main mains examination exam online offline written test tests group exercise personal psychometric " +
  "document documents verification select selected selection list candidates candidate shortlisted provisionally provisional " +
  "answer key keys cut off marks score scores status of the for and in a an at on with is are be stage phase tier i ii iii " +
  "experience certificate annexure annexures declaration undertaking proforma application fee payment login reprint print").split(" "));

/** A link whose text names no job: only generic words, dates, sizes and numbers once its brackets are set aside. */
export function isGenericLinkText(linkText: string): boolean {
  const t = decodeEntities(linkText).toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ");
  const words = t.split(/\s+/).filter(Boolean).filter((w) => !/^\d+$/.test(w));
  return words.length > 0 && words.every((w) => GENERIC_WORDS.has(w));
}

/**
 * The one organisation an official site speaks for (its AUTHORITY host in the reviewed list): "sbi.bank.in" is SBI.
 * Null when the host is listed for no organisation, only as a partner, or for more than one.
 */
export function authorityOrganisationOf(host: string | null): string | null {
  if (!host) return null;
  const h = host.toLowerCase();
  const orgs = Object.entries(TRUSTED_DOMAINS)
    .filter(([, entries]) => entries.some((e) => e.role === "AUTHORITY" && (h === e.host || h.endsWith(`.${e.host}`))))
    .map(([org]) => org);
  return orgs.length === 1 ? orgs[0] : null;
}

/** What a grouped link is for, from its own words only. */
export function linkRole(linkText: string, url: string): "DOCUMENT" | "APPLY" | "UPDATE" | "FORM" | "OTHER" {
  const t = decodeEntities(linkText).toLowerCase();
  // "APPLY ONLINE (Online Registration Extended till …)" is the Apply link; the extension is said by its heading.
  if (/^\s*apply\b/.test(t)) return "APPLY";
  if (/corrigendum|addendum|result|call\s+letter|admit|interview|schedule|shortlist|select(?:ed|ion)\s+list|provisionally\s+selected|wait\s*list|list\s+of\s+candidates|marks\s+secured|answer\s+key|cut\s*off|extended|postpone|revised/.test(t)) return "UPDATE";
  if (/\bapply\b|registration|register|login/.test(t)) return "APPLY";
  if (/biodata|bio\s+data|format|form\b|proforma|undertaking|declaration|certificate|negotiation/.test(t)) return "FORM";
  if (/english|hindi|advertisement|advt|notification|notice|detailed|\.pdf/.test(`${t} ${url.toLowerCase()}`)) return "DOCUMENT";
  return "OTHER";
}
