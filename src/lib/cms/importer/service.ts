// ═══════════════════════════════════════════════════════════
// Importer: preview, apply, decisions and the check list
// ═══════════════════════════════════════════════════════════
//
// Server only. The routes only check the session, the origin and the switch,
// then call these. Nothing here publishes, verifies by itself, or writes a
// value the admin did not tick.

import { randomUUID } from "node:crypto";
import type { ProvenanceField, RecruitmentRecord } from "@/types/recruitment-record";
import { sql } from "@/lib/db";
import { getRecruitmentById } from "@/lib/cms/repository";
import { routeFieldUpdate } from "@/lib/cms/field-update-router";
import { buildSlug } from "@/lib/cms/slug";
import { normalizeNotifNum } from "@/lib/cms/duplicate-detector";
import { extractPdfFromBuffer } from "@/intelligence/pdf-extractor";
import { MIN_SCAN_TEXT_CHARS, readScannedNotice } from "@/lib/cms/scan-reader";
import { fetchSource } from "@/lib/cms/importer/fetch-source";
import { readSource, htmlToText, type SourceReading } from "@/lib/cms/importer/extract";
import { sourceOwnLink } from "@/lib/cms/importer/links";
import { buildProposal, comparable, type DeclaredKind, type RetrievalSummary } from "@/lib/cms/importer/proposal";
import { readUpdateText, updateVersion, type JobIdentity } from "@/lib/cms/importer/update-format";
import { annotateProposal, mergeUpdate, type UpdateMerge } from "@/lib/cms/importer/update-merge";
import { announcementWrite, isAnnouncementItem, proposeAnnouncements, type AnnouncementValue } from "@/lib/cms/importer/update-announcements";
import type { UpdateReading } from "@/lib/cms/importer/update-format";
import type { ExamStage } from "@/types";
import { notShownNote } from "@/lib/cms/public-parity";
import { feeOverlaps } from "@/lib/cms/importer/fee-table";
import type { FeeRow } from "@/types/recruitment-record";
import { classifyField, effectiveDecision, publishGate, type FieldVerdict, type TableTotalContext } from "@/lib/cms/importer/classify";
import { contentHash, quoteOnPage, valueHash } from "@/lib/cms/importer/evidence-text";
import { checkLinkLater, LINK_LATER_FIELD, type LinkLaterValue } from "@/lib/cms/importer/link-later";
import { CRITICAL_FIELDS, FIELD_DEFS, POSITIVE_FLAG, fieldDef, revisionPath } from "@/lib/cms/importer/fields";
import { authorityCovers, hostOf, originFor } from "@/lib/cms/importer/trusted-domains";
import { buildApplyPayload, blankRecord, editorValue } from "@/lib/cms/importer/apply-build";
import { mergeTables, readVacancyTables, tableFromSplit } from "@/lib/cms/importer/vacancy-tables";
import { applyPackageChecks } from "@/lib/cms/importer/fast-import";
import { AGE_NOT_READ } from "@/lib/cms/importer/post-age-table";
import { joinPastedTables, readPastedTables } from "@/lib/cms/importer/pasted-tables";
import { heldStatus, heldTablesOf, type HeldNote, type HeldStatus, type HeldTable } from "@/lib/cms/importer/held-tables";
import { readRemovals, type RemovalReading } from "@/lib/cms/importer/post-removal";
import type { VacancyTable } from "@/lib/vacancy-table";
import { createGate, retryingFetch } from "@/lib/cms/importer/pacing";
import type { TranscribedPage } from "@/lib/cms/importer/scan-tables";
import { TABLE_PATH, quoteIsPrintedTotal, tableCheckNeeds, tableCheckScope, tableTotalView, totalRoute, type DocStandings } from "@/lib/cms/importer/table-check";
import { PAGELESS_KINDS } from "@/lib/vacancy-table";
import { statesVacancyCount } from "@/lib/cms/importer/vacancy-count";
import { fieldEvidence, type FieldEvidence } from "@/lib/cms/importer/field-evidence";
import {
  ImportApplyError, appliedImportsFor, applyImport, applyImportWithAnnouncements, claimsFor, discardImport as discardStoredImport, fieldStates, fieldValue, findServerFetch, firstImportAt, getImport,
  isImportedJob, jobBasis, recordDecision, retrievalsFor, revokeDecision, storePreview, type EditingStep, type JobBasis, type NewRetrieval,
  type LeadLinkSpec,
} from "@/lib/cms/importer/repository";
import { isPublisher, logPublicationRefusal, notAPublisherMessage } from "@/lib/cms/publication-policy";
import { checkLeadForImport, linkage, type LeadProvenance } from "@/lib/cms/discovery/links";
import { prepareState, preparationDiscardedStatement, preparationUsedStatement } from "@/lib/cms/discovery/prepare-state";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_SOURCES = 4;
export const MAX_TEXT_CHARS = 200_000;
/** AI requests of one import in flight at a time (stage B2.2: four at once hit the per-minute limit). */
const AI_CONCURRENCY = 2;

export class ImportInputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = "ImportInputError"; }
}

/**
 * A source by address that could not be fetched or read: the site would not
 * answer, refused the server, sent no file, or sent a page or PDF with no text.
 * The import goes on with its other sources and says which could not be read;
 * an address that is not allowed at all stays an ImportInputError.
 */
export class SourceUnavailableError extends ImportInputError {
  constructor(readonly url: string, readonly reason: string) { super(`${url}: ${reason}`); this.name = "SourceUnavailableError"; }
}

/** A source of an import that could not be read, as said in the preview. */
export interface UnavailableSource { url: string; declaredKind: DeclaredKind; reason: string }

/** Fewer characters than this on a fetched page is no recruitment text (the same floor as pasted text). */
const MIN_PAGE_TEXT_CHARS = 100;

export interface SourceInput {
  declaredKind: DeclaredKind;
  method: "url" | "upload" | "paste";
  url?: string;
  bytes?: Buffer;
  /** Pasted text, or the text the scan reader wrote out for an uploaded scan. */
  text?: string;
  /** "I downloaded this from <url> myself" — for official sites that block the server. */
  attestation?: string;
  versionLabel?: string;
  documentDate?: string;
  /** Pasted research the admin marks as prepared by an AI or a person (I1): said so in the review; still research. */
  prepared?: boolean;
  /**
   * Fast import C5: an official notice (or other document) kept with the job as evidence only: its text, fingerprint
   * and address are stored, its own address may be offered as the job's link, but its text is never read for
   * values or tables (a prepared package already states them). Not for research.
   */
  evidenceOnly?: boolean;
}

export interface NewJobInput {
  organizationId: string;
  organizationName: string;
  recruitmentYear: number;
  title: string;
  govType?: "Central Govt" | "State Govt" | "PSU";
  notificationNumber?: string;
}

interface ReadSource {
  input: SourceInput;
  retrieval: NewRetrieval;
  summary: RetrievalSummary;
  reading: SourceReading;
  scan?: ReadInput["scan"];
}

const KIND_LABEL: Record<string, string> = {
  OFFICIAL_NOTIFICATION: "notification", OFFICIAL_CORRIGENDUM: "corrigendum", OFFICIAL_PAGE: "official page", RESEARCH: "research", OTHER: "other",
};

/** Pasted research the admin marked as prepared by an AI or a person; any other source is never so marked. */
const isPrepared = (input: SourceInput, r: NewRetrieval) => input.prepared === true && r.declaredKind === "RESEARCH" && r.method === "PASTED";
/** Fast import C5: a document kept as evidence only (never research). */
const isEvidenceOnly = (input: SourceInput) => input.evidenceOnly === true && input.declaredKind !== "RESEARCH";

function summaryLabel(r: NewRetrieval, prepared = false): string {
  const where = r.originHost ?? (r.method === "PASTED" ? "pasted text" : "upload");
  const how = r.authenticity === "CONFIRMED" ? (r.authenticityMethod === "FETCHED_BY_SERVER" ? "fetched by the server" : "same file as the server's fetch")
    : r.authenticity === "ATTESTED" ? "attested by admin" : r.authenticity === "UNCONFIRMED" ? "not confirmed" : "research";
  const image = r.source.kind === "IMAGE" ? " (an image: its text was read by AI, compare with the image)" : "";
  if (r.declaredKind === "RESEARCH") return `${where} — research${prepared ? ", prepared by AI/person" : ""}${image}`;
  return `${where} — ${KIND_LABEL[r.declaredKind] ?? r.declaredKind}${r.versionLabel ? ` (${r.versionLabel})` : ""}, ${how}${image}`;
}

/** An image's type from its first bytes; null when it is not a PNG, JPEG or WebP. */
export function imageType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
/** Fewer characters than this read from an image is not a recruitment detail. */
const MIN_IMAGE_TEXT_CHARS = 40;

