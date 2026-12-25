// ═══════════════════════════════════════════════════════════
// Career Campus — Domain Types
// ═══════════════════════════════════════════════════════════
// Architecture: Three-layer model
//   Layer 1: Source Facts (provenance, source documents)
//   Layer 2: Historical Events (updates[], append-only)
//   Layer 3: Derived Current State (computed at runtime by lib/)
//
// This file defines the shape of Layers 1 & 2.
// Layer 3 is computed by functions in lib/lifecycle.ts and lib/urgency.ts.
// ═══════════════════════════════════════════════════════════

// ─── Organization ────────────────────────────────────────

import type { ExamPatternPaper, SyllabusSubject } from "@/types/recruitment-record";

export interface Organization {
  id: string;                     // "bpsc", "rrb", "ssc", "upsc", "ibps"
  name: string;                   // "Bihar Public Service Commission"
  abbreviation: string;           // "BPSC"
  website: string;                // "https://bpsc.bih.nic.in"
  logo?: string;                  // "/logos/bpsc.svg" — local asset path
  type: OrgType;
}

export type OrgType =
  | "central-govt"
  | "state-govt"
  | "psu"
  | "private"
  | "autonomous";

// ─── Provenance (Layer 1: Source Facts) ──────────────────

export type SourceType =
  | "OFFICIAL_NOTIFICATION"
  | "OFFICIAL_CORRIGENDUM"
  | "OFFICIAL_EXAM_NOTICE"
  | "OFFICIAL_PORTAL"
  | "OFFICIAL_WEBSITE"
  | "SECONDARY_SOURCE"
  | "NOT_VERIFIED";

export type VerificationStatus =
  | "VERIFIED"
  | "PARTIALLY_VERIFIED"
  | "NOT_VERIFIED"
  | "NEEDS_UPDATE";

export interface Provenance {
  status: VerificationStatus;
  lastVerifiedAt: string;         // ISO date — the actual day this record was checked; "" when nobody has (CMS jobs, G1)
  /** CMS jobs: when the public page was last built. A page date, never a verification date (G1). */
  pageUpdatedAt?: string;
  primarySourceUrl?: string;      // direct link to the authoritative document
  primarySourceType: SourceType;
  notes?: string;                 // "Vacancy verified from corrigendum PDF page 3"
  sourceDraftId?: string;         // set when record was promoted from an intelligence draft
  /** Imported jobs only: every critical detail was checked by a person against the official notification (or recorded as not applicable / not stated). */
  keyDetailsChecked?: boolean;
}

// ─── Update History (Layer 2: Historical Events) ────────

export type UpdateType =
  | "CORRIGENDUM"
  | "VACANCY_REVISION"
  | "DEADLINE_EXTENSION"
  | "POSTPONEMENT"
  | "RESCHEDULE"
  | "EXAM_NOTICE"
  | "CANCELLATION"
  | "GENERAL_NOTICE";

/** The kind of news an announcement carries (CMS 2.0 U3), from the LN Update's "Update type". */
export type AnnouncementEventKind =
  | "ADMIT_CARD" | "RESULT" | "ANSWER_KEY" | "CUT_OFF" | "EXAM_DATE" | "POSTPONEMENT" | "CANCELLATION"
  | "EXTENSION" | "CORRIGENDUM" | "NEW_RECRUITMENT" | "OTHER";

