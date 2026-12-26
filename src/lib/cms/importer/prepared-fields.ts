// ═══════════════════════════════════════════════════════════
// Labelled lines read by code (I1): "Application fee: General ₹600, SC/ST ₹100",
// "Age limit: 18–35 years", "Pay scale: …", "Selection process: …"
// ═══════════════════════════════════════════════════════════
//
// For pasted text: a notice copied as text, or information prepared outside
// (by an AI or a person). Pure and conservative: only a line that starts with
// its label is read, every value is quoted from its own line, and nothing is
// filled in. What a line says but the job's fields cannot hold faithfully (a
// fee for women, a PwBD fee apart from SC/ST, ages by category, an
// eligibility line naming no post) is said for the editor, never widened or
// dropped. Two lines that disagree give nothing, and both are said. A line of
// which only a part is read has the rest of it said; a line no reader takes at
// all is said by unread-lines.ts, once every reader has run.
//
// G3: a pasted article's table rows ("Label<TAB>value", "| Label | value |"),
// labels with their value on the next line, and fee tables are read as
// labelled lines too (pasted-article.ts), each quoted with the text's own
// words; and its notice number, vacancies, dates, selection section, steps to
// apply and conditions are read there.

import type { AgeCriteria, CmsRecruitmentPost, CmsSelectionInformation, SelectionStageType } from "@/types/recruitment-record";
import { parseDatesInText } from "@/lib/cms/ai-assist";
import { labelledFromPairs, pairsOf, readArticle } from "@/lib/cms/importer/pasted-article";
import { HAS_FIGURE, MONEY, TAX_RATE, amountsIn, feeComesFirst, groupsGoWith, groupsOnBothSides, readFeeLines } from "@/lib/cms/importer/fee-table";

export interface LabelledValue { fieldPath: string; value: unknown; quote: string; doubt?: string; notes?: string[] }
export interface LabelledReading {
  values: LabelledValue[]; refused: Array<{ fieldPath: string; reason: string }>;
  /** Lines accounted for clause by clause (fees): whatever they say is in a value or named in `refused`. */
  accounted?: string[];
}

/** "Label: value", "Label - value" or "Label – value" at the start of a line (after a bullet or a number). */
const labelled = (label: string) => new RegExp(`^\\s*(?:[-*•]\\s*|\\d{1,2}[.)]\\s*)?(?:${label})\\b[^:\\n]{0,40}?(?:\\s*[:：]\\s*|\\s+[-–—]\\s+)(.*)$`, "i");
const FEE_LINE = labelled("(?:application|exam(?:ination)?|registration)\\s+fees?|fees?(?:\\s+details)?");
const PAY_LINE = labelled("pay\\s*scale|pay\\s*level|pay\\s*band|pay|salary|(?:total\\s+)?ctc|cost\\s+to\\s+company|emoluments|remuneration|stipend");
const AGE_LINE = labelled("age\\s*limits?|age|(?:maximum|minimum|upper|lower)\\s+age(?:\\s+limits?)?");
const RELAXATION_LINE = labelled("age\\s+relaxations?");
const ELIGIBILITY_LINE = labelled("eligibility(?:\\s+criteria)?|(?:minimum|educational|essential|academic)\\s+qualifications?|qualifications?");
const EXPERIENCE_LINE = labelled("(?:work\\s+|minimum\\s+|required\\s+)?experience");
const POST_LINE = labelled("name\\s+of\\s+(?:the\\s+)?posts?|post\\s+names?|posts?");
const SELECTION_LINE = labelled("selection\\s+process|selection\\s+procedure|mode\\s+of\\s+selection|selection");
const HOW_LINE = labelled("how\\s+to\\s+apply|application\\s+procedure|procedure\\s+to\\s+apply|steps\\s+to\\s+apply");

const EXEMPT = /\b(?:exempt(?:ed)?(?:\s+from)?|no\s+(?:application\s+|exam(?:ination)?\s+|registration\s+)?fees?|not\s+(?:be\s+)?(?:required|have|need|liable)\s+to\s+pay|need\s+not\s+pay|waived(?:\s+off)?|free\s+of\s+cost|nil)\b/i;
/** Words that turn a fee statement round or cut it down: its amount is not read, the statement is shown instead. */
const NOT_PLAIN = /\b(?:not|never)\s+(?:be\s+|been\s+)?(?:exempt\w*|waived)|\bno\s+(?:fee\s+)?(?:exemption|waiver)|\bpartial\w*|\bconcession\w*|\d\s*%|\bper\s*cent\b|\bhalf\b/i;
const EXCEPT = /\b(?:except|excluding|other\s+than|apart\s+from)\b/i;
const GROUPS = {
  general: /\b(?:general|gen|ur|unreserved)\b/i,
  obc: /\bobc\b|\bother\s+backward\s+class(?:es)?\b/i,
  ews: /\bews\b|\beconomically\s+weaker\b/i,
  sc: /\bsc\b|\bscheduled\s+castes?\b/i,
  st: /\bst\b|\bscheduled\s+tribes?\b/i,
  pwbd: /\b(?:pwbd|pwd|ph|divyang\w*|disabled|differently\s+abled|physically\s+(?:handicapped|challenged)|persons?\s+with\s+(?:benchmark\s+)?disabilit\w*)\b/i,
  // Groups the two summary fees do not hold. A group not in this list is still never lost: its words are named (beyondFee).
  other: /\b(?:wom[ae]n|females?|girls?|ladies|widows?|divorc\w*|single\s+mothers?|orphans?|ex[-\s]?service\s?m[ae]n|esm|trans-?\s?gender|minorit\w*|bpl|agniveers?|departmental|in-?service|serving|(?:ex-?)?apprentices?|sports?\s?persons?|dependents?|dependants?|migrants?|(?:other|outside)\s+states?|domiciled?|bc|mbc|ebc|sebc|sbc)\b/i,
  all: /\ball\s+(?:the\s+)?(?:candidates|categories|applicants)\b|\bfor\s+all\b/i,
} as const;
type Group = keyof typeof GROUPS;

const figureOf = (m: RegExpMatchArray) => Number((m[1] ?? m[2]).replace(/,/g, ""));
const amountOf = (s: string): number | null => {
  const m = MONEY.exec(s);
  const n = m ? figureOf(m) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
};
const cleanLine = (l: string) => l.replace(/\s+/g, " ").trim();

interface FeeClause {
  groups: Group[]; fee: number | null; text: string; line: string;
  /** "All candidates except women Rs 500": the groups named are the ones it is NOT for, so only the fee table can hold it. */
  except?: "all but" | "the exception";
}

const groupsIn = (s: string) => (Object.keys(GROUPS) as Group[]).filter((g) => GROUPS[g].test(s));
/**
 * "Rs. 1,072 (Rs. 600 + Rs. 400 + 18% GST)": a bracket right after an amount that says how the amount is made up. Only
 * when it names no group, adds its parts with a plus, and they do come to the amount (with a tax where it names one).
 * A bracket with another price ("Rs. 300 for one post (Rs. 600 for both)") is not one.
 */