async function obtain(input: SourceInput, fetchSourceFn: typeof fetchSource, read: { subject: string; apiKey: string | undefined; fetchFn?: typeof fetch }): Promise<{ method: NewRetrieval["method"]; finalUrl: string | null; kind: "PDF" | "HTML" | "TEXT" | "IMAGE"; bytes: Buffer; text: string; pages: number | null }> {
  if (input.method === "url") {
    if (!input.url) throw new ImportInputError("A source by address needs the address");
    const got = await fetchSourceFn(input.url);
    if (!got.ok) throw got.refused ? new ImportInputError(`${input.url}: ${got.error}`) : new SourceUnavailableError(input.url, got.error);
    const isPdf = /pdf/i.test(got.contentType) || got.bytes.subarray(0, 5).toString("latin1") === "%PDF-";
    if (isPdf) {
      const pdf = await extractPdfFromBuffer(got.bytes);
      // A scan's text is only the reader's page markers ("-- 1 of 3 --").
      if (!pdf.ok || !pdf.text || pdf.text.replace(/--\s*\d+\s+of\s+\d+\s*--/g, "").trim().length < MIN_PAGE_TEXT_CHARS) {
        throw new SourceUnavailableError(input.url, "the PDF has no text layer (a scan). Download it and upload it as a scan.");
      }
      return { method: "FETCHED", finalUrl: got.finalUrl, kind: "PDF", bytes: got.bytes, text: pdf.text, pages: pdf.numPages ?? null };
    }
    const html = got.bytes.toString("utf8");
    if (htmlToText(html).trim().length < MIN_PAGE_TEXT_CHARS) {
      throw new SourceUnavailableError(input.url, "the page has no text to read (it may be built in the browser by scripts). Copy its text and paste it, or download the notice and upload it.");
    }
    return { method: "FETCHED", finalUrl: got.finalUrl, kind: "HTML", bytes: got.bytes, text: html, pages: null };
  }
  if (input.method === "upload" && input.bytes && imageType(input.bytes)) {
    // A photo or screenshot: the AI writes out what it shows. The image itself
    // is not kept, only that text and the image's fingerprint (SHA-256).
    let text = input.text?.trim() ?? "";
    if (text.length < MIN_IMAGE_TEXT_CHARS) {
      const reading = await readScannedNotice({ data: input.bytes.toString("base64"), subject: read.subject, apiKey: read.apiKey, fetchFn: read.fetchFn, mimeType: imageType(input.bytes)!, minChars: MIN_IMAGE_TEXT_CHARS, feature: "import" });
      if (!reading.ok) throw new ImportInputError(`The image could not be read: ${reading.reason}`);
      text = reading.text;
    }
    return { method: "UPLOADED", finalUrl: null, kind: "IMAGE", bytes: input.bytes, text: text.slice(0, MAX_TEXT_CHARS), pages: null };
  }
  if (input.method === "upload") {
    if (!input.bytes || input.bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ImportInputError("The uploaded file is not a PDF or an image (PNG, JPEG, WebP)");
    if (input.text && input.text.trim().length >= MIN_SCAN_TEXT_CHARS) {
      return { method: "UPLOADED", finalUrl: null, kind: "PDF", bytes: input.bytes, text: input.text.trim().slice(0, MAX_TEXT_CHARS), pages: null };
    }
    const pdf = await extractPdfFromBuffer(input.bytes);
    if (!pdf.ok || !pdf.text) throw new ImportInputError("This PDF is a scan with no text layer. Use \"Read the scan\" first.");
    return { method: "UPLOADED", finalUrl: null, kind: "PDF", bytes: input.bytes, text: pdf.text, pages: pdf.numPages ?? null };
  }
  const text = (input.text ?? "").trim();
  if (text.length < 100) throw new ImportInputError("Pasted text is too short to read a recruitment from");
  if (text.length > MAX_TEXT_CHARS) throw new ImportInputError("Pasted text is longer than 200,000 characters");
  return { method: "PASTED", finalUrl: null, kind: "TEXT", bytes: Buffer.from(text, "utf8"), text, pages: null };
}

async function readOne(input: SourceInput, organizationId: string, subject: string, apiKey: string | undefined, fetchFn: typeof fetch | undefined, fetchSourceFn: typeof fetchSource,
  pace: { gate: <T>(task: () => Promise<T>) => Promise<T>; deadline?: number }): Promise<Omit<ReadSource, "retrieval" | "summary"> & { obtained: Awaited<ReturnType<typeof obtain>> }> {
  const obtained = await obtain(input, fetchSourceFn, { subject, apiKey, fetchFn });
  // Fast import C5: kept as evidence, never read (only its own address is offered, as for any official document).
  if (input.evidenceOnly) {
    return { input, reading: finishSourceReading(input, obtained, { values: [], links: [], notFound: [], refused: [], summary: null }, organizationId), obtained };
  }
  // An LN Update (CMS 2.0) is read by code against the job, once the job is known (assemblePreview). No AI.
  if (obtained.method === "PASTED" && updateVersion(obtained.text) !== null) {
    return { input, reading: { values: [], links: [], notFound: [], refused: [], summary: null, lnUpdate: true }, obtained };
  }
  const reading = await readSource({
    content: obtained.text, kind: obtained.kind === "PDF" ? "pdf" : "html", url: obtained.finalUrl ?? input.url ?? "",
    subject, organizationId, apiKey, fetchFn, gate: pace.gate, deadline: pace.deadline, labelledLines: obtained.method === "PASTED",
  });
  return { input, reading: finishSourceReading(input, obtained, reading, organizationId), obtained };
}

/** Every value as the editor would store it (one the editor refuses is left out, with its reason), and the source's own link. */
export function finishSourceReading(input: SourceInput, obtained: { finalUrl: string | null }, reading: SourceReading, organizationId: string): SourceReading {
  reading.values = reading.values.flatMap((v) => {
    const stored = editorValue(v.fieldPath, v.value);
    if (stored.ok) return [{ ...v, value: stored.value }];
    reading.refused.push({ fieldPath: v.fieldPath, reason: `the editor would refuse it: ${stored.reason}${v.quote ? ` (“${v.quote.slice(0, 300)}”)` : ""}` });
    return [];
  });
  const own = sourceOwnLink(obtained.finalUrl ?? input.url, input.declaredKind, organizationId);
  if (own) reading.links = [own, ...reading.links.filter((l) => l.url !== own.url)];
  return reading;
}

export async function previewImport(opts: {
  adminId: string;
  mode: "NEW" | "EXISTING";
  recruitmentId?: string;
  newJob?: NewJobInput;
  sources: SourceInput[];
  apiKey: string | undefined;
  /** The AI requests' fetch (tests replace it). */
  fetchFn?: typeof fetch;
  /** Fetching a source by address (tests replace it; the real one checks every address is public). */
  fetchSourceFn?: typeof fetchSource;
  /** Epoch ms after which no new page batch of a long notice is started (the route's time limit). */
  deadline?: number;
  /** For tests: the waits between resends of a request refused for load. */
  retryBackoffMs?: number[];
  /** The discovery lead Smart intake was opened from (?lead=): checked here, never trusted as sent (D2). */
  leadId?: string | null;
  /** D3: this preview is a lead's automatic preparation (prepare.ts), marked so in its meta. */
  prepared?: { preparationId: string } | null;
  /**
   * R5: "CODE_ONLY" reads prepared text (a GPT answer, labelled notes, tables) by code alone: no AI request is made,
   * whatever key is configured. Pasted text only. "AI" (the default) is the usual reading.
   */
  readMode?: "AI" | "CODE_ONLY";
}) {
  if (opts.sources.length === 0) throw new ImportInputError("Add at least one source");
  if (opts.readMode === "CODE_ONLY") {
    if (opts.sources.some((s) => s.method !== "paste")) throw new ImportInputError("Reading without AI takes pasted text only: remove the file or address source, or read with AI");
    opts = { ...opts, apiKey: undefined };
  }
  if (opts.sources.length > MAX_SOURCES) throw new ImportInputError(`At most ${MAX_SOURCES} sources in one import`);
  const { record, organizationId, subject, basis } = await resolveTarget(opts);
  const lead = await leadForPreview(opts.leadId, opts.mode);

  // Read every source together, but through one gate: at most AI_CONCURRENCY
  // AI requests of this import at a time, and a request refused for load is
  // resent after a wait, each resend counted against the daily allowance.
  const paced = retryingFetch(opts.fetchFn ?? ((input, init) => globalThis.fetch(input, init)), { backoffMs: opts.retryBackoffMs });
  const gate = createGate(AI_CONCURRENCY);
  // A source by address that cannot be fetched or read does not stop the others: it is said in the
  // preview, and nothing of it is kept. Any other error still stops the import.
  const outcomes = await Promise.all(opts.sources.map((s) => readOne(s, organizationId, subject, opts.apiKey, paced.fetch, opts.fetchSourceFn ?? fetchSource, { gate, deadline: opts.deadline })
    .catch((e: unknown) => { if (e instanceof SourceUnavailableError) return { unavailable: { url: e.url, declaredKind: s.declaredKind, reason: e.reason } }; throw e; })));
  const read = outcomes.flatMap((o) => ("unavailable" in o ? [] : [o]));
  const unavailable = outcomes.flatMap((o) => ("unavailable" in o ? [o.unavailable] : []));
  if (read.length === 0) {
    throw new ImportInputError(`No source could be read, so there is nothing to import: ${unavailable.map((u) => `${u.url} (${u.reason})`).join("; ")}. `
      + "Download the notice and upload it, or copy its text and paste it.");
  }
  if (opts.readMode === "CODE_ONLY") for (const r of read) relabelCodeOnly(r.reading);
  return assemblePreview({ ...opts, record, organizationId, basis, read, unavailable, aiFetch: paced.fetch, aiStats: paced.stats, lead, prepared: opts.prepared ?? null });
}

/** What a part not read says when the admin chose to read by code only (R5): their choice, not a missing setting. */
export const CODE_ONLY_REASON = "not read by AI: you chose to read the prepared text by code only";
/** Every "AI extraction not configured" in a code-only reading says why instead (it is the admin's choice). */
function relabelCodeOnly(o: unknown): void {
  if (!o || typeof o !== "object") return;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (typeof v === "string" && v.includes("AI extraction not configured")) (o as Record<string, unknown>)[k] = v.split("AI extraction not configured").join(CODE_ONLY_REASON);
    else if (Array.isArray(v)) v.forEach((x, i) => { if (typeof x === "string" && x.includes("AI extraction not configured")) v[i] = x.split("AI extraction not configured").join(CODE_ONLY_REASON); else relabelCodeOnly(x); });
    else if (v && typeof v === "object") relabelCodeOnly(v);
  }
}

/**
 * The lead an import is made from (D2): recorded on the import only when the server finds a real lead whose kind fits
 * the import. With linkage on, a lead that does not fit refuses the preview, said why. With linkage off, nothing is
 * refused and an unfit lead is simply not recorded: the CMS behaves as before.
 */
export async function leadForPreview(leadId: string | null | undefined, mode: "NEW" | "EXISTING"): Promise<LeadProvenance | null> {
  if (!leadId) return null;
  const checked = await checkLeadForImport(leadId, mode).catch(() => ({ ok: false as const, why: "the lead could not be read" }));
  if (checked.ok) return checked.lead;
  if ((await linkage()).state !== "OFF") throw new ImportInputError(`This import cannot record the lead it was opened from: ${checked.why}. Open Smart intake again without the lead, or fix the lead first.`, 409);
  return null;
}

/** The job an import goes into: an existing job open for editing, or a new one with an organisation, title and year. */
export async function resolveTarget(opts: { mode: "NEW" | "EXISTING"; recruitmentId?: string; newJob?: NewJobInput }): Promise<{ record: RecruitmentRecord | null; organizationId: string; subject: string; basis: JobBasis | null }> {
  let record: RecruitmentRecord | null = null;
  let organizationId: string;
  let subject: string;
  let basis: JobBasis | null = null;
  if (opts.mode === "EXISTING") {
    // What the preview is made against (its editing state and the parts record_revision does not cover), read
    // BEFORE the job: a change in between makes the save refuse, never pass (repository, EditingStep).
    basis = opts.recruitmentId && UUID_RE.test(opts.recruitmentId) ? await jobBasis(opts.recruitmentId) : null;
    record = opts.recruitmentId ? await getRecruitmentById(opts.recruitmentId) : null;
    if (!record) throw new ImportInputError("Job not found", 404);
    // A live job can be reviewed against: making (or discarding) a preview never touches the job. Saving opens it for
    // editing, in the save's own transaction (applyImportFlow). An archived job takes no imports.
    if (record.draftState !== "DRAFT" && record.draftState !== "APPROVED" && record.draftState !== "PUBLISHED") {
      throw new ImportInputError("This job is archived, so nothing can be imported into it", 409);
    }
    organizationId = record.identity.organizationId;
    subject = `${record.identity.title.value ?? ""} — ${record.identity.organizationName}`;
  } else {
    const j = opts.newJob;
    if (!j || !j.organizationId || !j.title || !Number.isInteger(j.recruitmentYear)) throw new ImportInputError("A new job needs an organisation, a title and a year");
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(j.organizationId)) throw new ImportInputError("Organisation ID must be 2–40 lowercase letters, digits or hyphens");
    if (j.govType !== undefined && !["Central Govt", "State Govt", "PSU"].includes(j.govType)) throw new ImportInputError("Choose the government type of the new job");
    organizationId = j.organizationId;
    subject = `${j.title} — ${j.organizationName}`;
  }
  return { record, organizationId, subject, basis };
}

/** A source as read: what came in (with its fingerprint and size, when not computed here from its bytes) and its reading. */
export interface ReadInput {
  input: SourceInput;
  reading: SourceReading;
  obtained: { method: NewRetrieval["method"]; finalUrl: string | null; kind: "PDF" | "HTML" | "TEXT" | "IMAGE"; bytes: Buffer; text: string; pages: number | null;
    sha256?: string; byteSize?: number;
    /** The fingerprint was computed in the admin's browser (a file uploaded in pieces): it can never confirm a match with a server fetch. */
    shaFromBrowser?: boolean };
  /**
   * Scanned pages the AI wrote out from their images (stage B2.4): their
   * tables are read from the transcription, not from the text; `images`
   * says where each page's image can be seen beside what was read from it.
   */
  scan?: { pages: TranscribedPage[]; images?: { jobId: string; sourceNo: number; pages: number[] } };
}