export interface UpdateRecord {
  id: string;
  date: string;                   // ISO date of the official notice
  type: UpdateType;
  title: string;                  // "44 Sugarcane Officer Posts Deleted"
  description: string;
  sourceUrl?: string;
  field?: string;                 // which field changed: "totalVacancies"
  previousValue?: string;         // "1,230"
  newValue?: string;              // "1,186"
  // CMS 2.0 U3 (Nov 2026), all optional and INTERNAL for now: written only from a reviewed LN Update, and not in
  // the copy public pages receive (toPublicUpdates) until a public feature uses them on purpose.
  /** Which of the job's official links the notice's button uses (an admit card, a result…). Never a guessed address. */
  action?: "APPLY_ONLINE" | "OFFICIAL_NOTIFICATION" | "OFFICIAL_WEBSITE" | "CORRIGENDUM" | "ADMIT_CARD" | "RESULT" | "ANSWER_KEY" | "CUT_OFF" | "EXAM_NOTICE";
  /** The last day the notice matters (YYYY-MM-DD), only when the notice itself says so. Never invented. */
  relevantUntil?: string;
  /** What kind of event the notice is, and for which stage, so a job's two admit cards stay two events. */
  event?: { kind: AnnouncementEventKind; stage?: string };
  /**
   * Set when newer verified information replaced this announcement (Nov 2026). The entry is kept word for
   * word, but no longer shown as current: no banner, NEW badge, count or news line. Absent = current, as on
   * every entry written before this existed. `reason` is internal and never shown publicly.
   */
  superseded?: {
    on: string;          // YYYY-MM-DD it was marked
    // Internal only: always present in the stored record, never in the copy public pages receive
    // (src/lib/cms/announcements.ts, toPublicUpdates).
    by?: string;         // admin id
    reason?: string;
    replacedBy?: string; // id of a newer announcement of the same job
    sourceUrl?: string;  // or the official notice with the correct information
  };
}

// ─── Application Window & Lifecycle ─────────────────────

/**
 * ApplicationStatus is ALWAYS DERIVED at runtime from ApplicationWindow + now.
 * It is never stored in the data layer.
 * See lib/lifecycle.ts → deriveApplicationStatus()
 */
export type ApplicationStatus =
  | "UPCOMING"
  | "OPEN"
  | "CLOSING_SOON"
  | "APPLICATIONS_CLOSED";

export interface ApplicationWindow {
  notificationDate?: string;      // ISO — optional: not always extractable from source
  openDate: string;               // ISO
  closeDate: string;              // ISO
  extendedCloseDate?: string;     // ISO — if officially extended
  feeDeadline?: string;           // ISO — if different from closeDate
  correctionWindowEnd?: string;   // ISO
}

// ─── Exam Stages & Lifecycle ────────────────────────────

export type ExamStageStatus =
  | "NOT_DECLARED"
  | "SCHEDULED"
  | "ADMIT_CARD_OUT"
  | "POSTPONED"
  | "CONDUCTED"
  | "RESULT_DECLARED";

export type DateCertainty =
  | "CONFIRMED"
  | "TENTATIVE"
  | "POSTPONED"
  | "TBA";

/**
 * What a schedule entry is: a step that selects candidates, or an
 * announcement around them. Set by code from the printed name
 * (src/lib/exam-stage-kind.ts) and editable by the admin. UNCLASSIFIED: no
 * rule matched, so the admin is asked.
 */
export type ExamStageKind = "SELECTION" | "ADMIT_CARD" | "RESULT" | "TRAINING" | "DOCUMENT" | "OTHER_MILESTONE" | "UNCLASSIFIED";

export interface ExamStage {
  name: string;                   // "Preliminary Exam", "CBT-1", "Mains", "Interview"
  order: number;                  // 1, 2, 3...
  status: ExamStageStatus;
  certainty?: DateCertainty;      // "CONFIRMED" | "TENTATIVE" | "POSTPONED" | "TBA"
  dateDisplay?: string;           // "16–27 Mar 2026" or "Nov–Dec 2026" (human-readable)
  dateIso?: string;               // exact ISO date if a single date is known (the first day of a window)
  /**
   * The last day (inclusive) of a stage that runs continuously over several days, such as SAIL's trade-wise
   * walk-in (27 Oct to 21 Nov 2026). Only with `dateIso`, and after it. While today falls between the two the
   * stage is under way, not "date passed" (Nov 2026). Absent on every stage saved before it existed.
   */
  dateEndIso?: string;
  dateProvenance?: string;        // "BPSC Examination Calendar (14 Aug 2026)" or "Official Exam Notice"
  noticeUrl?: string;             // official notice for this specific stage
  notes?: string;                 // "City slip available from 5 Mar"
  /** Absent on records stored before 2026-10-28: read as a selection stage, exactly as before. */
  kind?: ExamStageKind;
}

