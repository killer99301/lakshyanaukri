// ═══════════════════════════════════════════════════════════
// Discovery: what a lead's own title says (D1, Nov 2026)
// ═══════════════════════════════════════════════════════════
//
// Pure and client-safe, so the inbox and the collector read a title the same way. Three facts, each from the
// title (and the row's own text) only, never from a neighbouring row and never guessed:
//   • updateKind: what an update announces. Each kind has its own words; a "Last Date" label alone, an
//     "Extension Officer" post or a correction form is not a date extension.
//   • nonRecruitment: an eligibility exam, a university's own academic notice, or an admission test. These
//     recruit no one; they are kept as found and said to be no recruitment.
//   • deadline: whether the last date the listing prints has passed, today in India. Only for a recruitment's
//     applications or an application window (correction, documents, reopened, extended); never for an admit card
//     or a result, whose row still shows the old application date. No printed date: UNKNOWN, said as such.

import { isEligibilityExam } from "@/lib/cms/discovery/eligibility-exam";
import { labelledLastDate, todayInIndia } from "@/lib/cms/discovery/dates";

export type UpdateKind =
  | "ADMIT_CARD" | "EXAM_CITY" | "ANSWER_KEY" | "RESULT" | "CUT_OFF_MERIT" | "SHORTLIST"
  | "APPLICATION_REOPENED" | "CORRECTION_WINDOW" | "DOCUMENT_UPLOAD" | "DATE_EXTENSION"
  | "POSTPONED" | "CANCELLED" | "EXAM_DATE" | "CORRIGENDUM" | "OTHER";

export const UPDATE_KIND_LABEL: Record<UpdateKind, string> = {
  ADMIT_CARD: "Admit card", EXAM_CITY: "Exam city", ANSWER_KEY: "Answer key", RESULT: "Result",
  CUT_OFF_MERIT: "Cut-off or merit list", SHORTLIST: "Shortlist or screening",
  APPLICATION_REOPENED: "Applications reopened", CORRECTION_WINDOW: "Correction window", DOCUMENT_UPLOAD: "Document upload",
  DATE_EXTENSION: "Date extended", POSTPONED: "Postponed or rescheduled", CANCELLED: "Cancelled", EXAM_DATE: "Exam date",
  CORRIGENDUM: "Corrigendum", OTHER: "Update",
};

// A date extension says so: "Last Date Extended", "Date Extended", "extended till 20/11", "Extension of last date",
// "Registration Extended". Not "Extension Officer", not a bare "Last Date : …" label.
const DATE_EXTENSION = new RegExp([
  String.raw`\b(?:last|closing|application|registration|submission|apply|fee\s+payment)\s+dates?\s+(?:is\s+|has\s+been\s+|now\s+)?(?:extended|extend)\b`,
  String.raw`\bdates?\s+(?:is\s+|has\s+been\s+)?extended\b`,
  String.raw`\bextended\s+(?:till|upto|up\s+to|until|to)\b`,
  String.raw`\b(?:date|deadline|application|registration|form)s?\s+extension\b`,
  String.raw`\bextension\s+(?:of|in)\s+(?:the\s+)?(?:last\s+|closing\s+)?(?:date|deadline|application|registration|time)`,
  String.raw`\b(?:registration|application|online\s+form|form|apply\s+online|deadline)s?\s+(?:date\s+)?extended\b`,
].join("|"), "i");

// The most specific first: an admit card row that still shows "Last Date" is an admit card.
const KINDS: Array<[UpdateKind, RegExp]> = [
  ["ADMIT_CARD", /\badmit\s*card\b|\bhall\s*ticket\b|\bcall\s+letter\b/i],
  ["EXAM_CITY", /\bexam\s+city\b|\bcity\s+(?:intimation|slip|detail)/i],
  ["ANSWER_KEY", /\banswer\s+key\b|\bresponse\s+sheet\b/i],
  ["CUT_OFF_MERIT", /\bcut\s*-?\s*off\b|\bmerit\s+list\b/i],
  ["RESULT", /\bresults?\b|\bscore\s*card\b|\bmarks\s+(?:out|released|declared)\b|\bfinal\s+selection\b|\bselection\s+list\b/i],
  ["SHORTLIST", /\bscreening\s+status\b|\bshort\s*-?\s*list(?:ed)?\b|\beligible\s+candidates?\s+list\b/i],
  ["APPLICATION_REOPENED", /\bre[\s-]?open(?:ed|s)?\b/i],
  ["CORRECTION_WINDOW", /\bcorrection\s*(?:\/\s*edit|window|form|link)\b|\bonline\s+correction\b|\bedit\s+form\b|\bmodification\s+(?:window|link)\b/i],
  ["DOCUMENT_UPLOAD", /\bdocuments?\s+uploads?\b|\bupload\s+(?:of\s+)?documents?\b/i],
  ["DATE_EXTENSION", DATE_EXTENSION],
  ["CANCELLED", /\bcancell?ed\b|\bcancellation\b/i],
  ["POSTPONED", /\bpostpone(?:d|ment)?\b|\breschedul/i],
  ["EXAM_DATE", /\bexam(?:ination)?\s+(?:date|schedule|calendar)s?\b|\binterview\s+(?:date|schedule)\b|\btime\s*-?\s*table\b|\bdate\s*sheet\b/i],
  ["CORRIGENDUM", /\bcorrigendum\b|\baddendum\b|\bamendment\b|\brevised\s+(?:notification|notice|advertisement|vacanc)/i],
];

