// ═══════════════════════════════════════════════════════════
// "Needs attention": what on a live job is due, overdue or going stale
// ═══════════════════════════════════════════════════════════
//
// Pure. Works only from what is on the record and today's date: closing
// dates, stage dates, stage status and which links exist. It never looks at
// an outside site, and it never changes a record. Every item is a prompt for
// the admin to go and check the official source.
//
// Only jobs the public can see are considered: a record that has been
// published at least once and is not archived. Never-published drafts are
// left out (they include old test records that must stay unpublished).
//
// Four groups, most pressing first (owner, 25 Dec 2026):
//   Critical      applications close today or tomorrow; an exam within 3 days without an admit card link
//   High          other near exams and closing dates, with the admit card and the city slip asked for separately;
//                 saved changes the public cannot see
//   Monitoring    a near date the official notice itself calls tentative: said once, nothing to confirm
//   Housekeeping  a date that has passed and awaits an official word, and records to look at when free

import { lastDayOf } from "@/lib/lifecycle";
import type { CmsRecruitmentLink, RecruitmentRecord } from "@/types/recruitment-record";
import type { ExamStage } from "@/types";
import { formatDate } from "@/lib/utils";
import { isSelectionStage } from "@/lib/exam-stage-kind";
import { isUnclearDocument, purposeOfLink } from "@/lib/link-purpose";

export type AttentionLevel = "NOW" | "SOON" | "WATCH" | "CHECK";

/** The groups the admin sees, in order. */
export const ATTENTION_GROUPS: ReadonlyArray<{ level: AttentionLevel; label: string }> = [
  { level: "NOW", label: "Critical" },
  { level: "SOON", label: "High" },
  { level: "WATCH", label: "Monitoring" },
  { level: "CHECK", label: "Housekeeping" },
];

/** Critical or High: something a candidate could lose by today's date. */
export const isPressing = (item: Pick<AttentionItem, "level">): boolean => item.level === "NOW" || item.level === "SOON";

export interface AttentionItem {
  level: AttentionLevel;
  /** Stable key for the rule, for tests and for telling items apart. */
  code:
    | "EDITS_NOT_LIVE" | "CLOSES_SOON" | "CLOSED_NO_NEXT_STAGE" | "EXAM_NEAR_NO_ADMIT_CARD" | "EXAM_NEAR_NO_CITY_SLIP" | "STAGE_DATE_PASSED"
    | "TENTATIVE_DATE_NEAR" | "POSTPONED_NO_DATE" | "RESULT_MAY_BE_OUT" | "RESULT_DATE_PASSED" | "NOT_LOOKED_AT"
    // The Apply Online link the official notice says will be released later, until a verified link is on the public page (revision 3).
    | "APPLY_LINK_PENDING";
  message: string;
}