function isBreakdown(before: string, inner: string): boolean {
  const last = [...before.matchAll(new RegExp(MONEY.source, "gi"))].at(-1);
  if (!last || before.slice(last.index + last[0].length).trim() || !/\+|\bplus\b/i.test(inner) || /[;|]/.test(inner) || namesAnyone(inner)) return false;
  const parts = amountsIn(inner).amounts;
  const sum = parts.reduce((a, b) => a + b, 0);
  const rate = /\bgst\b|\btax/i.test(inner) ? Number(/(\d{1,2}(?:\.\d+)?)\s*%/.exec(inner)?.[1] ?? 28) : 0;
  return parts.length > 0 && figureOf(last) >= sum && figureOf(last) <= Math.ceil(sum * (1 + rate / 100));
}
const namesAnyone = (s: string) => groupsIn(s).length > 0;
const withoutBreakdown = (s: string) => s.replace(/\(([^()]*)\)/g, (all, inner: string, at: number) => (isBreakdown(s.slice(0, at), inner) ? " " : all));

/** What a clause's fee is: an amount, 0 when it plainly says exempt, null when it says neither or not plainly. */
function feeOf(whole: string): number | null {
  const text = withoutBreakdown(whole).replace(TAX_RATE, " gst ");
  if (NOT_PLAIN.test(text)) return null;
  // Two amounts, or an amount and an exemption, in one clause ("General Rs 600 and SC/ST exempted"): whose is whose is not guessed.
  const { amounts, unread } = amountsIn(text);
  if (unread || groupsOnBothSides(text, groupsIn, EXEMPT)) return null;
  if (new Set(amounts).size > 1 || (EXEMPT.test(text) && amounts.some((n) => n > 0))) return null;
  if (!EXEMPT.test(text)) return amountOf(text);
  // "No fee will be refunded" is about refunds, not an exemption.
  return /\brefund/i.test(text) ? null : 0;
}

/** A fee statement cut into clauses, each with the groups it names and its fee (0 when it says they are exempt). */
function feeClauses(statement: string, line: string): FeeClause[] {
  const says = (s: string) => EXEMPT.test(s) || amountOf(s) !== null;
  const texts: string[] = [];
  const unsure = new Set<number>(); // clauses with a group whose fee is not certain: said, not read
  // A bracket that states a fee of its own is a statement of its own: "General Rs 600 (SC/ST exempted)" is two,
  // not one exemption for all three. Any other bracket is part of the words: "Persons with Disability (PwBD) Rs 200".
  const unbracketed = statement.replace(/\(([^()]*)\)/g, (all, inner: string, at: number) => (isBreakdown(statement.slice(0, at), inner) ? all : says(inner) ? `; ${inner};` : /[;|]|\.\s/.test(inner) ? ` ${inner} ` : all));
  // A full stop ends a statement, but not the one in "Rs. 600" or "No. 5".
  for (const piece of unbracketed.split(/;|\||(?<!\b(?:rs|no))\.\s+|\band\b(?=\s*(?:(?:₹|rs\.?|inr)\s*\d|nil\b))|\bwhile\b|\bwhereas\b/i)) {
    // A comma ends a clause only once it states a fee: "Women, SC, ST, PwBD and ESM are exempted" is one clause;
    // "Rs 500 for General, OBC and EWS" too (the groups after the comma go with the fee before it), but words that
    // give a group something else ("women 50% concession") are a clause of their own. The comma in "1,000" is part of
    // the number, never a cut.
    let open = "";
    const from = texts.length;
    for (const part of piece.split(/(?<!\d),|,(?!\d)/)) {
      if (namesAnyone(open) && says(part)) {
        const last = texts.length > from ? texts[texts.length - 1] : undefined;
        const whose = groupsGoWith(last === undefined ? undefined : unsure.has(texts.length - 1) || feeOf(last) === null ? "unread" : feeComesFirst(last, namesAnyone), feeComesFirst(part, namesAnyone));
        if (whose === "before") { texts[texts.length - 1] += `,${open}`; open = ""; }
        else if (whose === "unknown") {
          unsure.add(texts.length);
          // "Rs 500 for women and SC, ST, PwBD Nil": the "and SC" just before is as likely the start of the next fee's groups.
          if (last !== undefined && /\band\b/i.test(last)) unsure.add(texts.length - 1);
        }
      }
      open = open ? `${open},${part}` : part;
      if (says(open) || HAS_FIGURE.test(open)) { texts.push(open); open = ""; }
    }
    if (open.trim()) { if (texts.length > from && !NOT_PLAIN.test(open)) texts[texts.length - 1] += `,${open}`; else texts.push(open); }
  }
  return texts
    .map((text, i) => ({ text: text.trim(), sure: !unsure.has(i) }))
    .filter(({ text }) => /[\p{L}\p{N}]/u.test(text))
    .map(({ text, sure }): FeeClause => ({ groups: groupsIn(text), fee: sure ? feeOf(text) : null, text, line }))
    .map((c, i, all) => {
      if (c.fee === null || !EXCEPT.test(c.text)) return c;
      // "All candidates Rs 500, except SC/ST Rs 250": the second clause is a plain fee of the groups it names.
      const exception = /^\W*(?:except|excluding|other\s+than|apart\s+from)\b/i.test(c.text) && i > 0 && all[i - 1].fee !== null && all[i - 1].groups.includes("all") && !c.groups.includes("all");
      return exception ? { ...c, except: "the exception" } : { ...c, fee: null, except: "all but" };
    });
}

// The words a plain fee clause is made of, besides its groups and its amount. Anything left over says something the
// fee fields do not hold ("departmental", "if the certificate is submitted"), and is named for the editor.
const FEE_WORDS = new Set(("a an the and or of for to from by in is are be been will shall must who all any each only per as also under both them their they this that "
  + "candidate candidates applicant applicants category categories person persons people belonging belong class classes caste castes tribe tribes backward weaker economically section sections "
  + "scheduled benchmark disability disabilities creamy non layer ncl fee fees application examination exam registration payment pay paying payable paid charge charges amount "
  + "exempt exempted exemption free cost nil no not need required have liable do does waived off online rs inr rupees plus gst tax taxes applicable extra "
  + "government govt india rules rule norms guidelines").split(" "));
/** The words of a fee clause that no group, amount or usual fee word accounts for. */
function beyondFee(text: string): string {
  let rest = text.replace(TAX_RATE, " ");
  for (const g of Object.values(GROUPS)) rest = rest.replace(new RegExp(g.source, "gi"), " ");
  rest = rest.replace(new RegExp(MONEY.source, "gi"), " ");
  return rest.split(/[^\p{L}\p{M}\p{N}%]+/u).filter((w) => w && !FEE_WORDS.has(w.toLowerCase())).join(" ");
}

