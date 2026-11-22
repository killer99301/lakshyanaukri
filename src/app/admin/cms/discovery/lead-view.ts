// New Jobs Found (N3): how a lead is described in the inbox. Pure and client-safe.
//
// A lead is research. Its label says what the collector worked out about it,
// never that it is official or verified; anything uncertain is said, not hidden.

import type { Lead } from "@/lib/cms/discovery/repository";
import { usableNotice } from "@/lib/cms/discovery/notice";
import { leadDeadline, nonRecruitment, NON_RECRUITMENT_LABEL, updateKind, UPDATE_KIND_LABEL, type DeadlineFact } from "@/lib/cms/discovery/lead-facts";

export type Tone = "green" | "amber" | "red" | "muted" | "accent";

/** A link from a lead, only when it is a plain web address; anything else is shown as text. */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch { return null; }
}

/** CMS organisations a title fits equally, as "Name (id) or Name (id)" (C1). */
export function unclearList(orgs: Array<{ id: string; name: string }>): string {
  return orgs.map((o) => (o.name && o.name !== o.id ? `${o.name} (${o.id})` : o.id)).join(" or ");
}

export function classify(lead: Lead): { label: string; tone: Tone } {
  // A standalone eligibility exam (G1), a university's own students' notice or an admission test (D1): kept as
  // found, with its sources, and said to be no recruitment.
  const not = nonRecruitment(lead.title);
  if (not === "ELIGIBILITY_EXAM") return { label: lead.kind === "UPDATE" ? "Eligibility exam update — not a recruitment" : "Eligibility exam — not a recruitment", tone: "muted" };
  if (not) return { label: NON_RECRUITMENT_LABEL[not], tone: "muted" };
  if (lead.kind === "UPDATE") return { label: lead.match.recruitmentId && lead.match.kind !== "POSSIBLE" ? "Update of a CMS job" : "Possible update", tone: "amber" };
  switch (lead.match.kind) {
    case "DUPLICATE": return { label: "Duplicate of a CMS job", tone: "muted" };
    case "STRONG": return { label: "Strong match to a CMS job", tone: "accent" };
    case "POSSIBLE": return { label: "Possible match — choose the job", tone: "amber" };
    case "UNRESOLVED": return { label: lead.organizationUnclear?.length ? "New job · organisation unclear" : lead.organizationName ? "New job · organisation not in the CMS" : "New job · organisation not recognised", tone: "amber" };
    default: return { label: "New job", tone: "green" };
  }
}

/** What needs the admin's eye on this lead. */
export function attention(lead: Lead): string[] {
  const out: string[] = [];
  const not = nonRecruitment(lead.title);
  if (not === "ELIGIBILITY_EXAM") out.push("A standalone eligibility exam (such as UGC NET, CTET, a TET or SET, GATE): it qualifies candidates and recruits no one. Kept here as found; dismiss it if it is not wanted.");
  else if (not === "ACADEMIC") out.push("A university's own exam, timetable or result for its students: it recruits no one. Kept here as found; dismiss it if it is not wanted.");
  else if (not === "ADMISSION") out.push("An admission or entrance test: it recruits no one. Kept here as found; dismiss it if it is not wanted.");
  else if (not === "SCHOLARSHIP") out.push("A scholarship for students: it recruits no one. Kept here as found; dismiss it if it is not wanted.");
  else if (not === "COURSE_EXAM") out.push("A course's own certificate exam (such as NIELIT CCC or O Level): it recruits no one. Kept here as found; dismiss it if it is not wanted.");
  // A body named by name only has no ID here: the title says who it is, the CMS has no such organisation yet. A body
  // the CMS holds under several IDs is said to be unclear, with all of them, and none is chosen (C1).
  if (!lead.organizationId && lead.organizationUnclear?.length) out.push(`The title fits ${lead.organizationUnclear.length} CMS organisations equally (${unclearList(lead.organizationUnclear)}): none was chosen. Check who is recruiting and choose the organisation in Smart intake.`);
  else if (!lead.organizationId) out.push(lead.organizationName
    ? `The title names ${lead.organizationName}, which is not an organisation in the CMS yet: check who is recruiting.`
    : "The organisation was not recognised: check who is recruiting.");
  const d = deadline(lead);
  if (d.state === "LAST_DATE_PASSED") out.push(`Last date passed: ${d.why}.`);
  else if (d.state === "UNKNOWN" && lead.sources.some((s) => s.rowDateConflict?.length)) {
    const dates = [...new Set(lead.sources.flatMap((s) => s.rowDateConflict ?? []))].sort();
    out.push(`Its rows on a portal print different last dates (${dates.join(", ")}): none is taken; check the notice.`);
  } else if (d.state === "UNKNOWN" && lead.sources.some((s) => s.rowDateAmbiguous)) {
    const dates = [...new Set(lead.sources.flatMap((s) => s.rowDateAmbiguous ?? []))].sort();
    out.push(`Its link is listed on a portal for more than one announcement, not all of them with a last date${dates.length ? ` (dates printed: ${dates.join(", ")})` : ""}: which one a date belongs to is not known, so none is taken; check the notice.`);
  } else if (d.state === "UNKNOWN" && lead.kind === "NEW" && !not) out.push("No last date was printed with it on the portals: check the notice.");
  if (lead.match.kind === "POSSIBLE") out.push(lead.match.reason ? `Possible match: ${lead.match.reason}.` : "It may be a job already in the CMS.");
  if (lead.relatedLeads.length) out.push(`${lead.relatedLeads.length} other lead${lead.relatedLeads.length === 1 ? "" : "s"} may be the same recruitment (titles alike, not merged).`);
  if (!lead.notificationNumber) out.push("No notice number was printed with it.");
  else if (!usableNotice(lead.notificationNumber)) out.push(`The notice number “${lead.notificationNumber}” looks like part of the title (no number besides its year), so it is not used to match jobs.`);
  if (lead.sources.every((s) => !s.official)) out.push("Seen only on portals: research, to be checked against the official notice.");
  else out.push("One link is on an official site; that is where to look, not a check of anything.");
  return out;
}