/** What an update's title announces; OTHER when its words name none of these (never guessed). */
export function updateKind(title: string): UpdateKind {
  const t = title.replace(/\s+/g, " ");
  for (const [kind, re] of KINDS) if (re.test(t)) return kind;
  return "OTHER";
}

// ── Not a recruitment ──
export type NonRecruitment = "ELIGIBILITY_EXAM" | "ACADEMIC" | "ADMISSION" | "COURSE_EXAM" | "SCHOLARSHIP";
export const NON_RECRUITMENT_LABEL: Record<NonRecruitment, string> = {
  ELIGIBILITY_EXAM: "Eligibility exam — not a recruitment",
  ACADEMIC: "University exam or result for students — not a recruitment",
  COURSE_EXAM: "Course or certificate exam — not a recruitment",
  ADMISSION: "Admission or entrance test — not a recruitment",
  SCHOLARSHIP: "Scholarship — not a recruitment",
};

// Words of a recruitment: any of them keeps a title a recruitment ("Andhra University Recruitment", "University
// Assistant Professor Result").
const RECRUIT = /\brecruit|\bvacanc|\bposts?\b(?![\s-]*(?:matric|graduat\w*|doctoral|basic)\b)|\bbharti\b|\bapprentice|\bprofessor|\blecturer|\bofficer|\bassistant\b|\bclerk|\bstaff\b|\bteacher|\bconstable|\bengineer|\bnurse|\bfaculty|\bmanager|\bexecutive\b|\btrainee|\bfellow\b|\bscientist|\bconsultant|\bwalk[\s-]?in\b|\bnon[\s-]teaching\b|\bteaching\s+post|\boperator\b|\bdriver\b|\bguard\b|\bpeon\b|\bsupervisor\b|\bsteno|\btechnician\b|\battendant\b/i;
// A university's own students' notices: their courses, semesters and timetables.
const COURSE = /\b(?:b\.?\s?com|m\.?\s?com|b\.?\s?sc|m\.?\s?sc|b\.?\s?a|m\.?\s?a|b\.?\s?f\.?\s?a|bba|mba|bca|mca|b\.?\s?tech|m\.?\s?tech|b\.?\s?ed|m\.?\s?ed|llb|llm|mbbs|bds|b\.?\s?pharm|m\.?\s?pharm|ug|pg|ph\.?\s?d)\b/i;
const STUDENT_NOTICE = /\bsemester\b|\bsem\b|\btime\s*-?\s*table\b|\bdate\s*sheet\b|\brevaluation\b|\bre-?evaluation\b|\bmarks?\s*sheet\b|\brepeater\b|\b(?:1st|2nd|3rd|[4-9]th)\s+year\b|\bexam\s+form\b/i;
const ACADEMIC_BODY = (t: string) => /\buniversit|\bvishwavidyalaya|\bvidyapeeth|\bcollege\b|\.ac\.in\b/i.test(t) || /\b[A-Z]{1,6}U\b/.test(t);
// A course's own certificate exam (NIELIT CCC, O Level): it certifies a skill and recruits no one. Checked only after
// the recruitment words, so "Junior Assistant Online Form (CCC required)" stays a recruitment.
const COURSE_EXAM = /\bNIELIT\b.*\b(?:CCC|[OABC][\s-]Level)\b|\bCCC\s+(?:exam|result|admit|certificate|registration)\b|\bcourse\s+on\s+computer\s+concepts\b|\b[OAB][\s-]Level\s+(?:exam|result|admit|registration)\b|\bcertificate\s+course\b/i;
const ADMISSION = /\badmissions?\b|\bentrance\s+(?:exam|test)\b|\bcounsell?ing\b|\bNEET\b|\bJEE\b|\bCUET\b|\bolympiad\b/i;
// A scholarship (C4): money for students, which recruits no one. Checked after the recruitment words, so a post in a
// scholarship office ("Scholarship Section Assistant Recruitment") stays a recruitment.
const SCHOLARSHIP = /\bscholarships?\b/i;