/**
 * One checked clause as a line for the fee-table reader: its exemption's many wordings as the one word that reader
 * keeps out of a category's name ("Women Nil"), and the groups after an amount ("Rs 100 for SC, ST") kept together.
 */
function clauseRow(text: string, post: string | null): string {
  const kind = "(?:(?:application|exam(?:ination)?|registration)\\s+)?fees?\\b";
  let row = cleanLine(text.replace(/^\s*(?:[-*•]\s*|\d{1,2}[.)]\s*)/, "")
    .replace(new RegExp(`\\b(?:(?:is|are|be|been|shall|will)\\s+)*exempt(?:ed)?\\s+from\\s+(?:the\\s+|any\\s+)?(?:pay(?:ment|ing)\\s+(?:of\\s+)?)?(?:the\\s+|any\\s+)?${kind}`, "gi"), " Nil")
    .replace(new RegExp(`\\b(?:need\\s+not|(?:(?:do|does|shall|will|are|is)\\s+)?not\\s+(?:be\\s+)?(?:required|have|need|liable)\\s+to)\\s+pay\\s+(?:the\\s+|any\\s+)?${kind}`, "gi"), " Nil")
    .replace(new RegExp(`\\bno\\s+${kind}|\\bwaived(?:\\s+off)?\\b`, "gi"), " Nil")
    .replace(/\.\s*$/, ""));
  const said = /^\W*(?:nil\b|(?:₹|rs\.?|inr|rupees)\s*[\d,]+(?:\s*\/-)?)/i.exec(row)?.[0].length ?? 0;
  if (said) row = row.slice(0, said) + row.slice(said).replace(/\s*,\s*(?:and\s+)?|\s+and\s+/gi, "/");
  return `Application fee${post ? ` (${post})` : ""}: ${row}`;
}
/** A fee for whoever is left ("Others Rs 700"): a row of the table, though it names no group. */
const THE_REST = /\bothers\b|\b(?:other|remaining)\s+(?:candidates|categories|applicants)\b/i;

function readFees(lines: string[], out: LabelledReading): void {
  const clauses: FeeClause[] = [];
  const namesGroup = (l: string) => groupsIn(l).length > 0;
  const namesGroupAndFee = (l: string) => namesGroup(l) && (EXEMPT.test(l) || amountOf(l) !== null);
  // Another field's label ends the fee block; "- General/OBC: Rs 600" (a group before the colon) does not.
  const nextLabel = (l: string) => { const m = /^[^:]{1,40}:/.exec(l); return !!m && !namesGroup(m[0]); };
  // The clauses a fee table can be made from, each a line of its own so no group moves to the next clause's fee: those
  // of labelled fee lines, and of any other line that says only who pays what ("Women candidates are exempted from
  // payment of fee."). Each must be a plain fee of a named group: "Rs 250" for nobody makes no table.
  const rows = new Map<FeeClause, string>();
  const joined = new Set<FeeClause>();
  let tableable = true;
  let block = false; // just under a fee label: "SC/ST candidates Rs.200/-" on the next line is part of it
  const take = (statement: string, line: string, labelled: boolean, post: string | null) => {
    const read = feeClauses(statement, line);
    clauses.push(...read);
    (out.accounted ??= []).push(line);
    // An "all but" clause is a row when it names an amount ("… except women Rs 500"), which the table reader keeps as said.
    const plain = read.every((c) => (c.fee !== null ? c.groups.length > 0 || THE_REST.test(c.text) : c.except === "all but" && amountOf(c.text) !== null && !EXEMPT.test(c.text)));
    if (labelled && !plain) tableable = false;
    if (!plain || !(labelled || read.every((c) => !beyondFee(c.text)))) return;
    read.forEach((c, i) => {
      // The exception is read with the clause it is an exception to: one line for both.
      if (c.except === "the exception" && rows.has(read[i - 1])) { rows.set(read[i - 1], `${rows.get(read[i - 1])}, ${c.text}`); joined.add(c); }
      else rows.set(c, clauseRow(c.text, post));
    });
  };
  for (const raw of lines) {
    const line = cleanLine(raw);
    const m = FEE_LINE.exec(raw);
    if (m) {
      // The post a fee line is for: "Application Fee (Clerk): …" or "… | Post: Clerk".
      const after = /\|\s*post\s*:\s*([^|]+)/i.exec(m[1]);
      const post = after?.[1] ?? /\bfees?(?:\s+details)?(?:\s+exemption)?\s*\(([^)]{2,120})\)\s*[:：]/i.exec(raw)?.[1] ?? null;
      const statement = after ? m[1].replace(after[0], " ") : m[1];
      if (statement.trim()) take(statement, line, true, post ? cleanLine(post) : null);
      block = true;
    } else if (block && line && line.length <= 240 && namesGroupAndFee(line) && !nextLabel(line)) {
      take(line, line, false, null);
    } else {
      block = false;
      // An exemption written as a sentence of its own: "SC/ST candidates are exempted from payment of fee."
      if (/\bfees?\b/i.test(line) && EXEMPT.test(line) && line.length <= 240) take(line, line, false, null);
    }
  }
  if (clauses.length === 0) return;
  // Every clause ends in a value or is named: `said` holds those that did, and the rest are named at the end.
  const said = new Set<FeeClause>();
  const quoted = new Set<FeeClause>(); // named whole in a reason: nothing more to say of it
  const priced = clauses.filter((c) => c.fee !== null);
  // Fast import: a fee for a group the two fee fields do not hold (women, ex-servicemen …) goes into the job's fee table,
  // category by category, read by the same fee-table reader as an LN Update. Only when that reader reads the clauses
  // cleanly; otherwise it is said, as before. A clause the table does not hold is always said, never taken to be in it.
  const others = priced.filter((x) => x.groups.includes("other"));
  const inTable = new Set<FeeClause>();
  if (tableable && clauses.some((c) => c.groups.includes("other") && (rows.has(c) || joined.has(c)))) {
    const from = [...rows];
    const table = readFeeLines(from.map(([, text], i) => ({ line: i + 1, text })));
    if (table.rows.length && table.problems.length === 0 && table.consumed.length === from.length) {
      for (const c of [...rows.keys(), ...joined]) { inTable.add(c); said.add(c); }
      const outside = clauses.filter((c) => c.groups.length > 0 && !inTable.has(c));
      out.values.push({ fieldPath: "financial.feeTable", value: table.rows.map(({ line: _l, quote: _q, ...row }) => row), quote: from[0][0].line,
        notes: ["fees by category, as the text gives them (including groups the two summary fees cannot hold)"],
        ...(outside.length ? { doubt: `the text also says ${outside.map((c) => `“${c.text}”`).join("; ")}, which is not in these rows — add it before using them` } : {}) });
    }
  }
  for (const c of priced.filter((x) => x.groups.length === 0 && !inTable.has(x))) {
    out.refused.push({ fieldPath: "financial.feeGeneral", reason: `“${c.text}” gives a fee (₹${c.fee}) but names no category: not given to any group — enter it in the editor if the notice means one` });
    said.add(c);
  }
  for (const c of others.filter((x) => !inTable.has(x))) {
    out.refused.push({ fieldPath: "financial.feeSCST", reason: `“${c.text}”: a fee for a group the job's fee fields do not hold (women, ex-servicemen and the like) — kept here, enter it in the editor's notes if it matters` });
    said.add(c);
    quoted.add(c);
  }
  // A clause naming other groups as well ("Women, SC, ST and PwBD candidates are exempted") still states the fee for
  // the groups it names; the others are said above.
  const forGroup = (g: Group) => priced.filter((c) => c.groups.includes(g));
  const all = priced.filter((c) => c.groups.length === 1 && c.groups[0] === "all");
  const pick = (field: string, label: string, named: Group[], also: Group[], doubtIfMissing: Group[]) => {
    const own = [...new Set(named.flatMap(forGroup))];
    const stated = own.length ? own : all;
    if (stated.length === 0) return;
    const fees = [...new Set(stated.map((c) => c.fee!))];
    if (fees.length > 1) {
      out.refused.push({ fieldPath: field, reason: `the text gives ${label} more than one fee (${stated.map((c) => `“${c.text}”`).join("; ")}): the field holds one — enter it in the editor` });
      for (const c of stated) said.add(c);
      return;
    }
    // A group the field also covers, priced differently: the one field cannot say both.
    const beside = also.flatMap(forGroup).filter((c) => !stated.includes(c));
    const differ = beside.filter((c) => c.fee !== fees[0]);
    if (differ.length) {
      out.refused.push({ fieldPath: field, reason: `${label}: “${stated[0].text}” and “${differ[0].text}” differ, and the field holds one fee for them all — enter it in the editor` });
      said.add(stated[0]).add(differ[0]);
      return;
    }
    for (const c of [...stated, ...beside]) said.add(c);
    // A group the field is for that the text does not price: the fee is not widened to it, the item waits for the admin.
    const missing = own.length ? doubtIfMissing.filter((g) => forGroup(g).length === 0) : [];
    const quote = stated[0].line;
    out.values.push({ fieldPath: field, value: fees[0], quote,
      ...(missing.length ? { doubt: `the text gives this fee for ${[...named, ...also].filter((g) => stated.some((c) => c.groups.includes(g))).map((g) => g.toUpperCase()).join("/")}; ${missing.map((g) => g === "pwbd" ? "PwBD" : g.toUpperCase()).join(" and ")} ${missing.length === 1 ? "is" : "are"} not stated, and the field is for ${label} — check before ticking` } : {}),
      ...(/\bgst\b|\btax/i.test(withoutBreakdown(quote)) ? { notes: ["the fee is as written, before the tax the line mentions"] } : {}) });
  };
  pick("financial.feeGeneral", "General / OBC", ["general"], ["obc", "ews"], ["obc"]);
  pick("financial.feeSCST", "SC / ST / PwBD", ["sc", "st"], ["pwbd"], ["sc", "st", "pwbd"]);
  // What is left: a clause no field took (EWS alone, "concession for minorities", "all except women Rs 500"), and words
  // of a clause that was taken which its fee does not say. Named, never dropped.
  const fieldOf = (c: FeeClause) => (c.groups.some((g) => ["sc", "st", "pwbd"].includes(g)) && !c.groups.includes("general") ? "financial.feeSCST" : "financial.feeGeneral");
  for (const c of clauses) {
    if (!said.has(c)) {
      out.refused.push({ fieldPath: fieldOf(c), reason: c.fee === null
        ? `“${c.text}”: about the fee, but no amount or plain exemption could be read from it — enter it in the editor if it matters`
        : `“${c.text}”: this fee is not in the two summary fees (General / OBC, and SC / ST / PwBD) — enter it in the editor` });
      continue;
    }
    const beyond = c.groups.length > 0 && !inTable.has(c) && !quoted.has(c) ? beyondFee(c.text) : "";
    if (beyond) out.refused.push({ fieldPath: fieldOf(c), reason: `“${c.text}”: the words “${beyond}” are not part of any fee offered — check whether they change who pays` });
  }
}