export interface JobAttention {
  id: string;
  slug: string;
  title: string;
  organizationName: string;
  items: AttentionItem[];
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const dayNumber = (iso: string | null | undefined): number | null => {
  const m = iso ? ISO_DAY.exec(iso) : null;
  return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : null;
};

/** Today's calendar date in India, as "YYYY-MM-DD". */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** The Indian calendar day of a saved moment: a save at 1 a.m. in India is today's, though it is still yesterday in UTC. */
const savedDay = (at: string): number | null => {
  const t = Date.parse(at);
  return dayNumber(Number.isNaN(t) ? at : todayInIndia(new Date(t)));
};

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
const ago = (n: number) => (n === 1 ? "yesterday" : `${n} days ago`);

export const LEVEL_ORDER: Record<AttentionLevel, number> = { NOW: 0, SOON: 1, WATCH: 2, CHECK: 3 };
const OPEN_STAGE = new Set(["NOT_DECLARED", "SCHEDULED", "ADMIT_CARD_OUT"]);

/** "27 Oct to 21 Nov 2026", "11 to 14 Jan 2027", "28 Dec 2026 to 3 Jan 2027". */
function period(first: string, last: string): string {
  const [d, m, y] = formatDate(first).split(" ");
  const [, lm, ly] = formatDate(last).split(" ");
  return `${y !== ly ? `${d} ${m} ${y}` : m !== lm ? `${d} ${m}` : d} to ${formatDate(last)}`;
}

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*";
/** Display text that names more than one day: "22–23 Aug 2026", "23 Nov 2026 & 25 Nov 2026". */
const SEVERAL_DAYS = new RegExp(`\\d\\s*(?:–|-|to|&|and)\\s*\\d{1,2}\\s+${MONTH}|\\b${MONTH}\\b.*\\b${MONTH}\\b`);

/**
 * A dated stage in words, always with its whole period, and how long ago it was. The count runs from the last day;
 * where the record names several days only in its display text, the last day is not known, so it says "began".
 */
function stageDates(stage: ExamStage, today: number): { when: string; starts: string; past: string } {
  const first = dayNumber(stage.dateIso)!;
  const lastIso = lastDayOf(stage);
  const last = dayNumber(lastIso) ?? first;
  const shown = stage.dateDisplay?.trim() ?? "";
  const [when, verb] = last > first ? [period(stage.dateIso!, lastIso), "ended "]
    : SEVERAL_DAYS.test(shown) ? [shown, "began "]
    : [formatDate(stage.dateIso!), ""];
  return { when, starts: `${verb ? "starts" : "is"} ${inDays(first - today)}`, past: `${when} (${verb}${ago(today - last)})` };
}

const SAYS_CITY = /\bcity[\s_-]*(?:intimation|slip|details?)|\b(?:exam(?:ination)?|test)[\s_-]*city\b/i;
const SAYS_CARD = /admit|call[\s_-]*letter|hall[\s_-]*ticket|admission[\s_-]*certificate/i;

/**
 * An exam city slip, which is not an admit card. There is no link type for it, so it is saved as an exam notice, as
 * "other" or as an admit card; its address or its label says which it is. One naming both is left as its type says.
 * What the public page calls "Exam city" (link-purpose.ts) is one here too, so "exam city, not the admit card" never
 * counts as the admit card.
 */
function isCitySlip(link: Pick<CmsRecruitmentLink, "type" | "label" | "url">): boolean {
  if (link.type !== "ADMIT_CARD" && link.type !== "EXAM_NOTICE" && link.type !== "OTHER") return false;
  if (purposeOfLink(link) === "EXAM_CITY") return true;
  return [link.url.replace(/%20|\+/g, " "), link.label].some((text) => SAYS_CITY.test(text) && !SAYS_CARD.test(text));
}

/** Interviews, document checks and physical tests have no exam city slip. */
const mayHaveCitySlip = (stage: ExamStage): boolean =>
  isSelectionStage(stage) && !/interview|personality|verification|walk[\s-]*in|medical|physical|viva/i.test(stage.name);

export function isLive(record: RecruitmentRecord): boolean {
  return Boolean(record.publishedAt) && record.draftState !== "ARCHIVED";
}

export function attentionFor(record: RecruitmentRecord, todayIso: string): AttentionItem[] {
  const today = dayNumber(todayIso);
  if (today == null || !isLive(record)) return [];
  const items: AttentionItem[] = [];
  const add = (level: AttentionLevel, code: AttentionItem["code"], message: string) => items.push({ level, code, message });

  const stages: ExamStage[] = [...(record.examStages ?? [])].sort((a, b) => a.order - b.order);
  // A link whose label or address says it is something else is not on the public page, so it does not count here.
  const hasLink = (type: string) => record.links.some((l) => l.type === type && !isUnclearDocument(l));
  const hiddenLink = (type: string) => (record.links.some((l) => l.type === type && isUnclearDocument(l)) ? " One is saved but not shown to the public: its label and its address name different things." : "");
  const hasCitySlip = record.links.some(isCitySlip);
  const hasAdmitCard = record.links.some((l) => l.type === "ADMIT_CARD" && !isCitySlip(l) && !isUnclearDocument(l));
  const updated = savedDay(record.updatedAt);

  // Saved changes the public cannot see yet.
  if (record.draftState !== "PUBLISHED" && updated != null && today - updated >= 1) {
    add("SOON", "EDITS_NOT_LIVE", `Changes saved ${ago(today - updated)} are not published. The public still sees the older version.`);
  }

  // The application window.
  const closeIso = record.dates.applicationCloseDate?.value ?? null;
  const close = dayNumber(closeIso);
  const stageAhead = stages.some((s) => {
    const d = dayNumber(lastDayOf(s) || undefined);
    return (d != null && d >= today) || s.status === "ADMIT_CARD_OUT" || (s.status === "SCHEDULED" && d == null && Boolean(s.dateDisplay));
  });
  const legacyAhead = [record.dates.examDate, record.dates.prelimsDate, record.dates.mainsDate, record.dates.interviewDate]
    .some((f) => { const d = dayNumber(f?.value); return d != null && d >= today; });
  // A stage the record already says something about: dated, or past "not declared".
  const anyStageKnown = stages.some((s) => Boolean(s.dateIso) || Boolean(s.dateDisplay) || s.status !== "NOT_DECLARED");
  const anyLegacyDate = [record.dates.examDate, record.dates.prelimsDate, record.dates.mainsDate, record.dates.interviewDate]
    .some((f) => dayNumber(f?.value) != null);

  if (close != null && close >= today && close - today <= 3) {
    add(close - today <= 1 ? "NOW" : "SOON", "CLOSES_SOON", `Applications close ${inDays(close - today)} (${formatDate(closeIso!)}). Check the official site for an extension.`);
  }
  if (close != null && close < today && !anyStageKnown && !anyLegacyDate) {
    add("CHECK", "CLOSED_NO_NEXT_STAGE", `Applications closed on ${formatDate(closeIso!)} and no exam or next stage is dated yet. Add it when it is announced.`);
  }

  // Each stage, by its own date and status.
  let lastConducted: { stage: ExamStage; last: number } | null = null;
  for (const stage of stages) {
    const d = dayNumber(stage.dateIso);

    if (stage.status === "POSTPONED" && (d == null || d < today)) {
      add("CHECK", "POSTPONED_NO_DATE", `${stage.name} is marked postponed with no new date. Watch for the revised schedule.`);
      continue;
    }
    if (d == null) continue;

    // A stage running over several days is overdue only after its last day (SAIL's walk-in, Nov 2026).
    const last = dayNumber(lastDayOf(stage) || undefined) ?? d;
    const { when, starts, past } = stageDates(stage, today);
    if (OPEN_STAGE.has(stage.status) && last < today) {
      // Never assumed held: only an official source can say what happened to it.
      add("CHECK", "STAGE_DATE_PASSED", `${stage.name} was dated ${past}. Find the official notice or result that says what happened, and update the stage from that source. Until then, leave it as it is.`);
      continue;
    }
    // Under way now (its window has started and not ended): nothing to chase until its last day has passed.
    if (OPEN_STAGE.has(stage.status) && d < today && last >= today) continue;
    if (OPEN_STAGE.has(stage.status) && d >= today) {
      const away = d - today;
      const tentative = stage.certainty === "TENTATIVE";
      // "Admit card released" beside a city slip link and no admit card link: it was the slip that came out.
      const cardMissing = !hasAdmitCard && (stage.status !== "ADMIT_CARD_OUT" || hasCitySlip);
      // A date the notice calls tentative is only watched, until it is 3 days away or a city slip shows the exam is on.
      if (tentative && away <= 21 && !(cardMissing && (away <= 3 || (hasCitySlip && away <= 14)))) {
        add("WATCH", "TENTATIVE_DATE_NEAR", `${stage.name} ${starts} (${when}). Official notice says tentative.${cardMissing && away <= 14 ? " No admit card link yet." : ""}`);
      } else if (cardMissing && away <= 14) {
        // Critical is for exams and other selection stages, not for a result or a training date.
        const level = away <= 3 && isSelectionStage(stage) ? "NOW" : "SOON";
        const what = `${stage.name} ${starts} (${when}${tentative ? "; official notice says tentative" : ""})`;
        add(level, "EXAM_NEAR_NO_ADMIT_CARD", (hasCitySlip
          ? `${what}. The city slip link is there, but there is no admit card link. Check whether the admit card is out.`
          : `${what} and there is no admit card link. Check whether the admit card is out.`) + hiddenLink("ADMIT_CARD"));
        // The city slip comes first and matters only until the admit card is due, so it is never critical.
        if (!hasCitySlip && away > 3 && mayHaveCitySlip(stage)) {
          add("SOON", "EXAM_NEAR_NO_CITY_SLIP", `${stage.name}: no exam city slip link either. Check whether the slip is out; not every exam has one.`);
        }
      }
    }
    if (stage.status === "CONDUCTED") lastConducted = { stage, last };
    if (stage.status === "RESULT_DECLARED") lastConducted = null;
  }

  // An exam held a while ago with no result recorded after it.
  if (lastConducted && today - lastConducted.last >= 30 && !stageAhead) {
    add("CHECK", "RESULT_MAY_BE_OUT", `${lastConducted.stage.name} was held ${stageDates(lastConducted.stage, today).past} and no result is recorded. Check whether the result or answer key is out.`);
  }

  const resultIso = record.dates.resultDate?.value ?? null;
  const result = dayNumber(resultIso);
  if (result != null && result <= today && !hasLink("RESULT") && !stages.some((s) => s.status === "RESULT_DECLARED")) {
    add("CHECK", "RESULT_DATE_PASSED", `The result was dated ${formatDate(resultIso!)} and there is no result link. Check whether it is out.${hiddenLink("RESULT")}`);
  }

  // Still running, but nobody has touched it for three weeks.
  const stillRunning = (close != null && close >= today) || stageAhead || legacyAhead;
  if (stillRunning && items.length === 0 && updated != null && today - updated >= 21) {
    add("CHECK", "NOT_LOOKED_AT", `Not updated for ${days(today - updated)}. Look at the official site for a corrigendum or a date change.`);
  }

  return items.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}

/** Every live job with something to look at, most pressing first. */
export function buildAttentionList(records: RecruitmentRecord[], todayIso: string): JobAttention[] {
  const out: JobAttention[] = [];
  for (const record of records) {
    const items = attentionFor(record, todayIso);
    if (items.length === 0) continue;
    out.push({
      id: record.id,
      slug: record.slug,
      title: record.identity.shortTitle?.value || record.identity.title.value || record.slug,
      organizationName: record.identity.organizationName,
      items,
    });
  }
  return out.sort((a, b) => LEVEL_ORDER[a.items[0].level] - LEVEL_ORDER[b.items[0].level] || a.title.localeCompare(b.title));
}

export interface AttentionGroup { level: AttentionLevel; label: string; jobs: JobAttention[] }

/** A date that has passed comes before the routine housekeeping (no next stage yet, not updated lately). */
const datePassed = (job: JobAttention) => job.items.some((i) => i.code === "STAGE_DATE_PASSED" || i.code === "RESULT_DATE_PASSED");

/** The list by group, in order; a job with items in two groups is in both, each time with only that group's items. */
export function groupAttention(list: JobAttention[]): AttentionGroup[] {
  return ATTENTION_GROUPS
    .map(({ level, label }) => ({
      level,
      label,
      jobs: list.map((job) => ({ ...job, items: job.items.filter((i) => i.level === level) })).filter((job) => job.items.length > 0)
        .sort((a, b) => Number(datePassed(b)) - Number(datePassed(a))),
    }))
    .filter((group) => group.jobs.length > 0);
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The morning message. Critical and High items are written out; Monitoring
 * and Housekeeping are only counted, so a quiet day reads as quiet.
 */
export function buildAttentionDigest(list: JobAttention[], todayIso: string, liveCount: number, adminUrl: string): string {
  const lines: string[] = [`<b>LakshyaNaukri — ${formatDate(todayIso)}</b>`];
  const pressing = list.map((job) => ({ job, items: job.items.filter(isPressing) })).filter((x) => x.items.length > 0);
  const checkCount = list.reduce((n, job) => n + job.items.filter((i) => !isPressing(i)).length, 0);

  if (pressing.length === 0) {
    lines.push("", `Nothing pressing today across ${liveCount} live job${liveCount === 1 ? "" : "s"}.`);
  } else {
    for (const { job, items } of pressing.slice(0, 15)) {
      lines.push("", `<b>${escapeHtml(job.title)}</b>`);
      for (const item of items) lines.push(`${item.level === "NOW" ? "🔴" : "🟡"} ${escapeHtml(item.message)}`);
    }
    if (pressing.length > 15) lines.push("", `…and ${pressing.length - 15} more jobs in the admin.`);
  }
  if (checkCount > 0) lines.push("", `${checkCount} more to check when free.`);
  lines.push("", `${adminUrl}/admin/cms`);
  return lines.join("\n");
}