/**
 * From the sources as read to the stored preview: retrievals, vacancy
 * tables, the proposal, warnings and duplicates. The one-request preview and
 * a finished reading job both end here.
 */
export async function assemblePreview(opts: {
  adminId: string; mode: "NEW" | "EXISTING"; newJob?: NewJobInput; apiKey: string | undefined;
  record: RecruitmentRecord | null; organizationId: string; read: ReadInput[];
  /** An existing job: what the preview is made against (resolveTarget), checked again by the save. */
  basis?: JobBasis | null;
  /** Sources by address that could not be fetched or read: said, never read. */
  unavailable?: UnavailableSource[];
  aiFetch?: typeof fetch; aiStats?: { sent: number; retried: number; failed: number };
  /** The checked discovery lead this import comes from (D2), recorded in its meta. */
  lead?: LeadProvenance | null;
  /** D3: an automatic preparation's preview. */
  prepared?: { preparationId: string } | null;
  /** R5: read by code only, as the admin chose (recorded in the meta, said in the review). */
  readMode?: "AI" | "CODE_ONLY";
}) {
  const { record, organizationId, read } = opts;
  const paced = { fetch: opts.aiFetch, stats: opts.aiStats ?? { sent: 0, retried: 0, failed: 0 } };

  // Retrievals: fetches first, so an upload of the same file can point at one.
  const order = [...read].sort((a, b) => (a.obtained.method === "FETCHED" ? 0 : 1) - (b.obtained.method === "FETCHED" ? 0 : 1));
  const sources: ReadSource[] = [];
  for (const r of order) {
    const { input, obtained } = r;
    const research = input.declaredKind === "RESEARCH";
    const originUrl = obtained.finalUrl ?? input.url ?? null;
    const host = hostOf(originUrl);
    const origin = originFor(organizationId, host);
    const sha = obtained.sha256 ?? contentHash(obtained.bytes);
    let authenticity: NewRetrieval["authenticity"] = "UNCONFIRMED";
    let method: NewRetrieval["authenticityMethod"] = null;
    let matched: string | null = null;
    let note: string | null = null;
    if (research) authenticity = "NOT_APPLICABLE";
    else if (obtained.method === "FETCHED") { authenticity = "CONFIRMED"; method = "FETCHED_BY_SERVER"; }
    else if (obtained.method === "UPLOADED" && host && !obtained.shaFromBrowser) {
      matched = sources.find((s) => s.retrieval.method === "FETCHED" && s.retrieval.source.sha256 === sha && s.retrieval.originHost === host)?.retrieval.id
        ?? await findServerFetch(sha, host);
      if (matched) { authenticity = "CONFIRMED"; method = "HASH_MATCHES_SERVER_FETCH"; }
    }
    if (authenticity === "UNCONFIRMED" && host && input.attestation && input.attestation.trim().length >= 10) {
      authenticity = "ATTESTED"; method = "ADMIN_ATTESTED"; note = input.attestation.trim().slice(0, 500);
    }
    const retrieval: NewRetrieval = {
      id: randomUUID(), declaredKind: input.declaredKind, versionLabel: input.versionLabel ?? null, documentDate: input.documentDate ?? null,
      method: obtained.method, originUrl, originHost: host, originRole: research ? "NONE" : origin.role,
      originPurposes: research ? [] : origin.purposes, authenticity, authenticityMethod: method, matchedRetrievalId: matched,
      attestationNote: note,
      source: { sha256: sha, kind: obtained.kind, byteSize: obtained.byteSize ?? obtained.bytes.byteLength, pageCount: obtained.pages,
                text: (obtained.kind === "HTML" ? htmlToText(obtained.text) : obtained.text).slice(0, 1_000_000) },
    };
    sources.push({
      input, retrieval, reading: r.reading, ...(r.scan ? { scan: r.scan } : {}),
      summary: { id: retrieval.id, declaredKind: input.declaredKind, authenticity, originRole: retrieval.originRole,
                 originPurposes: retrieval.originPurposes, label: `${summaryLabel(retrieval, isPrepared(input, retrieval))}${isEvidenceOnly(input) ? " — kept as evidence, not read" : ""}`, versionLabel: input.versionLabel, documentDate: input.documentDate,
                 ...(isPrepared(input, retrieval) ? { prepared: true } : {}), ...(isEvidenceOnly(input) ? { evidenceOnly: true } : {}) },
    });
  }

  // LN Update texts (CMS 2.0 U2): read against the job and merged item by item into its fields. The values are
  // each field's whole value after the change, with every item the text does not mention kept; the ordinary
  // proposal below compares them with the job, so saving goes through the same validators and ticks as any import.
  const updateMerges = new Map<string, UpdateMerge>();
  const updateReadings = new Map<string, UpdateReading>();
  for (const s of sources) {
    if (!s.reading.lnUpdate) continue;
    const job: JobIdentity | undefined = record ? {
      title: record.identity.title.value ?? "", organizationName: record.identity.organizationName, organizationId: record.identity.organizationId,
      notificationNumber: record.identity.notificationNumber?.value ?? null, advertisementNumber: record.identity.advertisementNumber?.value ?? null,
    } : undefined;
    const lnReading = readUpdateText(s.retrieval.source.text, { job });
    updateReadings.set(s.retrieval.id, lnReading);
    const merge = mergeUpdate({ record, reading: lnReading, organizationId });
    s.reading.values = merge.values.flatMap((v) => {
      const stored = editorValue(v.fieldPath, v.value);
      if (stored.ok) return [{ ...v, value: stored.value }];
      s.reading.refused.push({ fieldPath: v.fieldPath, reason: `the editor would refuse it: ${stored.reason}${v.quote ? ` (“${v.quote.slice(0, 300)}”)` : ""}` });
      return [];
    });
    s.reading.links = merge.links;
    s.reading.refused.push(...merge.refusedValues);
    updateMerges.set(s.retrieval.id, merge);
  }

  // Vacancy tables: read from each document's text by code (the AI only for a
  // heading code cannot match), or built from a quoted category split when the
  // document prints no table; then brought into the job's own table by row
  // identity. What was read, merged and left out goes to the preview.
  const tableNotes = new Map<string, unknown>();
  const removals = new Map<string, RemovalReading>();
  for (const s of sources) {
    if (isEvidenceOnly(s.input)) continue; // Fast import C5: kept, never read for tables or removals
    const breakdown = s.reading.values.find((v) => v.fieldPath === "vacancies.breakdown");
    const totalValue = s.reading.values.find((v) => v.fieldPath === "vacancies.total")?.value;
    const splitRows = Array.isArray(breakdown?.value) ? (breakdown!.value as Array<{ post: string; count: number; breakdown?: Record<string, unknown> }>) : [];
    const fallbackPost = (splitRows.length === 1 ? splitRows[0].post : null) ?? opts.newJob?.title ?? record?.identity.title.value ?? "All posts";
    // Scanned pages: their tables come from what the AI wrote out cell by cell, read by code, and join the
    // text tables they continue (or that continue them); those pages are not read again as text.
    // An LN Update's tables are only those of its vacancy section, never its stage or link lines.
    const tableText = updateMerges.get(s.retrieval.id)?.vacancyText ?? s.retrieval.source.text;
    const { table: read, coverage } = tableText.trim()
      ? await readVacancyTables(tableText, { retrievalId: s.retrieval.id, fallbackPost, apiKey: opts.apiKey, fetchFn: paced.fetch,
          ...(s.scan ? { scanPages: s.scan.pages } : {}) })
      : { table: null, coverage: { pages: null, tables: [], unreadLines: [] } as Awaited<ReturnType<typeof readVacancyTables>>["coverage"] };
    const readerProblems = coverage.problems ?? [];
    // Pasted text whose tables code did not read: tables with pipes, tabs or commas, read with the vacancy editor's
    // own paste reader (I2). Each is said in what was read, with its columns as suggested; one whose columns need
    // choosing, or whose lines are not all rows, is not offered, and its lines are listed as not read.
    const pasted = !read && s.retrieval.method === "PASTED" ? readPastedTables(tableText, { retrievalId: s.retrieval.id, prepared: s.summary.prepared === true }) : [];
    const fromPaste = joinPastedTables(pasted.flatMap((t) => (t.table ? [t.table] : [])));
    for (const t of pasted) {
      const offered = !!t.table && !!fromPaste;
      coverage.tables.push({ title: t.title || "a pasted table", pages: [], rows: t.table?.rows.length ?? Math.max(0, t.lines.length - 1), read: offered,
        ...(offered ? {} : { why: t.why ?? "the pasted tables are split differently, so none is offered as the job's table",
          heading: t.lines[0]?.trim() ?? "", lines: t.lines.map((text) => ({ page: null, text: text.trim() })) }), columnsBy: "CODE", columns: t.columns });
      if (!offered) coverage.unreadLines.push(...t.lines.map((text) => ({ page: null, text: text.trim() })));
    }
    // The AI's split is no table where the text pastes one: the admin chooses its columns instead.
    const fromSplit = !read && pasted.length === 0 && breakdown
      ? tableFromSplit(splitRows, typeof totalValue === "number" ? totalValue : null, { retrievalId: s.retrieval.id, page: breakdown.page ?? null, line: breakdown.quote ?? "" }, tableText)
      : null;
    const table = read ?? fromPaste ?? fromSplit;
    let note: Record<string, unknown> = { coverage, from: read ? "tables" : fromPaste ? "pasted" : fromSplit ? "split" : null, ...(readerProblems.length ? { problems: readerProblems } : {}) };
    if (table) {
      // Rows a re-issued notice no longer lists are removed only when every
      // table and line of it was read: a line that was not read may be one of them.
      // A table built from the AI's category split was never read as a table, so it
      // removes nothing: a row it leaves out is not shown to be gone.
      const coverageComplete = !!read && coverage.tables.every((t) => t.read) && coverage.unreadLines.length === 0;
      const corrigendum = s.input.declaredKind === "OFFICIAL_CORRIGENDUM";
      const existingTable = record?.vacancies.table?.value ?? null;
      const merged = mergeTables(existingTable, table, corrigendum || !coverageComplete);
      const removalsHeld = !corrigendum && !coverageComplete && existingTable ? mergeTables(existingTable, table, false).diff.removed.length : 0;
      // A table split differently from the job's is not offered: the job's rows stand, and the
      // document's rows are kept in the note, and said as a warning, to be checked by hand.
      const stored = merged.diff.held.length ? null : editorValue("vacancies.table", merged.table);
      if (stored?.ok) {
        const first = table.rows[0]?.source;
        s.reading.values.push({ fieldPath: "vacancies.table", value: stored.value, quote: first?.line.split("\n").pop() ?? "", page: first?.page ?? null });
      } else if (stored) {
        s.reading.refused.push({ fieldPath: "vacancies.table", reason: `the editor would refuse it: ${stored.reason}` });
      }
      const brief = (r: { at: Record<string, string>; status: string; total?: number; source: { page: number | null } }) => ({ at: r.at, status: r.status, total: r.total ?? null, page: r.source.page });
      note = { ...note, problems: [...readerProblems, ...merged.problems], removalsHeld, diff: {
        added: merged.diff.added.length, changed: merged.diff.changed.length, removed: merged.diff.removed.length, same: merged.diff.same,
        untouchedPosts: merged.diff.untouchedPosts,
        addedRows: merged.diff.added.slice(0, 60).map(brief),
        changedRows: merged.diff.changed.slice(0, 60).map((c) => ({ before: brief(c.before), after: brief(c.after) })),
        removedRows: merged.diff.removed.slice(0, 60).map(brief),
        held: merged.diff.held.length,
        // Every held row, not the first 60: nothing of the document's table is lost from view.
        heldRows: merged.diff.held.map((r) => ({ ...brief(r), line: r.source.line.slice(0, 300),
          cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [table.categories.find((c) => c.key === k)?.label ?? k, v])) })),
        // The held rows' own split (I5), so they can be written out as a table with its column headings.
        ...(merged.diff.held.length ? { heldDimensions: table.dimensions } : {}),
      } };
    }
    // Posts a corrigendum deletes (P2.3): read by code against the job's table (with what this corrigendum's
    // own table adds or changes), checked, and offered as the job's table without them. Never by a guess.
    if (s.input.declaredKind === "OFFICIAL_CORRIGENDUM" && record) {
      const at = s.reading.values.findIndex((v) => v.fieldPath === "vacancies.table");
      const base = at >= 0 ? (s.reading.values[at].value as VacancyTable) : record.vacancies.table?.value ?? null;
      const removal = readRemovals(s.retrieval.source.text, base, { retrievalId: s.retrieval.id });
      if (removal.found > 0) {
        note = { ...note, removal: removalNote(removal, base) };
        removals.set(s.retrieval.id, removal);
        if (removal.table) {
          const stored = editorValue("vacancies.table", removal.table);
          const quote = removal.removals[0].quotes[removal.removals[0].quotes.length - 1];
          if (stored.ok) {
            // A scanned corrigendum's words are the AI's reading of the page image: marked so, to be checked against it.
            const fromImage = !!s.scan?.pages.some((p) => p.page === quote.page);
            const value = { fieldPath: "vacancies.table", value: stored.value, quote: quote.text, page: quote.page, ...(fromImage ? { fromImage: true } : {}) };
            if (at >= 0) s.reading.values[at] = value; else s.reading.values.push(value);
          } else {
            s.reading.refused.push({ fieldPath: "vacancies.table", reason: `the editor would refuse it: ${stored.reason}` });
          }
        }
      }
    }
    tableNotes.set(s.retrieval.id, note);
  }

  // What the job holds now (for an existing job), and its earlier claims.
  let verifiedPaths = new Set<string>();
  let existing: Array<{ id: string; fieldPath: string; value: unknown; superseded: boolean }> = [];
  if (record) {
    const states = await fieldStates(record, Object.keys(FIELD_DEFS));
    const first = await firstImportAt(record.id);
    verifiedPaths = new Set(states.filter((s) => classifyField(s, first).cls === "VERIFIED").map((s) => s.fieldPath));
    existing = (await claimsFor(record.id)).filter((c) => c.kind === "EXTRACTED").map((c) => ({ id: c.id, fieldPath: c.fieldPath, value: c.value, superseded: c.superseded === true }));
  }
  const proposal = buildProposal({
    extractions: sources.map((s) => ({ retrieval: s.summary, values: s.reading.values, links: s.reading.links })),
    // A new job already has what the admin typed (title, maybe the number):
    // a document's heading is offered as a replacement, never ticked over it.
    current: (fieldPath) => record ? { value: fieldValue(record, fieldPath), verified: verifiedPaths.has(fieldPath) }
      : fieldPath === "identity.title" ? { value: opts.newJob?.title, verified: false }
      : fieldPath === "identity.notificationNumber" && opts.newJob?.notificationNumber ? { value: opts.newJob.notificationNumber, verified: false }
      : undefined,
    existingClaims: existing,
    currentLinks: record?.links ?? [],
    today: new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10),
  });
  for (const [retrievalId, merge] of updateMerges) annotateProposal(proposal, merge, retrievalId);
  // CMS 2.0 U3: the LN Update's announcement and supersessions, in the same review. At most one new announcement
  // per save, whatever the number of texts; they are saved through the announcement rules, never as fields.
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  for (const s of sources) {
    const lnReading = updateReadings.get(s.retrieval.id);
    if (!lnReading) continue;
    const stages = s.reading.values.find((v) => v.fieldPath === "examStages")?.value as ExamStage[] | undefined;
    const ann = proposeAnnouncements({ record, reading: lnReading, retrievalId: s.retrieval.id, stages, today, offeredLinks: s.reading.links });
    for (const item of ann.items) {
      const op = (item.value as AnnouncementValue).op;
      if (op === "ADD" && proposal.items.some((i) => isAnnouncementItem(i) && (i.value as AnnouncementValue).op === "ADD")) {
        proposal.warnings.push(`Announcements: “${(item.value as { entry: { title: string } }).entry.title}” is left out: one update saves at most one new announcement.`);
        continue;
      }
      if (proposal.items.some((i) => i.id === item.id)) continue;
      proposal.items.push(item);
    }
    proposal.warnings.push(...ann.warnings);
    // R1: what the grouped Update review shows beside the items.
    const merge = updateMerges.get(s.retrieval.id);
    const SECTION_WORDS: Record<string, string> = {
      examStages: "Exam stages", selection: "Selection process", examPattern: "Exam pattern", syllabus: "Syllabus", links: "Links",
      announcement: "Announcements", fees: "Fees", age: "Age limit", eligibility: "Eligibility", vacancies: "Vacancies",
      dates: "Important dates", howToApply: "How to apply", pay: "Pay",
    };
    const prior = proposal.lnUpdate;
    const notRead = (merge?.warnings ?? []).filter((w) => /^Not read from the text/.test(w));
    proposal.lnUpdate = {
      notRead: [...(prior?.notRead ?? []), ...notRead],
      attention: [...(prior?.attention ?? []), ...(merge?.warnings ?? []).filter((w) => !notRead.includes(w)), ...ann.warnings,
        ...s.reading.refused.map((r) => `${fieldDef(r.fieldPath).label}: not offered — ${r.reason}`)],
      kept: Object.entries(lnReading.sections).filter(([k, v]) => v.state === "OMITTED" && SECTION_WORDS[k]).map(([k]) => SECTION_WORDS[k]),
      header: {
        ...(lnReading.header.updateType ? { updateType: lnReading.header.updateType } : {}), ...(lnReading.header.source ? { source: lnReading.header.source } : {}),
        ...(lnReading.header.sourceDate ? { sourceDate: lnReading.header.sourceDate } : {}), ...(lnReading.header.sourceLink ? { sourceLink: lnReading.header.sourceLink } : {}),
        identity: lnReading.identity.result,
      },
    };
  }
  // R2: an item that saves information the public page cannot show yet says so (fee table rows, an extra Apply portal).
  for (const item of proposal.items) {
    const note = item.action === "MATCHES" ? null : notShownNote(item.fieldPath, item.value, record);
    if (note && !item.flags.includes(note)) item.flags.push(note);
    // U5: a fee table whose rows give the same candidates two fees is never ticked for you.
    if (item.fieldPath === "financial.feeTable" && item.action !== "MATCHES" && Array.isArray(item.value)) {
      const overlaps = feeOverlaps(item.value as FeeRow[]);
      if (overlaps.length) {
        item.flags.push(`needs attention: the rows give the same candidates more than one fee (${overlaps.join("; ")}). Not ticked: check the notice, and correct the rows if it is clear`);
        item.attention = true;
        item.defaultTicked = false;
      }
    }
  }

  // A job with a vacancy table, or a vacancy table in this import, works its
  // total and breakdown out from the table: a figure read for them separately
  // is shown for reference, never ticked to save.
  const tableOffered = proposal.items.some((i) => i.fieldPath === "vacancies.table");
  if (record?.vacancies.table?.value || tableOffered) {
    for (const item of proposal.items) {
      if (item.fieldPath === "vacancies.total" || item.fieldPath === "vacancies.breakdown") {
        item.defaultTicked = false;
        item.flags = [...item.flags, tableOffered ? "worked out from the vacancy table below when it is saved" : "this job has a vacancy table: add the figures there"];
      }
    }
  }
  // The exam pattern: how many papers the notice prints, against how many were read. A partial pattern is
  // never offered as the whole: it is flagged, left unticked, and each paper not read is named with its page.
  for (const s of sources) {
    const pc = s.reading.patternCoverage;
    if (!pc) continue;
    const item = proposal.items.find((i) => i.fieldPath === "examPattern" && i.claims.some((c) => c.retrievalId === s.retrieval.id));
    const missing = pc.tables.filter((t) => !t.read).map((t) => `${t.heading ? `“${t.heading}”` : "a paper"} (page ${t.page ?? "?"})`);
    if (missing.length) {
      proposal.warnings.push(`${s.summary.label}: the notice prints ${pc.expected} exam-pattern table(s); ${pc.read} read. Not read: ${missing.join(", ")}. Enter ${missing.length === 1 ? "it" : "them"} in the editor's exam pattern.`);
      if (item) { item.defaultTicked = false; item.flags = [...item.flags, `incomplete: ${pc.read} of ${pc.expected} papers read — not read: ${missing.join(", ")}`]; }
    } else if (item) {
      item.flags = [...item.flags, `${POSITIVE_FLAG}all ${pc.expected} papers read by code from the notice's tables`];
    }
    // A paper's figures against its printed total: a difference is a warning; a paper that prints no total has
    // nothing to check against, which is said as that, not as a disagreement.
    if (item && pc.problems.length) {
      item.flags = [...item.flags, ...pc.problems.map((p) => /: no printed total under the table$/.test(p)
        ? `${p.replace(/: no printed total under the table$/, "")} prints no total under its table: its questions and marks could not be checked against one`
        : `the figures do not match the printed total — ${p}`)];
    }
  }
  // Tables found but not read, and lines in a table that were not read, are said.
  for (const s of sources) {
    const note = tableNotes.get(s.retrieval.id) as { from?: string | null; coverage?: { tables: Array<{ title: string; pages: number[]; read: boolean; why?: string; columns?: string[] }>; unreadLines: unknown[] } } | undefined;
    for (const t of note?.coverage?.tables.filter((x) => !x.read) ?? []) {
      // A pasted table (no pages) is said with its columns as the paste reader suggested them, for the paste box.
      const pastedTable = s.retrieval.method === "PASTED" && t.pages.length === 0;
      proposal.warnings.push(pastedTable
        ? `A pasted vacancy table${t.title ? ` (“${t.title}”)` : ""} is not offered: ${t.why}. Its columns as suggested: ${(t.columns ?? []).join("; ")}. Its rows are not in this preview: paste it into the vacancy editor's paste box and choose the columns there.`
        : `A vacancy table${t.title ? ` (“${t.title}”)` : ""} on page ${t.pages.join(", ") || "?"} was not read: ${t.why}. Its rows are not in this preview; enter them in the editor's vacancy table.`);
    }
    if (note?.coverage?.unreadLines.length) proposal.warnings.push(`${note.coverage.unreadLines.length} line(s) inside a vacancy table could not be read as rows; check them in the preview.`);
  }
  // A table split differently from the job's: nothing of it is offered, so its figures are said here in full,
  // to be checked by hand. A table offered that removes rows says how many, on the item itself.
  for (const s of sources) {
    const note = tableNotes.get(s.retrieval.id) as { problems?: string[]; diff?: { removed: number; held?: number; heldRows?: Array<{ at: Record<string, string>; status: string; total: number | null; page: number | null; cells: Record<string, number> }> } } | undefined;
    if (note?.diff?.held) {
      const rows = note.diff.heldRows!.map((r) => `${Object.values(r.at).join(" › ")} — ${r.total ?? r.status.toLowerCase()}${Object.keys(r.cells).length ? ` (${Object.entries(r.cells).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}${r.page ? `, page ${r.page}` : ""}`);
      proposal.warnings.push(`${s.summary.label}: ${note.problems?.find((p) => /^The job's table is split by/.test(p)) ?? "its vacancy table is split differently from the job's."} Its figures: ${rows.join("; ")}.`);
    }
    const removed = note?.diff?.removed ?? 0;
    const item = removed > 0 ? proposal.items.find((i) => i.fieldPath === "vacancies.table" && i.claims.some((c) => c.retrievalId === s.retrieval.id)) : undefined;
    if (item) item.flags = [...item.flags, `Proposes removing ${removed} row${removed === 1 ? "" : "s"} the job has now: this document gives ${removed === 1 ? "its post's" : "their posts'"} table in full and no longer lists ${removed === 1 ? "it" : "them"}`];
  }
  // A corrigendum's deletion: the job's table without the posts is offered unticked, saying exactly what goes;
  // one that could not be matched for certain removes nothing, and says why.
  for (const s of sources) {
    const removal = removals.get(s.retrieval.id);
    if (!removal) continue;
    if (removal.table) {
      const item = proposal.items.find((i) => i.fieldPath === "vacancies.table" && i.claims.some((c) => c.retrievalId === s.retrieval.id));
      const what = removal.removals.map((r) => `${r.post} (${r.count} post${r.count === 1 ? "" : "s"}${r.table ? `, table ${r.table}` : ""}${r.serial ? `, serial ${r.serial}` : ""}${r.readAs ? `; its name was read as “${r.readAs}” — check it on the page` : ""})`).join("; ");
      if (item) {
        item.defaultTicked = false;
        item.flags = [...item.flags, `removes what the corrigendum deletes: ${what} — every figure in ${removal.removals.length === 1 ? "its rows goes with it" : "their rows goes with them"}${removal.total ? `; the total becomes ${removal.total.before} − ${removal.total.removed} = ${removal.total.after}, as printed` : ""}. Tick to remove; the table before is kept in its history and can be restored.`];
      }
    } else if (removal.refused.length > 0) {
      proposal.warnings.push(`${s.summary.label} deletes ${removal.found === 1 ? "a post" : "posts"}, but nothing is removed: ${removal.refused.map((x) => `${x.reason} (“${x.quote.slice(0, 160)}”)`).join("; ")}. Check the corrigendum and remove ${removal.found === 1 ? "it" : "them"} in the job editor if it means that.`);
    }
  }

  // Pages the whole-text reading did not read are said, page range by page range.
  for (const s of sources) {
    const cov = s.reading.readingCoverage;
    if (!cov) continue;
    const unread = cov.batches.filter((b) => b.status !== "read");
    if (cov.mode === "batches" && unread.length > 0) {
      proposal.warnings.push(`${s.summary.label}: pages ${unread.map((b) => b.first === b.last ? `${b.first}` : `${b.first}–${b.last}`).join(", ")} of ${cov.pages} were not read (${[...new Set(unread.map((b) => b.reason))].join("; ")}). What those pages state is missing from this preview.`);
    }
    for (const u of cov.unavailable ?? []) {
      proposal.warnings.push(`${s.summary.label}: ${u.first === u.last ? `page ${u.first}` : `pages ${u.first}–${u.last}`} of ${cov.pages} ${u.reason === "not uploaded" ? "were not uploaded" : `could not be read (${u.reason})`}. What those pages state is missing from this preview.`);
    }
    if (cov.suspectPages?.length) {
      proposal.warnings.push(`${s.summary.label}: on scanned ${cov.suspectPages.length === 1 ? "page" : "pages"} ${cov.suspectPages.join(", ")} the AI found almost nothing, twice. Something printed there may be missing from this preview: check the ${cov.suspectPages.length === 1 ? "page" : "pages"}.`);
    }
    if (cov.noTextPages.length > 0) {
      proposal.warnings.push(`${s.summary.label}: pages ${cov.noTextPages.join(", ")} have no text (scanned pages); they were not read.`);
    }
  }
  // Spellings the AI thinks are misprinted on scanned pages: kept as printed, the suggestions said, never applied (B2.6).
  for (const s of sources) {
    for (const p of s.scan?.pages ?? []) {
      if (!p.corrections?.length) continue;
      proposal.warnings.push(`${s.summary.label}: on scanned page ${p.page} the AI suggests other spellings for ${p.corrections.length === 1 ? "a word" : "words"} — kept exactly as printed; apply a suggestion only if the notice means it: ${p.corrections.map((c) => `“${c.printed}” → “${c.suggested}”`).join("; ")}.`);
    }
  }
  // Sources that could not be read come first: nothing of them is in this preview, nor kept as a source of the job.
  proposal.warnings.unshift(...(opts.unavailable ?? []).map((u) =>
    `${u.url} (${KIND_LABEL[u.declaredKind] ?? u.declaredKind}) could not be read: ${u.reason.replace(/\.$/, "")}. Nothing from it is in this preview, and it is not kept as a source. To add it, download it and upload it, or copy its text and paste it.`));

  // Fast import D1: the text prints an age limit and no age was read from it — said at the top, never left out quietly.
  const ageNotRead = proposal.items.some((i) => i.fieldPath === "age") ? undefined
    : sources.flatMap((s) => s.reading.refused ?? []).find((r) => r.fieldPath === "age" && r.reason.startsWith(AGE_NOT_READ));
  if (ageNotRead) {
    proposal.warnings.unshift(`Age limit not read: the text gives an age limit, but code could not read any age from it, so this draft would have no age limit. Enter the age limits from the notice in the job editor before publishing. (${ageNotRead.reason.slice(AGE_NOT_READ.length + 2).replace(/ — enter .*$/, "")})`);
  }

  // Fast import C7: a prepared package read by code only — values that pass its checks start ticked, the rest are
  // left for the admin with the reason said; nothing replacing a value already on the job is ticked here.
  const packageCheck = opts.readMode === "CODE_ONLY" && sources.some((s) => s.summary.prepared === true) && sources.every((s) => !s.reading.lnUpdate)
    ? applyPackageChecks(proposal, {
        notRead: ageNotRead ? ["the age limit"] : [],
        organizationId,
        // D2: the job's notification number: the record's, the admin's, or the one read and offered ticked.
        notificationNumber: opts.record?.identity.notificationNumber?.value ?? opts.newJob?.notificationNumber
          ?? (proposal.items.find((i) => i.fieldPath === "identity.notificationNumber" && !i.conflict && i.defaultTicked)?.value as string | undefined) ?? null,
      }) : null;
  if (packageCheck) proposal.warnings.unshift(...packageCheck.notes);

  // Keys for the duplicate lock and check of a new job.
  let identityKey: string | null = null;
  let orgYearKey: string | null = null;
  let duplicates: unknown[] = [];
  if (opts.mode === "NEW") {
    const j = opts.newJob!;
    // Only a number offered ticked: one code doubts (I4) is no identity, so it cannot make an unrelated job a duplicate.
    // The organisation-and-year check still runs; a doubtful number the admin ticks is checked when it is saved.
    const extractedNumber = proposal.items.find((i) => i.fieldPath === "identity.notificationNumber" && !i.conflict && i.defaultTicked)?.value as string | undefined;
    identityKey = normalizeNotifNum(j.notificationNumber || extractedNumber) ?? null;
    orgYearKey = `${j.organizationId}:${j.recruitmentYear}`;
    const rows = await sql`SELECT public.cms_job_duplicates(${identityKey}, ${j.organizationId}, ${j.recruitmentYear}::int) AS d`;
    duplicates = (typeof rows[0].d === "string" ? JSON.parse(rows[0].d) : rows[0].d) as unknown[];
  }

  const importId = randomUUID();
  const stored = {
    ...proposal,
    meta: {
      mode: opts.mode,
      newJob: opts.newJob ?? null,
      ...(opts.basis ? { basis: opts.basis } : {}),
      sources: sources.map((s) => ({ ...s.summary, method: s.retrieval.method, originUrl: s.retrieval.originUrl,
        notFound: s.reading.notFound, refused: s.reading.refused, summary: s.reading.summary,
        ...(s.reading.articleSkipped ? { articleSkipped: s.reading.articleSkipped } : {}),
        vacancyTables: tableNotes.get(s.retrieval.id) ?? null, reading: s.reading.readingCoverage ?? null, ...(s.reading.patternCoverage ? { pattern: s.reading.patternCoverage } : {}),
        ...(s.scan?.images ? { pageImages: s.scan.images } : {}) })),
      duplicates,
      ...(opts.unavailable?.length ? { unavailable: opts.unavailable } : {}),
      aiRequests: { ...paced.stats },
      // R5: the admin chose to read prepared text by code only: no AI request was made for this preview.
      ...(opts.readMode === "CODE_ONLY" ? { readBy: "CODE" as const } : {}),
      ...(packageCheck ? { packageCheck: { ticked: packageCheck.ticked, unticked: packageCheck.unticked } } : {}),
      // Vacancy figures held rather than offered (I5). Counted here, on the server, so a preview holding only them
      // can still be saved as a draft (G1): its figures then wait in the job's vacancy editor, added only from there.
      heldTables: sources.reduce((n, s) => n + heldTablesOf(tableNotes.get(s.retrieval.id) ?? null, s.summary as unknown as Parameters<typeof heldTablesOf>[1]).length, 0),
      // D2: the lead it was made from, checked on the server (checkLeadForImport). Read again at apply.
      ...(opts.lead ? { leadId: opts.lead.id, lead: { key: opts.lead.key, title: opts.lead.title, kind: opts.lead.kind, linkKind: opts.lead.linkKind } } : {}),
      // D3: made automatically for the admin to review; research until the admin checks the official notice.
      ...(opts.prepared ? { prepared: { by: "discovery-preparation", preparationId: opts.prepared.preparationId, at: new Date().toISOString() } } : {}),
    },
  };
  await storePreview({
    importId, mode: opts.mode, recruitmentId: record?.id ?? null, baseRevision: record?.recordRevision ?? null,
    identityKey, orgYearKey, proposal: stored, adminId: opts.adminId, retrievals: sources.map((s) => s.retrieval),
  });
  return { importId, proposal: stored, duplicates };
}

export async function applyImportFlow(opts: {
  importId: string;
  adminId: string;
  selected: string[];
  confirmReplaceVerified: boolean;
  override: { reason: string } | null;
  /** D2: the admin chose to save without recording the lead this import came from, and said why. */
  withoutLeadLink?: { reason: string } | null;
}) {
  const imp = await getImport(opts.importId);
  if (!imp) throw new ImportInputError("Import not found", 404);
  // CMS 2.0 U3/R1: ticked announcement items are not fields. They are worked out with the announcement rules
  // (supersede) and saved in the SAME transaction as the fields (applyImportWithAnnouncements): all or nothing.
  const annItems = imp.proposal.items.filter((i) => isAnnouncementItem(i) && opts.selected.includes(i.id));
  const annIds = new Set(annItems.map((i) => i.id));
  const fieldSelected = opts.selected.filter((id) => !annIds.has(id));
  const stagesTicked = (ids: string[]) => imp.proposal.items.some((i) => i.fieldPath === "examStages" && ids.includes(i.id));
  if (imp.status === "APPLIED") {
    const recruitmentId = String(imp.result?.recruitmentId);
    // Saved once already, fields and announcements together: a repeat only reports, and never writes again.
    if (annItems.length && imp.mode === "EXISTING") {
      const job = await getRecruitmentById(recruitmentId);
      const w = job ? announcementWrite(job.updates ?? [], annItems.map((i) => i.value as AnnouncementValue), { adminId: opts.adminId, today: indiaToday(), stagesTicked: true }) : null;
      const there = !!w && w.ok && w.write.nothingToDo;
      return { recruitmentId, replayed: true, announcements: there ? { saved: true, done: [] } : { saved: false, done: [], error: "These announcements are not on the job: the job changed since. Make a new preview." } };
    }
    return { recruitmentId, replayed: true };
  }
  if (imp.status !== "PREVIEWED") throw new ImportInputError("This import was discarded or has expired", 409);
  if (Date.now() - Date.parse(imp.createdAt) > 7 * 86_400_000) throw new ImportInputError("This preview is more than 7 days old. Make a new one.", 409);

  const meta = (imp.proposal as unknown as { meta: { newJob: NewJobInput | null; sources: Array<{ label: string }>; basis?: JobBasis; leadId?: string; lead?: { linkKind?: string } } }).meta;
  const leadLink = await leadLinkForApply({ importId: opts.importId, mode: imp.mode, meta, adminId: opts.adminId, withoutLeadLink: opts.withoutLeadLink ?? null });
  // D3: a prepared import saved by the admin: its preparation is marked used in the save's own transaction.
  const extra = (meta as { prepared?: unknown }).prepared && (await prepareState()).state === "READY" ? [preparationUsedStatement(opts.importId, opts.adminId)] : [];
  let record: RecruitmentRecord;
  let slug: string | undefined;
  let annWrite: { before: unknown[]; after: unknown[]; done: string[] } | null = null;
  let editing: EditingStep | undefined;
  if (imp.mode === "EXISTING") {
    const r = await getRecruitmentById(imp.recruitmentId!);
    if (!r) throw new ImportInputError("Job not found", 404);
    record = r;
    // The job's editing state is settled inside the save's transaction (repository, EditingStep). A live job is
    // opened for editing there, as "Open for editing" does, which only the owner or an authorised publisher may do.
    // What the preview was made against. A preview stored before this check existed has none: made again.
    const basis = meta.basis;
    if (!basis) throw new ImportInputError("This preview was made before the current checks. Make a new preview.", 409);
    const madeLive = basis.draftState === "PUBLISHED";
    // A preview made on a job open for editing is never saved into a job published since: the published version
    // is what the owner last approved, so the update is reviewed again against it (a new preview).
    if (record.draftState === "PUBLISHED" && !madeLive) {
      throw new ImportApplyError("STALE", "The job was published after this preview was made. Nothing was saved. Make a new preview.");
    }
    if (record.draftState === "PUBLISHED") {
      if (!isPublisher(opts.adminId)) {
        await logPublicationRefusal({ recruitmentId: record.id, adminId: opts.adminId, action: "REVERT", reason: "NOT_A_PUBLISHER" });
        throw new ImportInputError(`This job is live, and saving opens it for editing. ${notAPublisherMessage(opts.adminId)}`, 403);
      }
      editing = { kind: "open", recruitmentId: record.id, importId: opts.importId, uncoveredKey: basis.uncoveredKey };
    } else if (record.draftState === "DRAFT" || record.draftState === "APPROVED") {
      editing = { kind: "editable", recruitmentId: record.id, uncoveredKey: basis.uncoveredKey };
    } else {
      throw new ImportInputError("This job is archived, so nothing can be saved into it", 409);
    }
    // Worked out before anything is saved, so a foreseeable refusal saves nothing at all.
    if (annItems.length) {
      const check = announcementWrite(record.updates ?? [], annItems.map((i) => i.value as AnnouncementValue), { adminId: opts.adminId, today: indiaToday(), stagesTicked: stagesTicked(fieldSelected) });
      if (!check.ok) throw new ImportInputError(check.error, 409);
      if (!check.write.nothingToDo) annWrite = { before: record.updates ?? [], after: check.write.after, done: check.write.done };
    }
  } else {
    const j = meta.newJob!;
    // What the admin typed for the new job: the title and, when given, the notice number. The preview counted the
    // typed number as the job's current value ("same as the job has now"), so the new job must hold it too.
    const typedNumber = j.notificationNumber?.trim();
    record = blankRecord({
      organizationId: j.organizationId, organizationName: j.organizationName, govType: j.govType, recruitmentYear: j.recruitmentYear,
      title: { value: j.title, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true },
      ...(typedNumber ? { notificationNumber: { value: typedNumber, status: "PENDING", evidenceIds: [], conflict: false, manuallyEdited: true } } : {}),
    } as RecruitmentRecord["identity"], opts.adminId);
    slug = buildSlug(j.organizationId, j.title, j.recruitmentYear);
    // A new job: its announcement is part of the one insert.
    if (annItems.length) {
      const w = announcementWrite([], annItems.map((i) => i.value as AnnouncementValue), { adminId: opts.adminId, today: indiaToday(), stagesTicked: stagesTicked(fieldSelected) });
      if (!w.ok) throw new ImportInputError(w.error, 409);
      record = { ...record, updates: w.write.after };
    }
  }
  const payload = buildApplyPayload({
    record, proposal: imp.proposal, selected: fieldSelected, confirmReplaceVerified: opts.confirmReplaceVerified,
    adminId: opts.adminId, sourceLabel: meta.sources.map((s) => s.label).join("; ").slice(0, 300), slug,
  });
  // A notice number the admin ticks that the preview did not check (one code doubted, so it was no identity there):
  // checked for a job with the same number now, before saving, with the same override rule as the save's own check.
  if (imp.mode === "NEW") {
    const chosen = imp.proposal.items.find((i) => i.fieldPath === "identity.notificationNumber" && opts.selected.includes(i.id))?.value;
    const key = typeof chosen === "string" ? normalizeNotifNum(chosen) ?? null : null;
    if (key && key !== imp.identityKey && (opts.override?.reason.trim().length ?? 0) < 10) {
      const j = meta.newJob!;
      const rows = await sql`SELECT public.cms_job_duplicates(${key}, ${j.organizationId}, ${j.recruitmentYear}::int) AS d`;
      const dups = ((typeof rows[0].d === "string" ? JSON.parse(rows[0].d) : rows[0].d) as Array<{ reason: string }>).filter((d) => d.reason === "notification_number");
      if (dups.length > 0) throw new ImportApplyError("DUPLICATE", "A job for this notification, or for this organisation and year, already exists.", dups);
    }
  }
  const heldTables = Number((imp.proposal as unknown as { meta?: { heldTables?: number } }).meta?.heldTables ?? 0);
  if (imp.mode === "EXISTING" && annWrite) {
    // Fields (if any) and announcements in one transaction; announcements alone mark the import applied themselves.
    const fieldsToo = fieldSelected.length > 0 || heldTables > 0;
    const done = annWrite.done;
    const result = await applyImportWithAnnouncements({
      importId: opts.importId, adminId: opts.adminId, recruitmentId: record.id, fieldSelected: fieldsToo ? fieldSelected : null,
      override: opts.override, payload: fieldsToo ? payload : null,
      announcements: { ...annWrite, itemIds: annItems.map((i) => i.id), reason: `LN Update (import ${opts.importId}): ${done.join("; ")}`.slice(0, 500) },
      editing, leadLink, extra,
    }).catch((err) => committedAnyway(opts.importId, err));
    return { ...result, ...openedFlag(editing, result), announcements: { saved: true, done } };
  }
  if (imp.mode === "EXISTING" && annItems.length && fieldSelected.length === 0 && heldTables === 0) {
    // Every ticked announcement is already on the job (saved before): nothing to write, and a live job stays as it is.
    return { recruitmentId: record.id, replayed: true, announcements: { saved: true, done: [] } };
  }
  const result = await applyImport({ importId: opts.importId, adminId: opts.adminId, selected: fieldSelected, override: opts.override, payload, editing, leadLink, extra })
    .catch((err) => committedAnyway(opts.importId, err));
  const out = { ...result, ...openedFlag(editing, result) };
  return annItems.length ? { ...out, announcements: { saved: true, done: imp.mode === "NEW" ? annItems.map((i) => i.label) : [] } } : out;
}

/**
 * D2: what the save records about the lead the import came from. Linkage off, or no lead: nothing, as before. Linkage
 * on: the lead is read again; if it fits, its outcome is written in the save's own transaction. If the links table is
 * not as expected, or the lead no longer fits (deleted, dismissed, another kind), the save is refused, said why, unless
 * the admin explicitly chose to save without recording the lead; that choice is itself recorded on the job.
 */
async function leadLinkForApply(o: { importId: string; mode: "NEW" | "EXISTING"; meta: { leadId?: string; lead?: { linkKind?: string } }; adminId: string; withoutLeadLink: { reason: string } | null }): Promise<LeadLinkSpec | undefined> {
  if (!o.meta.leadId) return undefined;
  const state = await linkage();
  if (state.state === "OFF") return undefined;
  const skipped = (why: string): LeadLinkSpec => {
    if (!o.withoutLeadLink || o.withoutLeadLink.reason.trim().length < 10) {
      throw new ImportApplyError(state.state === "UNAVAILABLE" ? "LEAD_LINK_UNAVAILABLE" : "LEAD_INVALID",
        `This import came from a lead in New jobs found, and ${why}, so nothing was saved. Save it without recording the lead (say why), or stop and look at the lead first.`);
    }
    return { skip: { leadId: o.meta.leadId!, why, reason: o.withoutLeadLink.reason.trim().slice(0, 500) } };
  };
  if (state.state === "UNAVAILABLE") return skipped("the lead links table is not as expected");
  const checked = await checkLeadForImport(o.meta.leadId, o.mode);
  if (!checked.ok) return skipped(checked.why);
  if (o.meta.lead?.linkKind && o.meta.lead.linkKind !== checked.lead.linkKind) return skipped("the lead's kind changed since the preview");
  return { link: { leadId: checked.lead.id, kind: checked.lead.linkKind } };
}

/** Said on the saved screen: this save opened the live job for editing (visitors keep the live version). */
function openedFlag(editing: EditingStep | undefined, result: { replayed: boolean }): { openedForEditing?: true } {
  return editing?.kind === "open" && !result.replayed ? { openedForEditing: true } : {};
}

/**
 * R2: a save whose answer never arrived (the network dropped after the database committed), or a second click racing
 * the first, can fail here although the save happened. The import's own state is the truth: if it is applied, the
 * save stands and this answers as a repeat would, with nothing written again; otherwise the error is the answer.
 */
async function committedAnyway(importId: string, err: unknown): Promise<{ recruitmentId: string; replayed: boolean; recovered: true }> {
  const now = await getImport(importId).catch(() => null);
  if (now?.status === "APPLIED" && now.result?.recruitmentId) return { recruitmentId: String(now.result.recruitmentId), replayed: true, recovered: true };
  throw err;
}

const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export { getImport };

/**
 * Discards a preview. A prepared one (D3) has its preparation marked discarded in the same transaction, so the lead
 * never waits on a preview that is gone. With preparation off, the discard is exactly as before.
 */
export async function discardImport(importId: string): Promise<boolean> {
  const imp = await getImport(importId).catch(() => null);
  const prepared = !!(imp?.proposal as { meta?: { prepared?: unknown } } | undefined)?.meta?.prepared;
  if (!prepared || (await prepareState()).state !== "READY") return discardStoredImport(importId);
  const [rows] = await sql.transaction([
    sql`UPDATE recruitment_imports SET status = 'DISCARDED' WHERE import_id = ${importId} AND status = 'PREVIEWED' RETURNING import_id`,
    preparationDiscardedStatement(importId),
  ]);
  return (rows as unknown as unknown[]).length > 0;
}

// ─── Held vacancy figures (I5) ────────────────────────────

/**
 * The vacancy figures the job's applied imports held rather than offered, newest import first, each with whether the
 * job's saved table now holds its rows. Read from the stored previews, which are never changed.
 */
export async function heldTablesForJob(record: RecruitmentRecord) {
  const saved = record.vacancies.table?.value?.rows ?? [];
  const out: Array<HeldTable & { importId: string; appliedAt: string; status: HeldStatus; added: number; of: number }> = [];
  for (const imp of await appliedImportsFor(record.id)) {
    const sources = ((imp.proposal.meta as { sources?: Array<{ id: string; label: string; declaredKind: string; prepared?: boolean; vacancyTables?: HeldNote | null }> } | undefined)?.sources) ?? [];
    for (const s of sources) {
      for (const h of heldTablesOf(s.vacancyTables, s, `${imp.importId}:`)) out.push({ ...h, importId: imp.importId, appliedAt: imp.appliedAt, ...heldStatus(h, saved) });
    }
  }
  return out;
}

// ─── The check list and decisions ─────────────────────────

export interface CheckRow extends FieldVerdict {
  tier?: "A" | "B";
  value: unknown;
  latestRevisionId: string | null;
  decisionId: string | undefined;
  /** What each source said about the field, and the stored evidence the check form can start from (G2). */
  evidence: FieldEvidence;
}

export async function checksFor(record: RecruitmentRecord) {
  const imported = await isImportedJob(record.id);
  const [states, first, retrievals] = await Promise.all([fieldStates(record, CRITICAL_FIELDS), firstImportAt(record.id), retrievalsFor(record.id)]);
  const tableTotal = await tableTotalContext(record, first);
  const gate = publishGate(states, first, tableTotal);
  // Each document's name and kept text, to show and test the stored quotes (G2). The text stays on the server.
  const docs = retrievals.map((r) => ({ ...r, name: docLabel(r) }));
  const texts = new Map<string, string>(retrievals.length === 0 ? [] : (await sql`
    SELECT r.id, s.text FROM recruitment_source_retrievals r JOIN recruitment_sources s ON s.id = r.source_id
    WHERE r.id = ANY(${retrievals.map((r) => r.id)}::uuid[])`).map((r) => [String(r.id), String(r.text ?? "")] as [string, string]));
  const rows: CheckRow[] = gate.verdicts.map((v) => {
    const s = states.find((x) => x.fieldPath === v.fieldPath)!;
    const evidence = fieldEvidence(s, fieldDef(v.fieldPath).purpose, docs, texts);
    // A total worked out from the vacancy table, and the table itself, are checked by their own routes (Stage C):
    // the printed line or the whole-table check. Their evidence is shown, never put in the form.
    const ownRoute = v.fieldPath === TABLE_PATH || (v.fieldPath === "vacancies.total" && !!tableTotal);
    return { ...v, tier: fieldDef(v.fieldPath).tier, value: s.value, latestRevisionId: s.latestRevisionId, decisionId: effectiveDecision(s)?.id,
      evidence: ownRoute ? { ...evidence, prefill: null, suggestions: [] } : evidence };
  });
  // Every imported field's state, for the editor's badges (critical or not).
  // Derived from the claims and the field's current revision; the field's own
  // CMS status is left as it is.
  const fields: Record<string, string> = {};
  if (imported) {
    const all = await fieldStates(record, Object.keys(FIELD_DEFS).filter((p) => !p.startsWith("links#") && p !== "identity.title"));
    for (const s of all) if (s.hasValue || s.claims.length > 0) fields[s.fieldPath] = classifyField(s, first, tableTotal).cls;
    for (const r of rows) fields[r.fieldPath] = r.cls;
  }
  // How a total worked out from the table can be checked, for the check list to show (read only, C3 step 1).
  const totalView = tableTotal && typeof record.vacancies.total?.value === "number"
    ? tableTotalView(tableTotal.table, tableTotal.derived, record.vacancies.total.value, tableTotal.docs) : null;
  // What the whole-table check needs (C3 step 3, S1): the documents with their standing and pages, and the rows to compare.
  const tableValue = record.vacancies.table?.value;
  const needs = tableValue && tableValue.rows?.length ? tableCheckNeeds(tableValue, tableTotal?.docs ?? await docStandings(record.id)) : null;
  return { imported, ok: gate.ok, rows, blockers: gate.blockers.map((b) => b.fieldPath), retrievals: docs, fields, tableCheck: await tableCheckFor(record), tableTotal: totalView,
    tableNeeds: needs && !("error" in needs) ? needs : null, tableNeedsError: needs && "error" in needs ? needs.error : null };
}

/**
 * Whether the job's vacancy table stands checked against the notice (Stage C, C1): a decision on the whole
 * table, bound to its latest revision, not revoked, and made on the table exactly as it is now.
 */
export async function tableCheckFor(record: RecruitmentRecord): Promise<{ checked: boolean; decisionId: string | null; pages: number[]; revisionId: string | null }> {
  const table = record.vacancies.table?.value ?? null;
  const [state] = await fieldStates(record, [TABLE_PATH]);
  const revisionId = state?.latestRevisionId ?? null;
  const d = state ? effectiveDecision(state) : undefined;
  if (!table || !d || d.kind !== "ADMIN_VERIFIED" || valueHash(comparable(TABLE_PATH, d.value)) !== valueHash(comparable(TABLE_PATH, table))) {
    return { checked: false, decisionId: null, pages: [], revisionId };
  }
  const scope = (await sql`SELECT review_scope FROM recruitment_field_claims WHERE id = ${d.id}`)[0]?.review_scope as { pages?: number[] } | null | undefined;
  return { checked: true, decisionId: d.id, pages: scope?.pages ?? [], revisionId };
}

/** The publish gate for one job: only imported jobs are gated. */
export async function publishGateFor(record: RecruitmentRecord): Promise<{ gated: boolean; ok: boolean; blockers: FieldVerdict[]; verdicts: FieldVerdict[] }> {
  if (!(await isImportedJob(record.id))) return { gated: false, ok: true, blockers: [], verdicts: [] };
  const first = await firstImportAt(record.id);
  const gate = publishGate(await fieldStates(record, CRITICAL_FIELDS), first, await tableTotalContext(record, first));
  return { gated: true, ...gate };
}

/**
 * When Total Vacancies is worked out from the job's vacancy table, what its class depends on (Stage C, C2):
 * the table, how the total was worked out, the whole-table check, and any conflict open on the table.
 * Null for a job whose total is entered on its own, which is classified as before.
 */
export async function tableTotalContext(record: RecruitmentRecord, first: string | null): Promise<TableTotalContext | null> {
  const table = record.vacancies.table?.value ?? null;
  const derived = record.vacancies.total?.derived;
  if (!table || !derived || derived.from !== TABLE_PATH) return null;
  const [check, [tableState]] = await Promise.all([tableCheckFor(record), fieldStates(record, [TABLE_PATH])]);
  const tableConflict = record.vacancies.table?.conflict === true || (!!tableState && classifyField(tableState, first).cls === "CONFLICTING");
  return { table, derived: { basis: derived.basis, complete: derived.complete, fingerprint: derived.fingerprint }, tableChecked: check.checked, tableConflict, docs: await docStandings(record.id) };
}

/**
 * Each document the job brought in, as the server judges it (Stage C, C2.1): its kind, and whether it can be
 * official evidence for the vacancy table. The same tests a decision's own document must pass: confirmed or
 * attested, from the recruiting body or a partner listed for this purpose, and not declared research.
 * Being named in a check never changes this.
 */
/**
 * A document's name for the screen, telling two documents of the same body apart: where it is from, what it
 * is, its kind, and its file or page name ("ibps.in — notification, PDF (CRP-XV.pdf)").
 */
function docLabel(r: { originHost: string | null; originUrl: string | null; versionLabel: string | null; declaredKind: string; contentKind: string }): string {
  const what = r.versionLabel ?? r.declaredKind.replace("OFFICIAL_", "").toLowerCase().replace(/_/g, " ");
  const kind = r.contentKind === "PDF" ? "PDF" : r.contentKind === "HTML" ? "web page" : r.contentKind === "TEXT" ? "text" : "image";
  let file = "";
  try { file = r.originUrl ? decodeURIComponent(new URL(r.originUrl).pathname.split("/").filter(Boolean).pop() ?? "") : ""; } catch { file = ""; }
  return `${r.originHost ?? "pasted"} — ${what}, ${kind}${file ? ` (${file})` : ""}`;
}

export async function docStandings(recruitmentId: string): Promise<DocStandings> {
  const out: DocStandings = {};
  for (const r of await retrievalsFor(recruitmentId)) {
    out[r.id] = {
      kind: r.contentKind,
      name: docLabel(r),
      sha256: r.sha256 ?? null,
      originUrl: r.originUrl ?? null,
      eligible: (r.authenticity === "CONFIRMED" || r.authenticity === "ATTESTED") && r.declaredKind !== "RESEARCH"
        && authorityCovers(r.originRole, r.originPurposes, "recruitment_rules"),
    };
  }
  return out;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export async function decide(opts: {
  recruitmentId: string;
  adminId: string;
  fieldPath: string;
  kind: "ADMIN_VERIFIED" | "ADMIN_NOT_APPLICABLE" | "ADMIN_NOT_STATED" | "ADMIN_NOT_YET_OPEN";
  retrievalId: string;
  page: number | null;
  quote: string | null;
  tableCell: { page?: number; row?: string; column?: string; text: string } | null;
  reviewScope: { whole_document?: boolean; pages?: number[]; sections?: string[] } | null;
  justification: string | null;
  publicNote: string | null;
  seen: { revisionId: string | null; decisionId: string | null };
  /** "Link not released yet" (ADMIN_NOT_YET_OPEN) only: the two dates kept apart, the place, the reviewer's statement. */
  linkLater?: { linkReleaseOn: string | null; applicationsOpenOn: string | null; where: string | null; reviewerConfirmed: boolean } | null;
}) {
  if (!(opts.fieldPath in FIELD_DEFS)) throw new ImportInputError("Unknown field");
  const record = await getRecruitmentById(opts.recruitmentId);
  if (!record) throw new ImportInputError("Job not found", 404);
  if (record.draftState !== "DRAFT" && record.draftState !== "APPROVED") throw new ImportInputError("Open the job for editing first", 409);
  // "Link not released yet" (revision 3, §2): the Apply Online link only, never with a link on the job, the
  // notice's own words, a reason and the reviewer's statement; the dates kept apart. Page and document below.
  let linkLaterValue: LinkLaterValue | null = null;
  if (opts.kind === "ADMIN_NOT_YET_OPEN") {
    if (opts.fieldPath !== LINK_LATER_FIELD) throw new ImportInputError("“Link not released yet” is recorded on the Apply Online link only");
    if (record.links.some((l) => l.type === "APPLY_ONLINE")) throw new ImportInputError("This job has an Apply Online link: verify that link against the official notice instead.");
    if (!opts.quote) throw new ImportInputError("Copy the notice's words that say the application link will be released later.");
    if ((opts.justification ?? "").trim().length < 10) throw new ImportInputError("Say why, in at least 10 characters (kept in the history).");
    if (opts.publicNote) throw new ImportInputError("The public words for this are written from the notice's dates; no other words are taken.");
    const l = opts.linkLater ?? { linkReleaseOn: null, applicationsOpenOn: null, where: null, reviewerConfirmed: false };
    // The job's own "Applications open" date counts only when it is verified against this same notice.
    const [openState] = await fieldStates(record, ["dates.applicationOpenDate"]);
    const openDecision = openState ? effectiveDecision(openState) : undefined;
    const verifiedOpenDate = openDecision?.kind === "ADMIN_VERIFIED" && openDecision.retrievalId === opts.retrievalId && typeof openState.value === "string" ? openState.value.slice(0, 10) : null;
    const checked = checkLinkLater({ quote: opts.quote, linkReleaseOn: l.linkReleaseOn, applicationsOpenOn: l.applicationsOpenOn, where: l.where, reviewerConfirmed: l.reviewerConfirmed === true, verifiedOpenDate });
    if (!checked.ok) throw new ImportInputError(checked.error);
    linkLaterValue = checked.value;
  }
  // The vacancy table is checked as a whole, against every page it comes from (Stage C, C1).
  let reviewScope = opts.reviewScope;
  if (opts.fieldPath === TABLE_PATH) {
    const t = tableCheckScope({ kind: opts.kind as "ADMIN_VERIFIED" | "ADMIN_NOT_APPLICABLE" | "ADMIN_NOT_STATED", table: record.vacancies.table?.value, quote: opts.quote, page: opts.page, reviewScope: opts.reviewScope,
      docs: await docStandings(record.id), retrievalId: opts.retrievalId });
    if ("error" in t) throw new ImportInputError(t.error);
    reviewScope = t.scope as typeof reviewScope;
  }
  // Total Vacancies worked out from the table (Stage C, C2): checked by the whole-table check, or by its
  // printed line, figure and page; an incomplete one is never verified, only recorded as not stated in full.
  let notStatedInFull = false;
  if (opts.fieldPath === "vacancies.total") {
    const ctx = await tableTotalContext(record, null);
    if (ctx) {
      const value = record.vacancies.total!.value as number;
      const route = totalRoute(ctx.table, ctx.derived, value, ctx.docs);
      if (opts.kind === "ADMIN_NOT_APPLICABLE") throw new ImportInputError("A total worked out from the vacancy table is not recorded as not applicable");
      if (opts.kind === "ADMIN_VERIFIED") {
        if (route.incomplete) throw new ImportInputError(`The total is incomplete (at least ${value}): it is never verified. When the notice gives no more, record it as not stated in full.`);
        if (route.route === "TABLE_CHECK") throw new ImportInputError(`This total is checked by checking the whole vacancy table: ${route.why.join("; ")}`);
        if (!quoteIsPrintedTotal(route.evidence!, value, opts.quote, opts.page, opts.retrievalId)) {
          const ev = route.evidence!;
          throw new ImportInputError(ev.page === null
            ? `Cite the notice's printed total: “${ev.line}”, from the official web page or text it comes from, with no page. Any other line, or another document, does not verify it.`
            : `Cite the notice's printed total: “${ev.line}”, page ${ev.page}. Any other line does not verify it.`);
        }
      } else {
        if (!route.incomplete) throw new ImportInputError("The total is complete: check it instead of recording it as not stated");
        if (!opts.justification) throw new ImportInputError("Say why the notice gives no more, for example which rows it does not report");
        // A PDF: the pages read. A web page or text has none: it is read as a whole document (C2.1).
        const citedKind = ctx.docs?.[opts.retrievalId]?.kind;
        if (citedKind && PAGELESS_KINDS.has(citedKind)) {
          if (opts.reviewScope?.whole_document !== true || (Array.isArray(opts.reviewScope?.pages) && opts.reviewScope.pages.length > 0)) {
            throw new ImportInputError("This document is a web page or text, which has no pages: record that you read the whole document");
          }
        } else if (!Array.isArray(opts.reviewScope?.pages) || opts.reviewScope.pages.length === 0) throw new ImportInputError("Name the pages of the notice you read for the missing figures");
        notStatedInFull = true;
      }
    } else if (opts.kind === "ADMIN_VERIFIED") {
      // A total not worked out from the table (F5): the words cited must state this figure as the number of
      // vacancies, posts or seats — "Recruitment of Clerks 2099" does not verify 2099. The words are then
      // checked against the document below, as for every field.
      const value = record.vacancies.total?.value;
      if (typeof value === "number") {
        if (!opts.quote) throw new ImportInputError(`Cite the line of the notice that gives ${value} as the number of vacancies, for example “Total Vacancies: ${value}”.`);
        if (!statesVacancyCount(opts.quote, value)) {
          throw new ImportInputError(`Those words do not state ${value} as the number of vacancies, posts or seats. Cite the line that does, for example “Total Vacancies: ${value}”; a number that only appears in the words (a year, a date, a notice number) does not verify it.`);
        }
      }
    }
  }

  const retrieval = (await retrievalsFor(record.id)).find((r) => r.id === opts.retrievalId);
  if (!retrieval) throw new ImportInputError("That document was not brought in for this job");
  if (retrieval.authenticity !== "CONFIRMED" && retrieval.authenticity !== "ATTESTED") throw new ImportInputError("Only a confirmed or attested document can support a decision");
  const purpose = fieldDef(opts.fieldPath).purpose;
  if (opts.kind === "ADMIN_NOT_STATED" || opts.kind === "ADMIN_NOT_YET_OPEN" ? retrieval.originRole !== "AUTHORITY" : !authorityCovers(retrieval.originRole, retrieval.originPurposes, purpose)) {
    throw new ImportInputError(opts.kind === "ADMIN_NOT_YET_OPEN"
      ? "“Link not released yet” needs the recruiting body's own confirmed or attested notice; a portal's or a partner's document is not enough."
      : opts.kind === "ADMIN_NOT_STATED"
      ? "\"Not stated\" must be checked against the recruiting body's own document"
      : `${retrieval.originHost ?? "This source"} is not trusted for ${purpose.replace(/_/g, " ")} details of this organisation`);
  }
  // A table cell given without words (no screen sends one): on a PDF it is checked on its page like words, never
  // recorded as checked on a page unchecked.
  if (!opts.quote && opts.tableCell && retrieval.contentKind === "PDF") {
    const text = (await sql`SELECT s.text FROM recruitment_sources s JOIN recruitment_source_retrievals r ON r.source_id = s.id WHERE r.id = ${opts.retrievalId}`)[0]?.text as string | undefined;
    const page = opts.page ?? opts.tableCell.page ?? null;
    if (!text || page === null || !opts.tableCell.text.trim() || !quoteOnPage(text, opts.tableCell.text, page).ok) {
      throw new ImportInputError("Copy the words from the page of the PDF, with its page number. A table cell alone is not checked on a page.");
    }
  }
  // The words cited must be in the document (a table cell is shown as typed).
  if (opts.quote) {
    const text = (await sql`SELECT s.text FROM recruitment_sources s JOIN recruitment_source_retrievals r ON r.source_id = s.id WHERE r.id = ${opts.retrievalId}`)[0]?.text as string | undefined;
    if (!text || !squash(text).includes(squash(opts.quote))) throw new ImportInputError("Those words are not in the document. Copy them exactly.");
    // A PDF: the words must be on the page cited, by the reader's page markers. Without them the page cannot be
    // checked, and the decision is not recorded as checked on a page. A web page or text has no pages (unchanged).
    if (retrieval.contentKind === "PDF") {
      if (opts.page === null) {
        if (opts.kind !== "ADMIN_NOT_STATED") throw new ImportInputError("Give the page of the PDF these words are on.");
      } else {
        const onPage = quoteOnPage(text, opts.quote, opts.page);
        if (!onPage.ok) {
          throw new ImportInputError(
            onPage.reason === "OTHER_PAGE" ? `Those words are on page ${onPage.foundOn} of this PDF, not page ${opts.page}. Cite the page they are on.`
            : onPage.reason === "NO_SUCH_PAGE" ? `This PDF has no page ${opts.page} in what was read${onPage.pages ? ` (it has ${onPage.pages} pages)` : ""}.`
            : onPage.reason === "NOT_ON_ONE_PAGE" ? "Those words run across two pages. Cite words from one page."
            : "The pages of this PDF were not kept when it was read, so the page cannot be checked. Nothing was recorded.");
        }
      }
    }
  }

  const path = revisionPath(opts.fieldPath);
  const current = fieldValue(record, opts.fieldPath);
  const currentField = path.includes(".")
    ? (record as unknown as Record<string, Record<string, unknown>>)[path.split(".")[0]]?.[path.split(".")[1]]
    : (record as unknown as Record<string, unknown>)[path === "examPattern" ? "examPattern" : path];
  let newRecord: RecruitmentRecord | null = null;
  let revision: { oldValue: unknown; newValue: unknown; reason: string };
  const docName = `${retrieval.originHost ?? "document"}${retrieval.versionLabel ? `, ${retrieval.versionLabel}` : ""}${opts.page ? `, p.${opts.page}` : ""}`;
  if (opts.kind === "ADMIN_VERIFIED") {
    if (current === null || current === undefined) throw new ImportInputError("There is no value to verify");
    revision = { oldValue: currentField ?? null, newValue: currentField ?? null, reason: `Checked against ${docName}` };
  } else if (notStatedInFull) {
    // The figure stays as it is, a minimum, and the page goes on saying so ("At least N").
    revision = { oldValue: currentField ?? null, newValue: currentField ?? null, reason: `Recorded as not stated in full (${docName}): ${opts.justification}` };
  } else if (opts.fieldPath.startsWith("links#")) {
    const what = opts.kind === "ADMIN_NOT_YET_OPEN" ? "Recorded as link not released yet" : opts.kind === "ADMIN_NOT_STATED" ? "Recorded as not stated" : "Recorded as not applicable";
    revision = { oldValue: record.links, newValue: record.links, reason: `${what} (${docName}): ${opts.justification}` };
  } else {
    const field: ProvenanceField<unknown> = { value: null, status: "NOT_SPECIFIED", evidenceIds: [], conflict: false, manuallyEdited: true };
    const reason = `${opts.kind === "ADMIN_NOT_STATED" ? "Recorded as not stated" : "Recorded as not applicable"} (${docName}): ${opts.justification}`;
    const result = routeFieldUpdate(record, path, field, opts.adminId, reason);
    newRecord = result.record;
    revision = { oldValue: result.revision.oldValue ?? null, newValue: result.revision.newValue ?? null, reason };
  }

  return recordDecision({
    record, newRecord, fieldPath: opts.fieldPath, kind: opts.kind, adminId: opts.adminId, seen: opts.seen,
    claim: {
      value: opts.kind === "ADMIN_VERIFIED" ? current : opts.kind === "ADMIN_NOT_YET_OPEN" ? linkLaterValue : null,
      valueHash: opts.kind === "ADMIN_VERIFIED" ? valueHash(comparable(opts.fieldPath, current)) : null,
      retrievalId: opts.retrievalId, page: opts.page, quote: opts.quote, tableCell: opts.tableCell, reviewScope,
      justification: opts.justification, publicNote: opts.publicNote,
    },
    revision,
  });
}

export async function revoke(opts: { recruitmentId: string; adminId: string; fieldPath: string; decisionId: string }) {
  return revokeDecision(opts);
}

/** A corrigendum's deletion for the review: each post with its rows and every figure in them, the quotes, the totals. */
function removalNote(r: RemovalReading, table: VacancyTable | null) {
  return {
    removals: r.removals.map((x) => ({
      post: x.post, count: x.count, printedCount: x.printedCount, serial: x.serial, table: x.table, quotes: x.quotes, ...(x.readAs ? { readAs: x.readAs } : {}),
      rows: x.rows.map((row) => ({ at: row.at, total: row.total ?? null, page: row.source.page, line: row.source.line,
        prepared: row.source.readBy === "PREPARED", cells: (table?.categories ?? []).filter((c) => typeof row.cells[c.key] === "number").map((c) => ({ label: c.label, value: row.cells[c.key], within: c.kind === "HORIZONTAL" })) })),
    })),
    total: r.total,
    droppedTotals: r.droppedTotals.map((s) => ({ at: s.at, total: s.total, page: s.source.page })),
    refused: r.refused,
  };
}