// ─── Vacancy, Fee, Age, Ecosystem ───────────────────────

// Per-post category breakdown for reservation/PwBD columns.
// All fields optional — not every recruitment reports every split.
export interface VacancyCategoryBreakdown {
  ur?: number;
  ews?: number;
  obc?: number;
  sc?: number;
  st?: number;
  pwbd?: {
    vi?: number;   // Visually Impaired
    hi?: number;   // Hearing Impaired
    oc?: number;   // Orthopedically Challenged
    md?: number;   // Multiple Disabilities
  };
  exsm?: number;  // Ex-Servicemen
  women?: number;
  other?: Record<string, number>;
}

export interface VacancyRow {
  post: string;
  count: number;                  // total for this post
  payScale?: string;
  eligibility?: string;
  breakdown?: VacancyCategoryBreakdown;
}

export interface FeeRow {
  category: string;
  amount: number | null;          // null = free/exempt
  note?: string;
}

// Single row in an age-relaxation table.
// Use `years` for numeric relaxations (most common).
// Use `text` for conditions that don't reduce to a number
// (e.g. "8 years subject to applicable conditions", "(9 attempts)").
// Both may be set together: years=5, text="(unlimited attempts)".
export interface AgeRelaxation {
  category: string;
  years?: number;
  text?: string;
}

/** An upper age printed for one category ("OBC: 33 years"). As printed: never worked out from a relaxation. */
export interface CategoryMaxAge {
  category: string;
  max: number;
}

/**
 * The notice's own words behind one age value. `about` names the value
 * ("max", "bornFrom", "asOf", "relaxation: OBC", "categoryMax: SC"); `value`
 * is what it said when read, so a later hand edit of that value drops it.
 */
export interface AgeEvidence {
  about: string;
  value: string;
  quote: string;
  page?: number | null;
  retrievalId?: string;
}

// The age range for one post, where a notice sets them post by post.
// Every field added after 2026-10-28 is optional: older rows read as before.
export interface PostAgeRange {
  post: string;
  min?: number;
  max?: number;
  /** Some notices give a date-of-birth window instead of ages. ISO dates, both inclusive. */
  bornFrom?: string;
  bornTo?: string;
  /** The date this post's age is counted on, when it differs from the recruitment's. */
  asOf?: string;
  /** Relaxations for this post: added to the recruitment's, replacing a row for the same category. */
  relaxations?: AgeRelaxation[];
  /** Upper ages printed for this post by category. */
  categoryMax?: CategoryMaxAge[];
  /** Where each of this post's values was read. */
  evidence?: AgeEvidence[];
}

export interface AgeLimit {
  min?: number;
  max?: number;
  asOf?: string;                  // ISO cutoff date; optional — not always stated
  relaxation?: AgeRelaxation[];
  /** Upper ages printed by category, for the whole recruitment (not used when ages are set post by post). */
  categoryMax?: CategoryMaxAge[];
  postWise?: PostAgeRange[];
  /** Date-of-birth window for the whole recruitment, where the notice gives one. ISO, inclusive. */
  bornFrom?: string;
  bornTo?: string;
}

export type Experience =
  | "Fresher"
  | "0–2 Years"
  | "1–3 Years"
  | "2–5 Years"
  | "3–5 Years"
  | "5+ Years";

export interface EcosystemLinks {
  careerCampus2?: string;
  calcInfinityAge?: string;
  anantamarg?: string;
}

// ─── Category & Qualification ───────────────────────────

export type Category =
  | "state-psc"
  | "ssc"
  | "banking"
  | "railway"
  | "defence"
  | "teaching"
  | "judiciary"
  | "psu"
  | "university"
  | "research"
  | "government"
  | "private"
  | "internship";

export type Qualification =
  | "10th Pass"
  | "12th Pass"
  | "Graduate"
  | "Post Graduate"
  | "Diploma"
  | "ITI";

// ─── Base Opportunity (shared fields) ───────────────────