/** The one value two or more lines give for a field, or null (and both are said) when they disagree. */
function single<T>(field: string, label: string, found: Array<{ value: T; quote: string }>, out: LabelledReading): { value: T; quote: string } | null {
  if (found.length === 0) return null;
  const distinct = [...new Map(found.map((f) => [JSON.stringify(f.value), f])).values()];
  if (distinct.length > 1) {
    out.refused.push({ fieldPath: field, reason: `the text gives two different ${label}: ${distinct.slice(0, 3).map((d) => `“${d.quote}”`).join("; ")} — not offered; enter the right one in the editor` });
    return null;
  }
  return found[0];
}

/** What an age line says besides the one age read from it: another age, a group or a condition. Empty when nothing. */
function beyondAge(line: string, value: AgeCriteria): string {
  const rest = line.replace(/^[^:]*?[:：]\s*/, "").replace(/\bas\s+(?:on|of)\b[^;,)]*/gi, " ").replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/g, " ");
  return rest.split(/[;,.()]|\band\b/i).map((p) => p.trim()).filter((p) => {
    const figures = (p.match(/\b\d{1,3}\b/g) ?? []).map(Number).filter((n) => n !== value.min && n !== value.max);
    return figures.length > 0 || /\brelax|\bextend|\bexcept|\bexempt|\bno\s+(?:upper|maximum|age)/i.test(p) || groupsIn(p).some((g) => g !== "all");
  }).join("; ");
}