/** Why a lead recruits no one, or null when it may be a recruitment. */
export function nonRecruitment(title: string): NonRecruitment | null {
  if (isEligibilityExam(title)) return "ELIGIBILITY_EXAM";
  if (RECRUIT.test(title)) return null;
  if (SCHOLARSHIP.test(title)) return "SCHOLARSHIP";
  if (ADMISSION.test(title)) return "ADMISSION";
  if (COURSE_EXAM.test(title)) return "COURSE_EXAM";
  if (ACADEMIC_BODY(title) && (COURSE.test(title) || STUDENT_NOTICE.test(title))) return "ACADEMIC";
  return null;
}

// ── Last date ──
export type Deadline = "OPEN" | "LAST_DATE_PASSED" | "UNKNOWN" | "NOT_APPLICABLE";
export interface DeadlineFact { state: Deadline; lastDate?: string; why: string; /** The day (India) of the portal check the date comes from. */ asOf?: string }

/**
 * A lead's deadline from its own title and its sources' own row dates (C2). A source whose link stood for several
 * rows that disagree or do not all print a date lends nothing, not even the date in the title first seen for it,
 * which may be another announcement's (borrowing fix, 22 Nov 2026). The lead's own title is its own row's.
 * The latest scan is authoritative (28 Nov 2026): titles are refreshed on every sighting, a row that no longer prints
 * a date gives none (the old one is history only), and only sources the latest portal check listed are used. A lead
 * no portal lists any more gives no date at all.
 */
export function leadDeadline(lead: { kind: "NEW" | "UPDATE"; title: string; sources: Array<{ titleSeen: string; rowLastDate?: string | null; rowDateConflict?: string[]; rowDateAmbiguous?: string[]; current?: boolean; lastSeenAt?: string }> }, today?: string): DeadlineFact {
  const current = lead.sources.filter((s) => s.current !== false);
  if (lead.sources.length > 0 && current.length === 0) return { state: "UNKNOWN", why: "no portal listed it at the latest check, so no last date is used" };
  const lends = current.filter((s) => !s.rowDateConflict && !s.rowDateAmbiguous);
  const fact = deadlineOf(lead.kind, [lead.title, ...lends.map((s) => s.titleSeen)], today, lends.map((s) => s.rowLastDate));
  const seen = current.map((s) => s.lastSeenAt).filter((t): t is string => !!t).sort();
  const asOf = seen.length ? todayInIndia(Date.parse(seen[seen.length - 1])) : undefined;
  return asOf && fact.lastDate ? { ...fact, asOf } : fact;
}

/** Update kinds whose row's "Last Date" is the window the update is about. */
const WINDOW_KINDS = new Set<UpdateKind>(["APPLICATION_REOPENED", "CORRECTION_WINDOW", "DOCUMENT_UPLOAD", "DATE_EXTENSION"]);

/**
 * Whether the last date a listing row prints has passed (today in India). `texts` are the lead's own titles as each
 * portal showed them; `rowDates` the "Last Date" each source's own row printed after its link (C2, marked when
 * stored). The latest date printed wins, since one portal may show an extension the other has not yet.
 */
export function deadlineOf(kind: "NEW" | "UPDATE", texts: string[], today = todayInIndia(), rowDates: Array<string | null | undefined> = []): DeadlineFact {
  if (kind === "UPDATE") {
    const k = updateKind(texts[0] ?? "");
    if (!WINDOW_KINDS.has(k)) return { state: "NOT_APPLICABLE", why: `${UPDATE_KIND_LABEL[k].toLowerCase()}: no application window` };
  }
  const dates = [...texts.map((t) => labelledLastDate(t)), ...rowDates].filter((d): d is string => !!d).sort();
  const last = dates[dates.length - 1];
  if (!last) return { state: "UNKNOWN", why: "no last date was printed with it" };
  return last < today
    ? { state: "LAST_DATE_PASSED", lastDate: last, why: `the last date it shows (${last}) has passed; check for an extension before dismissing it` }
    : { state: "OPEN", lastDate: last, why: `the last date it shows is ${last}` };
}