export interface BaseOpportunity {
  id: string;
  slug: string;
  title: string;
  organizationId: string;         // FK → Organization registry
  organizationName: string;       // denormalized for SSR / SEO
  shortDescription: string;
  category: Category;
  state: string;                  // "Bihar", "All India", "Karnataka"
  qualification: Qualification;
  /** Result, admit card, answer key and exam city links for this job (official, or our labelled saved copy). */
  downloads?: Array<{
    id: string;
    kind: "result" | "admitCard" | "answerKey" | "examCity";
    /** What the link is for, for the words on its button (lib/link-purpose.ts). */
    purpose?: LinkPurpose;
    label: string;
    url: string;
    savedCopy?: { from: string; host: string; on?: string };
  }>;
  postDate?: string;              // ISO — optional: not always known at discovery time
  addedAt?: string;               // ISO — when the job first went live on this site

  provenance: Provenance;
  updates?: UpdateRecord[];
}

// ─── What a link is for ─────────────────────────────────

/** What a public link is for (lib/link-purpose.ts decides it and holds the words). Worked out, never stored. */
export type LinkPurpose =
  | "NOTIFICATION" | "CORRIGENDUM" | "NOTICE"
  | "EXAM_CITY" | "ADMIT_CARD" | "ANSWER_KEY" | "MERIT_LIST" | "RESULT" | "CUT_OFF" | "APPLY"
  | "WEBSITE" | "UNCLEAR";

/** What a job's stored links say about one address on its page. */
export interface KnownLink {
  purposes: LinkPurpose[];
  official: boolean;
  /** Saved as an admit card, a result or an answer key while its label or address says something else. */
  unclear?: true;
}

/** The link one update's button opens (lib/update-links.ts works it out; never stored). */
export interface UpdateLink {
  /** What the button is for. */
  as: LinkPurpose;
  /** The link that belongs to this update. Absent when none does, or when it is not certain which. */
  url?: string;
  /** An admit card or exam city link: the last day of the stage it is for, when known. */
  until?: string;
  /** The job has no such link for this update yet. */
  missing?: true;
}

// ─── Government Recruitment ─────────────────────────────

export interface GovernmentRecruitment extends BaseOpportunity {
  type: "government";
  notificationNumber: string;     // "Advt No. 72/2024", "CEN 05/2024"
  govType: "Central Govt" | "State Govt" | "PSU Bank" | "PSU";

  totalVacancies: number;
  vacanciesDisplay: string;       // "1,186 Revised Vacancies"
  originalVacancies?: number;     // pre-corrigendum, if revised

  application: ApplicationWindow;
  examStages: ExamStage[];

  vacancyBreakdown?: VacancyRow[];
  /**
   * The notice's own vacancy figures (by post, bank, state…), when the job
   * has a vacancy table; the page shows a summary and folds the detail.
   */
  vacancyTable?: import("@/lib/vacancy-table").VacancyTable;
  /** With a table: false when the total is only "at least" (a part not reported). */
  vacancyTotalComplete?: boolean;
  vacancyTotalBasis?: "STATED" | "ENTERED" | "CALCULATED";
  fee?: { rows: FeeRow[]; modes: string[] };
  /**
   * U5: the notice's fees category by category (and post by post), when the job has a fee table. Shown INSTEAD of
   * the two summary rows in `fee`; jobs without one keep `fee` exactly as before. Never filled in or inferred.
   */
  feeTable?: Array<{ category: string; amount: number; exempt?: boolean; post?: string; note?: string }>;
  /** U5: rows of that table giving the same candidates two different fees, in words. Shown as a caution, never resolved. */
  feeTableOverlaps?: string[];
  /**
   * U5: every distinct Apply Online portal, with who each is for, when the job has more than one. Absent with one
   * portal (the page is then unchanged). An aggregator page is never listed.
   */
  applyPortals?: Array<{ label: string; url: string; host: string | null; appliesTo?: string }>;
  /** Pay level or salary for the whole recruitment, as the notice states it. */
  payScale?: string;
  ageLimit?: AgeLimit;
  eligibility?: string[];
  selectionProcess?: string[];
  /** Imported jobs: fields a person recorded as not applicable or not stated in the notice, in words. */
  noticeNotes?: Array<{ label: string; text: string }>;
  /** The notice holds no written exam: selection by shortlisting, interview, merit or walk-in. */
  noWrittenExam?: boolean;
  /** Papers of the exam: subjects, questions, marks, time. From the official notification. */
  examPattern?: ExamPatternPaper[];
  /** Subjects and topics, from the official notification. */
  syllabus?: SyllabusSubject[];
  howToApply?: string[];
  /** CMS jobs: the official notice says the application link will be released later; no Apply Online link is given (revision 3). */
  applyLinkLater?: { linkReleaseOn: string | null; applicationsOpenOn: string | null; where: string | null };