function readAge(lines: string[], out: LabelledReading): void {
  const found: Array<{ value: AgeCriteria; quote: string; notes: string[] }> = [];
  for (const raw of lines) {
    const m = AGE_LINE.exec(raw);
    if (!m) continue;
    const line = cleanLine(raw);
    const range = /\b(\d{2})\s*(?:-|–|—|to)\s*(\d{2})\s*(?:years?|yrs?)\b/i.exec(line);
    if (RELAXATION_LINE.test(raw)) continue;
    let min = range ? Number(range[1]) : Number(/\b(?:minimum|min\.?|at\s+least)\s*[:\-]?\s*(?:age\s*[:\-]?\s*)?(?:of\s*)?(\d{2})\b/i.exec(line)?.[1] ?? NaN);
    let max = range ? Number(range[2]) : Number(/\b(?:maximum|max\.?|not\s+more\s+than|upper\s+age(?:\s+limit)?(?:\s+of)?|up\s*to|below)\s*[:\-]?\s*(\d{2})\b/i.exec(line)?.[1] ?? NaN);
    // "Maximum Age: 30 years": the label says which bound its one figure is (G3).
    const bound = /^\s*(?:[-*•]\s*)?(maximum|upper|minimum|lower)\s+age/i.exec(raw)?.[1]?.toLowerCase();
    const only = /\b(\d{2})\s*(?:years?|yrs?)\b/i.exec(m[1]);
    if (bound && !range && only && Number.isNaN(bound === "maximum" || bound === "upper" ? max : min)) {
      if (bound === "maximum" || bound === "upper") max = Number(only[1]); else min = Number(only[1]);
    }
    const ok = (n: number) => Number.isInteger(n) && n >= 14 && n <= 70;
    if (!ok(min) && !ok(max)) continue;
    if (ok(min) && ok(max) && min > max) { out.refused.push({ fieldPath: "age", reason: `“${line}”: the minimum age is above the maximum — not offered` }); continue; }
    const value: AgeCriteria = { relaxations: [] };
    if (ok(min)) value.min = min;
    if (ok(max)) value.max = max;
    const dates = parseDatesInText(line);
    if (dates.length === 1 && /\bas\s+(?:on|of)\b/i.test(line)) value.asOf = dates[0];
    const notes: string[] = [];
    if (/relax/i.test(line)) notes.push("the line mentions relaxation; no relaxation is read from it — enter the years by category from the notice");
    if (!value.asOf) notes.push("the line gives no date the age is counted on");
    found.push({ value, quote: line, notes });
    const beyond = beyondAge(line, value);
    if (beyond) out.refused.push({ fieldPath: "age", reason: `“${line}”: only the ${[value.min !== undefined ? `minimum ${value.min}` : "", value.max !== undefined ? `maximum ${value.max}` : ""].filter(Boolean).join(" and ")} is read from this line; it also says “${beyond}” — enter that in the editor` });
  }
  const one = single("age", "age limits", found, out);
  if (!one) {
    for (const raw of lines) if (RELAXATION_LINE.test(raw)) out.refused.push({ fieldPath: "age", reason: `“${cleanLine(raw)}”: an age relaxation, but no age limit was read to put it with — enter it in the editor` });
    return;
  }
  const value: AgeCriteria = { ...one.value, relaxations: [...(one.value.relaxations ?? [])] };
  const notes = [...(found.find((f) => f.quote === one.quote)?.notes ?? [])];
  const evidence: NonNullable<AgeCriteria["evidence"]> = [];
  // Relaxations written "Age Relaxation: 5 years for SC/ST" (G3); in words only, they are said, not guessed.
  for (const raw of lines) {
    const r = RELAXATION_LINE.exec(raw);
    if (!r) continue;
    const line = cleanLine(raw);
    const parts = [...r[1].matchAll(/(\d{1,2})\s*(?:years?|yrs?)\s+(?:for|to)\s+([A-Za-z][A-Za-z/&, ()-]{1,40}?)(?:\s+candidates)?(?=[,;.]|$|\s+and\s+\d)/gi)];
    if (parts.length === 0) { out.refused.push({ fieldPath: "age", reason: `“${line}”: ${/\d/.test(r[1]) ? "the years for each category could not be read" : "the relaxation is given in words only, no years by category"} — enter it in the editor` }); continue; }
    // What the line says besides the "N years for X" parts read ("ex-servicemen as per rules").
    const beyond = cleanLine(parts.reduce((t, p) => t.replace(p[0], " "), r[1])).replace(/^(?:[\s,;.&]|and\b|candidates\b)+|(?:[\s,;.&]|\band|\bcandidates)+$/gi, "");
    if (/[\p{L}\p{N}]{2}/u.test(beyond)) out.refused.push({ fieldPath: "age", reason: `“${line}”: ${parts.length === 1 ? "one relaxation is" : `${parts.length} relaxations are`} read from this line; “${beyond}” is not — enter it in the editor` });
    for (const p of parts) {
      const category = p[2].trim();
      const before = value.relaxations.find((x) => x.category === category);
      if (before && before.years !== Number(p[1])) { out.refused.push({ fieldPath: "age", reason: `“${line}”: ${p[1]} years for ${category}, but the text also gives ${before.years} years: the first is kept — check the notice` }); continue; }
      if (!before) value.relaxations.push({ category, years: Number(p[1]) });
      evidence.push({ about: `relaxation (read by code): ${category}`.slice(0, 120), value: p[1], quote: line });
    }
  }
  // The date the age is counted on, from a sentence that states this age limit "as on" one date (G3).
  if (!value.asOf && value.max !== undefined) {
    const said = lines.map(cleanLine).find((l) => /\bage\b/i.test(l) && /\bas\s+(?:on|of)\b/i.test(l) && new RegExp(`\\b${value.max}\\s*years?\\b`, "i").test(l) && parseDatesInText(l).length === 1 && l.length <= 300);
    if (said) {
      value.asOf = parseDatesInText(said)[0];
      evidence.push({ about: "asOf (read by code)", value: value.asOf, quote: said });
      const at = notes.indexOf("the line gives no date the age is counted on");
      if (at >= 0) notes.splice(at, 1);
    }
  }
  // "Born on or after 1 August 1996": the window as written; said when it does not fit the age limit and its date.
  let doubt: string | undefined;
  const born = lines.map(cleanLine).find((l) => /\bborn\s+on\s+or\s+after\b/i.test(l) && l.length <= 300);
  const bornDate = born ? writtenDate(born.slice(born.search(/\bborn\s+on\s+or\s+after\b/i))) : null;
  if (born && bornDate) {
    value.bornFrom = bornDate;
    evidence.push({ about: "bornFrom (read by code)", value: bornDate, quote: born });
    if (value.max !== undefined && value.asOf) {
      const d = new Date(`${value.asOf}T00:00:00Z`);
      d.setUTCFullYear(d.getUTCFullYear() - value.max - 1);
      d.setUTCDate(d.getUTCDate() + 1);
      const expected = d.toISOString().slice(0, 10);
      if (expected !== bornDate) doubt = `the text says born on or after ${bornDate}, but a maximum of ${value.max} years as on ${value.asOf} means born on or after ${expected} — check the notice`;
    }
  }
  if (evidence.length) value.evidence = [...(value.evidence ?? []), ...evidence];
  out.values.push({ fieldPath: "age", value, quote: one.quote, ...(notes.length ? { notes } : {}), ...(doubt ? { doubt } : {}) });
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** A date written "1 August 1996" or "01.08.1996" (any year: a date of birth), as YYYY-MM-DD. */
function writtenDate(s: string): string | null {
  const pad = (n: number) => String(n).padStart(2, "0");
  const w = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+((?:19|20)\d{2})\b/.exec(s);
  if (w) { const m = MONTHS.findIndex((x) => x.startsWith(w[2].toLowerCase().slice(0, 3))); if (m >= 0 && Number(w[1]) <= 31) return `${w[3]}-${pad(m + 1)}-${pad(Number(w[1]))}`; }
  const n = /\b(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})\b/.exec(s);
  if (n && Number(n[1]) <= 31 && Number(n[2]) <= 12) return `${n[3]}-${pad(Number(n[2]))}-${pad(Number(n[1]))}`;
  return null;
}