export const STATUS_LABEL: Record<Lead["status"], string> = {
  NEW: "New", PROCESSING: "Processing", READY_FOR_REVIEW: "Ready for review", NEEDS_SOURCE: "Needs source",
  NEEDS_CORRECTION: "Needs correction", DUPLICATE: "Duplicate", DISMISSED: "Dismissed",
};

/** An update lead and the CMS job it is tied to: matched (by notice number, or organisation, year and title), possible (only the admin can confirm it), or none. */
export type UpdateTie = "MATCHED" | "POSSIBLE" | "NONE";
export function tieOf(lead: Lead): UpdateTie {
  if (lead.match.recruitmentId && (lead.match.kind === "DUPLICATE" || lead.match.kind === "STRONG")) return "MATCHED";
  return lead.match.kind === "POSSIBLE" && lead.match.candidates.length > 0 ? "POSSIBLE" : "NONE";
}

/** What kind of update a lead's title announces; "Update" when its words name none of these (lead-facts.ts, D1). */
export function updateType(title: string): string {
  return UPDATE_KIND_LABEL[updateKind(title)];
}

/** Whether the last date the portals print for this lead has passed; from its own titles only, never a neighbour row's. */
export function deadline(lead: Pick<Lead, "kind" | "title" | "sources">, today?: string): DeadlineFact {
  return leadDeadline(lead, today);
}

// ── D2: what became of a lead ──
export const LINK_KIND_LABEL = { NEW_JOB: "Became this new job", UPDATE_OF: "Update of this job", DUPLICATE_OF: "Duplicate of this job" } as const;
export const LINK_ORIGIN_LABEL = { ADMIN_CHOICE: "your choice", IMPORT_APPLIED: "saved from Smart intake", SYSTEM_MATCH: "proposed by a portal check" } as const;
/** The lead's confirmed outcome, if any. */
export const confirmedLink = (lead: Pick<Lead, "links">) => (lead.links ?? []).find((l) => l.state === "CONFIRMED") ?? null;
/** The lead's link to one job, in any state. */
export const linkTo = (lead: Pick<Lead, "links">, recordId: string) => (lead.links ?? []).find((l) => l.recruitmentId === recordId) ?? null;

/** The job editor's Check for updates panel (it runs only when the admin presses Check there). */
/**
 * The job's Check for updates, with the lead's address filled in for the admin to inspect (?source=…): only an
 * http(s) address, never marked official, and nothing is checked until the admin presses Check.
 */
export function checkUpdatesHref(recordId: string, sourceUrl?: string | null): string {
  const source = safeHref(sourceUrl);
  return `/admin/cms/${recordId}${source ? `?${new URLSearchParams({ source }).toString()}` : ""}#check-updates`;
}

/** A notice number without its label, for Smart intake's notice-number field: "Advt No. 05/2026" → "05/2026". */
export function bareNotice(n: string | null | undefined): string {
  return (n ?? "").trim().replace(/^(?:(?:advt|advertisement|notification|notice|employment notice)\.?\s*)?(?:no|number)\.?\s*[:.\-]?\s*/i, "");
}

/** Smart intake with the lead's sources as research; into a CMS job only when the admin chose that job. */
export function intakeHref(lead: Lead, recordId?: string): string {
  const q = new URLSearchParams({ lead: lead.id });
  if (recordId) q.set("record", recordId);
  return `/admin/cms/import?${q.toString()}`;
}

/** The research sources Smart intake starts with: each distinct link (its PDF when it has one), at most four. */
export const MAX_HANDOFF_SOURCES = 4;
export function handoffUrls(lead: Lead): string[] {
  const urls: string[] = [];
  for (const s of lead.sources) {
    for (const u of [s.pdfUrl, s.itemUrl]) {
      const href = safeHref(u);
      if (href && !urls.includes(href)) { urls.push(href); break; }
    }
  }
  return urls;
}