  links: {
    notification?: string;        // PDF URL
    apply: string;
    website: string;
    correction?: string;
    admitCard?: string;
    result?: string;
  };
  /** CMS jobs: what the stored links say about the addresses this page shows (lib/link-purpose.ts). Worked out, never stored. */
  linkPurposes?: Record<string, KnownLink>;
  /** CMS jobs: the link that belongs to each update, by the update's id. Worked out, never stored. */
  updateLinks?: Record<string, UpdateLink>;

  ecosystem?: EcosystemLinks;
}

// ─── Private Job ────────────────────────────────────────

export interface PrivateJob extends BaseOpportunity {
  type: "private";
  salary: string;                 // "₹24L – ₹38L / year"
  workMode: "On-site" | "Hybrid" | "Remote";
  experience: Experience;
  skills?: string[];
  jobType: "Full Time" | "Part Time" | "Contract";
  positions?: number;

  application: { openDate: string; closeDate: string };
  links: { apply: string; website: string };
}

// ─── Internship ─────────────────────────────────────────

export interface Internship extends BaseOpportunity {
  type: "internship";
  stipend: string;                // "₹35,000/month"
  duration: string;               // "6 months"
  workMode: "On-site" | "Hybrid" | "Remote";
  openings?: number;

  application: { openDate: string; closeDate: string };
  links: { apply: string; website: string };
}

// ─── Discriminated Union ────────────────────────────────

export type Opportunity = GovernmentRecruitment | PrivateJob | Internship;

// ─── Filter State ───────────────────────────────────────

export interface FilterState {
  searchQuery: string;
  types: Array<Opportunity["type"]>;
  categories: Category[];
  qualifications: Qualification[];
  experiences: Experience[];
  states: string[];
  applicationStatuses: ApplicationStatus[];
}

// ─── Urgency ────────────────────────────────────────────

export type UrgencyTier = "normal" | "mild" | "amber" | "urgent" | "today" | "passed" | "unknown";

export interface UrgencyInfo {
  tier: UrgencyTier;
  daysRemaining: number;
  label: string;                  // "30 days left", "Applications Closed", "Exam date not declared"
  badgeClass: string;             // Tailwind classes for the badge
  textClass: string;              // Tailwind classes for text
  isClosed: boolean;
}

// ─── Document Access Priority Chain ─────────────────────

export type DocumentAccessType =
  | "OFFICIAL_PDF"
  | "OFFICIAL_PORTAL"
  | "VERIFIED_MIRROR"
  | "UNAVAILABLE";

export interface DocumentSourceInput {
  officialPdfUrl?: string | null;
  officialPortalUrl?: string | null;
  mirrorUrl?: string | null;
  mirrorVerifiedAt?: string | null;
  organization?: string | null;
  publishedDate?: string | null;
  documentTitle?: string | null;
  customPdfLabel?: string;
  customPortalLabel?: string;
}

export interface ResolvedDocumentAccess {
  type: DocumentAccessType;
  url?: string;
  label: string;
  badgeLabel: string;
  badgeClass: string;
  isOfficial: boolean;
  isMirror: boolean;
  isDirectPdf: boolean;
  isAvailable: boolean;
  organization?: string;
  publishedDate?: string;
  mirrorVerifiedAt?: string;
  disclaimer?: string;
}