function readPay(lines: string[], out: LabelledReading): void {
  const found = lines.flatMap((raw) => {
    const m = PAY_LINE.exec(raw);
    const value = m ? cleanLine(m[1]).replace(/[.;]+$/, "") : "";
    // Fast import C2: a pay line may describe several grades in one line ("E5 Rs 80000-220000; E4 Rs 70000-200000").
    return value && value.length <= 400 && (/\d/.test(value) || /\blevel\b/i.test(value)) ? [{ value, quote: cleanLine(raw) }] : [];
  });
  const one = single("financial.payScale", "pay scales", found, out);
  if (one) out.values.push({ fieldPath: "financial.payScale", value: one.value, quote: one.quote });
}

// ── Fast import C1/C2: details written post by post ──────────────────────────
//
// "Qualification (Manager (Finance)): CA / CMA", "Experience (Manager (Finance)): 12 years …",
// "Pay Scale (Manager (Finance)): E5, Rs 80000-220000": a label scoped to one post, the post in brackets (one level
// of brackets inside it is allowed). "(All posts)" applies to every post. Each line is quoted as written; a post's
// several qualifications may be written on one line, separated by semicolons. Nothing is moved from one post to another.
const SCOPED_LINE = /^\s*(?:[-*•]\s*|\d{1,2}[.)]\s*)?(eligibility(?:\s+criteria)?|(?:minimum|educational|essential|academic)\s+qualifications?|qualifications?|(?:work\s+|minimum\s+|required\s+)?experience|pay\s*scale|pay\s*level|pay|salary|stipend|remuneration)\s*\(((?:[^()]|\([^()]*\))+)\)\s*[:：]\s*(.+)$/i;
type ScopedKind = "qualification" | "experience" | "pay";
interface Scoped { kind: ScopedKind; post: string; value: string; quote: string }
const ALL_POSTS = /^all(?:\s+(?:the\s+)?posts?)?$/i;

export function scopedLines(lines: string[]): Scoped[] {
  return lines.flatMap((raw) => {
    const m = SCOPED_LINE.exec(raw);
    if (!m) return [];
    const label = m[1].toLowerCase();
    const kind: ScopedKind = /experience/.test(label) ? "experience" : /pay|salary|stipend|remuneration/.test(label) ? "pay" : "qualification";
    const value = cleanLine(m[3]).replace(/[.;]+$/, "");
    const post = cleanLine(m[2]);
    return value.length >= 2 && value.length <= 600 && post.length <= 120 ? [{ kind, post, value, quote: cleanLine(raw) }] : [];
  });
}

/** "| Post | Qualification | Experience | Pay |": a table of requirements, one row per post (pipes or tabs). */
export function requirementTable(raw: string[]): Scoped[] {
  const cells = (l: string) => (l.includes("|") ? l.split("|") : l.split("\t")).map((c) => cleanLine(c)).filter((c, i, a) => !(c === "" && (i === 0 || i === a.length - 1)));
  const out: Scoped[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (!/[|\t]/.test(raw[i])) continue;
    const head = cells(raw[i]).map((c) => c.toLowerCase());
    const postCol = head.findIndex((c) => /^(?:name\s+of\s+(?:the\s+)?)?posts?(?:\s+name)?$/.test(c));
    const qualCol = head.findIndex((c) => /qualification|eligibility/.test(c));
    const expCol = head.findIndex((c) => /experience/.test(c));
    const payCol = head.findIndex((c) => /pay|salary|stipend/.test(c));
    if (postCol < 0 || (qualCol < 0 && expCol < 0)) continue;
    let j = i + 1;
    for (; j < raw.length && /[|\t]/.test(raw[j]); j++) {
      const row = cells(raw[j]);
      if (row.every((c) => /^[-:\s]*$/.test(c))) continue; // a markdown rule line
      const post = row[postCol] ?? "";
      if (!post || /^total$/i.test(post)) continue;
      const quote = cleanLine(raw[j]);
      const add = (kind: ScopedKind, col: number) => { const v = col >= 0 ? (row[col] ?? "").replace(/[.;]+$/, "") : ""; if (v && !/^[-–—]$/.test(v)) out.push({ kind, post, value: v, quote }); };
      add("qualification", qualCol);
      add("experience", expCol);
      add("pay", payCol);
    }
    i = j;
  }
  return out;
}

const splitItems = (v: string) => v.split(/\s*;\s+/).map((s) => s.trim()).filter((s) => s.length >= 2);

/** Post-wise eligibility (C1) and pay (C2), when the text writes them post by post. Says which it read. */
function readPostWise(raw: string[], lines: string[], out: LabelledReading): { eligibility: boolean; pay: boolean } {
  const scoped = [...scopedLines(lines), ...requirementTable(raw)];
  const req = scoped.filter((s) => s.kind !== "pay");
  const pays = scoped.filter((s) => s.kind === "pay");
  const common = req.filter((s) => ALL_POSTS.test(s.post));
  const order: string[] = [];
  for (const s of scoped) if (!ALL_POSTS.test(s.post) && !order.includes(s.post)) order.push(s.post);
  const done = { eligibility: false, pay: false };
  if (req.some((s) => !ALL_POSTS.test(s.post))) {
    const posts: CmsRecruitmentPost[] = order.filter((p) => req.some((s) => s.post === p) || common.length > 0).map((post) => {
      const mine = [...common, ...req.filter((s) => s.post === post)];
      const qualification = mine.filter((s) => s.kind === "qualification").flatMap((s) => splitItems(s.value));
      const experience = mine.filter((s) => s.kind === "experience").flatMap((s) => splitItems(s.value));
      const pay = pays.find((s) => s.post === post)?.value;
      return { post, ...(qualification.length ? { qualification } : {}), ...(experience.length ? { experience } : {}), ...(pay ? { payScale: pay } : {}) };
    });
    const missing = posts.filter((p) => !p.qualification?.length).map((p) => `“${p.post}”`);
    out.values.push({ fieldPath: "eligibility", value: posts, quote: req[0].quote,
      notes: [`post by post, as the text lists them (${posts.length} post${posts.length === 1 ? "" : "s"})`, ...(common.length ? ["the “All posts” lines are given to every post"] : [])],
      ...(missing.length ? { doubt: `no qualification was given for ${missing.join(", ")} — check the notice` } : {}) });
    done.eligibility = true;
  }
  if (pays.length) {
    const named = pays.filter((s) => !ALL_POSTS.test(s.post));
    const value = [...pays.filter((s) => ALL_POSTS.test(s.post)).map((s) => s.value), ...named.map((s) => `${s.post}: ${s.value}`)].join("; ");
    if (value.length <= 1000) {
      out.values.push({ fieldPath: "financial.payScale", value, quote: pays[0].quote, notes: [`pay post by post (${named.length} post${named.length === 1 ? "" : "s"}), as the text gives it`] });
      done.pay = true;
    } else out.refused.push({ fieldPath: "financial.payScale", reason: `the post-wise pay is too long to keep in one field (${value.length} characters): shorten it` });
  }
  return done;
}

// ── Fast import C3: the job's listing details ───────────────────────────────
// Only explicit labels ("Listing Qualification:", "Listing Category:", "Listing Location:", "Short Description:"),
// so a notice's own "Location:" or "Category:" lines are never taken for them. Values outside the editor's lists are refused.
const LISTING_QUALIFICATIONS: Array<[RegExp, string]> = [
  [/^(?:10th|matric|ssc|secondary)/i, "10th Pass"], [/^(?:12th|inter(?:mediate)?|hsc|higher\s+secondary)/i, "12th Pass"],
  [/^iti/i, "ITI"], [/^diploma/i, "Diploma"], [/^(?:post\s*-?\s*graduate|pg\b|master)/i, "Post Graduate"], [/^(?:graduate|graduation|degree|bachelor)/i, "Graduate"],
];
const LISTING_CATEGORIES: Array<[RegExp, string]> = [
  [/^(?:government|govt)/i, "government"], [/^ssc\b/i, "ssc"], [/^bank/i, "banking"], [/^rail/i, "railway"], [/^(?:defence|defense|police)/i, "defence"],
  [/^teach/i, "teaching"], [/^(?:state[\s-]*psc|state\s+public\s+service)/i, "state-psc"], [/^(?:court|judicia)/i, "judiciary"], [/^(?:psu|public\s+sector)/i, "psu"],
  [/^(?:universit|college)/i, "university"], [/^(?:research|science)/i, "research"],
];
export const LISTING_LINE = /^\s*(?:[-*•]\s*)?(listing\s+qualification|listing\s+category|listing\s+location|short\s+description)\s*[:：]\s*(.+)$/i;

function readListing(raw: string[], out: LabelledReading): void {
  const value: { qualification?: string; category?: string; state?: string; shortDescription?: string } = {};
  const quotes: string[] = [];
  for (const line of raw) {
    const m = LISTING_LINE.exec(line);
    if (!m) continue;
    (out.accounted ??= []).push(cleanLine(line)); // read, or refused with its words, below
    const label = m[1].toLowerCase().replace(/\s+/g, " ");
    const v = cleanLine(m[2]);
    const slot = label === "listing qualification" ? "qualification" : label === "listing category" ? "category" : label === "listing location" ? "state" : "shortDescription";
    if (value[slot] !== undefined) { out.refused.push({ fieldPath: "classification", reason: `“${cleanLine(line)}”: the text gives this listing detail twice; the first is kept` }); continue; }
    if (label === "listing qualification") {
      const hit = LISTING_QUALIFICATIONS.find(([re]) => re.test(v));
      if (!hit) { out.refused.push({ fieldPath: "classification", reason: `“${cleanLine(line)}”: not one of 10th Pass, 12th Pass, ITI, Diploma, Graduate, Post Graduate` }); continue; }
      value.qualification = hit[1];
    } else if (label === "listing category") {
      const hit = LISTING_CATEGORIES.find(([re]) => re.test(v));
      if (!hit) { out.refused.push({ fieldPath: "classification", reason: `“${cleanLine(line)}”: not one of the listing categories` }); continue; }
      value.category = hit[1];
    } else if (label === "listing location") {
      if (v.length > 80) { out.refused.push({ fieldPath: "classification", reason: `“${cleanLine(line)}”: the location is longer than 80 characters` }); continue; }
      value.state = v;
    } else {
      if (v.length > 300) { out.refused.push({ fieldPath: "classification", reason: `the short description is ${v.length} characters; at most 300 are kept — shorten it` }); continue; }
      value.shortDescription = v;
    }
    quotes.push(cleanLine(line));
  }
  if (quotes.length) out.values.push({ fieldPath: "classification", value, quote: quotes[0], notes: ["listing details, as the text gives them (shown on the jobs list and in search)"] });
}

/** The posts the text names in its post lines ("Post Name: Assistant Manager"). */
export function postsNamed(lines: string[]): string[] {
  return [...new Set(lines.flatMap((raw) => {
    const m = POST_LINE.exec(raw);
    const named = m ? cleanLine(m[1]).replace(/[.;]+$/, "").split(/,|\band\b/i).map((p) => p.trim()) : [];
    return named.filter((p) => p.length <= 120 && /[a-z]{3}/i.test(p));
  }))];
}

// A qualification and the experience written after it: "B.E. (Fire) …; with minimum 2 years experience in fire safety".
const EXPERIENCE_TAIL = /[;,]?\s*(?:with|and|plus)\s+(?:a\s+)?(?:minimum|min\.?|at\s+least)\s+(?:of\s+)?\d+\s*(?:\+\s*)?years?\b.*\bexperience\b.*$/i;
/** A qualification compared as written, but with "National Fire Service College (NFSC)" read as "NFSC" (G3). */
const sameQualification = (s: string) => s.replace(/\b((?:[A-Z][a-z]+\s+){1,6})\(([A-Z]{2,8})\)/g, (all, words: string, acr: string) =>
  (words.trim().split(/\s+/).map((w) => w[0]).join("") === acr ? acr : all)).toLowerCase().replace(/[^a-z0-9]+/g, "");

function readEligibility(lines: string[], out: LabelledReading): void {
  const experience: Array<{ value: string; quote: string }> = [];
  const found = lines.flatMap((raw) => {
    const m = ELIGIBILITY_LINE.exec(raw);
    let value = m ? cleanLine(m[1]).replace(/[;]+$/, "") : "";
    const tail = EXPERIENCE_TAIL.exec(value);
    if (tail) {
      experience.push({ value: tail[0].replace(/^[;,]?\s*(?:with|and|plus)\s+/i, "").replace(/[.;]+$/, "").trim(), quote: cleanLine(raw) });
      value = value.slice(0, tail.index).trim();
    }
    return value.length >= 6 && value.length <= 600 ? [{ value, quote: cleanLine(raw) }] : [];
  });
  for (const raw of lines) {
    const m = EXPERIENCE_LINE.exec(raw);
    const value = m ? cleanLine(m[1]).replace(/[.;]+$/, "") : "";
    if (!m || value.length < 3 || !/\d|\bno\b|\bnot\b|\bfresher/i.test(value)) continue;
    // As long as a qualification may be: alternative pathways are often written out in one line (SBI Fire: 399
    // characters). Longer still: said for the editor, never dropped without a word.
    if (value.length <= 600) experience.push({ value, quote: cleanLine(raw) });
    else out.refused.push({ fieldPath: "eligibility", reason: `the experience line is too long to read (${value.length} characters): enter it under its post in the editor — “${cleanLine(raw).slice(0, 120)}…”` });
  }
  // Two lines that say the same qualification, one abbreviating a name the other spells out, are one.
  const distinct = [...new Map(found.map((f) => [sameQualification(f.value), f])).values()];
  const one = single("eligibility", "eligibility lines", distinct.map((f) => ({ value: sameQualification(f.value), quote: f.quote })), out);
  const chosen = one ? distinct.find((f) => f.quote === one.quote) ?? null : null;
  if (!chosen && found.length > 0) return;
  if (!chosen && experience.length === 0) return;
  // Eligibility is kept post by post: the post is the one the text names, when it names exactly one.
  // "Posts: Clerk, Typist" names two posts: no single one to put the eligibility under.
  const posts = postsNamed(lines);
  const quote = chosen?.quote ?? experience[0].quote;
  if (posts.length !== 1) {
    out.refused.push({ fieldPath: "eligibility", reason: `“${quote}” names no${posts.length > 1 ? " single" : ""} post, and eligibility is kept post by post — enter it under its post in the editor` });
    return;
  }
  const exp = [...new Map(experience.map((e) => [e.value.toLowerCase(), e.value])).values()];
  const notes = [`the post is the one the text names (“${posts[0]}”)`];
  if (found.length > distinct.length) notes.push("two lines give the same qualification (one abbreviates a name the other spells out): one is kept");
  if (exp.length) notes.push(`experience as written: ${exp.map((e) => `“${e}”`).join("; ")}`);
  out.values.push({ fieldPath: "eligibility", quote,
    value: [{ post: posts[0], ...(chosen ? { qualification: [chosen.value] } : {}), ...(exp.length ? { experience: exp } : {}) }] satisfies CmsRecruitmentPost[], notes });
}

function readSelection(lines: string[], out: LabelledReading, stageType: (name: string) => SelectionStageType): void {
  const found = lines.flatMap((raw) => {
    const m = SELECTION_LINE.exec(raw);
    if (!m) return [];
    const parts = m[1].split(/,|;|→|->|\bfollowed\s+by\b|\bthen\b|\band\b(?![^(]*\))/i)
      .map((s) => s.replace(/^\s*(?:a|an|the)\s+/i, "").replace(/[.\s]+$/, "").trim());
    const names = parts.filter((s) => s.length >= 2 && s.length <= 80);
    for (const s of parts) if (s.length > 80 && names.length) out.refused.push({ fieldPath: "selection", reason: `“${s}”: too long to be a stage's name, so it is not in the stages read — enter it in the editor if it matters` });
    return names.length ? [{ value: names, quote: cleanLine(raw) }] : [];
  });
  const one = single("selection", "selection processes", found, out);
  if (one) {
    out.values.push({ fieldPath: "selection", quote: one.quote,
      value: { stages: one.value.map((name, i) => ({ name, order: i + 1, type: stageType(name) })) } satisfies CmsSelectionInformation });
  }
}

function readHowToApply(lines: string[], out: LabelledReading): void {
  for (let i = 0; i < lines.length; i++) {
    const m = HOW_LINE.exec(lines[i]);
    if (!m) continue;
    let steps = m[1].trim() ? m[1].split(/;|\.\s+|,\s*then\b|\bthen\b|,/i) : [];
    let quote = cleanLine(lines[i]);
    if (!m[1].trim()) {
      // The steps on the lines below the label, as a list.
      const list: string[] = [];
      for (let j = i + 1; j < lines.length && /^\s*(?:[-*•]|\d{1,2}[.)])\s+\S/.test(lines[j]); j++) list.push(lines[j].replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, ""));
      steps = list;
      quote = list.length ? cleanLine(lines[i + 1]) : quote;
    }
    const said = steps.map((s) => cleanLine(s).replace(/[.;]+$/, "")).filter((s) => s.length >= 3);
    const clean = said.filter((s) => s.length <= 220).slice(0, 8);
    if (clean.length) {
      out.values.push({ fieldPath: "howToApply", value: clean, quote });
      const rest = said.filter((s) => !clean.includes(s));
      if (rest.length) out.refused.push({ fieldPath: "howToApply", reason: `${clean.length} steps are read; not ${rest.map((s) => `“${s}”`).join("; ")} (at most 8 steps of 220 characters) — add ${rest.length === 1 ? "it" : "them"} in the editor` });
      return;
    }
  }
}

/** What the labelled lines of a pasted text give, each value quoted from its own line. */
export function readLabelledLines(text: string, opts: { stageType: (name: string) => SelectionStageType }): LabelledReading {
  const out: LabelledReading = { values: [], refused: [] };
  const source = text.replace(/\r/g, "").split("\n");
  // Fast import C3: the listing lines are read only as the listing details (below), never as a step, a note or a pair.
  const raw = source.map((l) => (LISTING_LINE.test(l) ? "" : l));
  // G3: a pasted article's table rows, next-line values and fee tables, as labelled lines, each with its own words.
  const pairs = pairsOf(raw);
  const extra = labelledFromPairs(raw, pairs);
  const quoteOf = new Map(extra.map((e) => [cleanLine(e.line), e.quote]));
  // A copied table row ("Post Name<TAB>Assistant Manager - Engineer (Fire)") is read as its pair above, never as a
  // labelled line, whose " - " would split it in the wrong place.
  const all = [...raw.map((l) => (l.includes("\t") ? "" : l)), ...extra.map((e) => e.line)];
  // Fast import (C1–C3): post-wise requirements and pay, and the listing details, read on their own; their lines are
  // kept from the single-value readers below, which would otherwise see "two different" eligibility or pay lines.
  const postWise = readPostWise(raw, all, out);
  readListing(source, out);
  const lines = all.map((l) => (SCOPED_LINE.test(l) || LISTING_LINE.test(l) ? "" : l));
  readFees(lines, out);
  if (!postWise.pay) readPay(lines, out);
  else for (const l of lines) if (PAY_LINE.test(l)) out.refused.push({ fieldPath: "financial.payScale", reason: `“${cleanLine(l)}”: given apart from the post-wise pay lines, which are used — add it to them if it matters` });
  readAge(lines, out);
  if (!postWise.eligibility) readEligibility(lines, out);
  else for (const l of lines) if (ELIGIBILITY_LINE.test(l) || EXPERIENCE_LINE.test(l)) out.refused.push({ fieldPath: "eligibility", reason: `“${cleanLine(l)}”: names no post, while the text gives eligibility post by post — write it as “Qualification (All posts): …” if it applies to every post` });
  readSelection(raw, out, opts.stageType);
  readHowToApply(raw, out);
  // A value read from a written-out line is quoted with the words of the text it came from.
  for (const v of out.values) v.quote = quoteOf.get(v.quote) ?? v.quote;
  const article = readArticle(raw, pairs, postsNamed(lines), opts);
  out.values.push(...article.values);
  out.refused.push(...article.refused);
  return out;
}
