"use client";

// Job discovery, on demand: the admin names a page that lists jobs; the
// server reads that one page and lists what it announces. Picking one opens
// it in Smart intake as research; an update to a job already in the CMS opens
// Smart intake on that job. Nothing is saved here.

import { useState } from "react";
import { NON_RECRUITMENT_LABEL, type NonRecruitment } from "@/lib/cms/discovery/lead-facts";
import Link from "next/link";
import { C, PANEL, badge, inputStyle, labelStyle, quietBtn } from "./ui";
import { JOB_STATE_LABEL, JOB_STATE_TONE, foundStatus } from "@/lib/cms/discovery/job-state";
import type { CmsJobState } from "@/lib/cms/discovery/match";

export interface FoundJob {
  title: string; url: string; kind: "NEW" | "UPDATE"; date?: string; official: boolean;
  /** The "Last Date" the row gives, and whether it has passed: separate from whether the job is in the CMS. */
  lastDate?: string; applications?: "OPEN" | "LAST_DATE_PASSED" | "UNKNOWN";
  /** A standalone eligibility exam (UGC NET, CTET, a TET or SET, GATE): shown as found, never as a recruitment. */
  eligibilityExam?: boolean;
  organizationId?: string; organizationName?: string; notificationNumber?: string;
  /** CMS bodies the title fits equally well: none chosen. */
  organizationUnclear?: string[];
  /** Their CMS IDs, in the same order (C1). */
  organizationUnclearIds?: string[];
  /** C2: the different last dates this link's rows print; none is chosen. */
  lastDateConflict?: string[];
  /** The link is printed on several rows, not all with a last date: the dates printed, none taken. */
  lastDateAmbiguous?: string[];
  /** Why it recruits no one, read as the inbox reads it (C4). */
  nonRecruitment?: NonRecruitment;
  /** How it compares with the CMS's jobs, as the portal collector matches its leads. */
  match?: string; matchReason?: string | null;
  maybe: Array<{ id: string; title: string; kind?: string; reason?: string; state?: CmsJobState }>;
  /** Like titles with another notice number: probably other recruitments. */
  differentNotice?: Array<{ id: string; title: string; reason: string }>;
  /** R5: one recruitment as the page prints it, with the links under its heading. */
  grouped?: boolean;
  links?: Array<{ text: string; url: string; role: "DOCUMENT" | "APPLY" | "UPDATE" | "FORM" | "OTHER" }>;
  /** What the page says has happened since (an extension, a corrigendum, a result): a possible update, never applied. */
  updateSignals?: string[];
  organizationFrom?: "TITLE" | "OFFICIAL_SITE";
}

const TONE = { green: C.green, amber: C.amber, muted: C.muted } as const;
const ROLE_WORD: Record<NonNullable<FoundJob["links"]>[number]["role"], string> = { DOCUMENT: "notice", APPLY: "apply", UPDATE: "update", FORM: "form", OTHER: "link" };
/** R5: the found item against the CMS in one badge: New, the matched job's state, or "Possible match". */
export function StatusBadge({ f }: { f: Pick<FoundJob, "match" | "maybe" | "updateSignals"> }) {
  const s = foundStatus(f);
  if (s.status === "NEW") return <span data-found-status="NEW" style={badge(C.green)}>New — not in the CMS</span>;
  if (s.status === "POSSIBLE") return <span data-found-status="POSSIBLE" style={badge(C.amber)}>Possible match — check</span>;
  if (s.status === "IN_CMS") return <span data-found-status="IN_CMS" style={badge(C.muted)}>In the CMS</span>;
  return <span data-found-status={s.status} style={badge(TONE[JOB_STATE_TONE[s.status]])}>In the CMS · {JOB_STATE_LABEL[s.status]}{s.possibleUpdate ? " · possible update" : ""}</span>;
}

const MATCH_WORDS: Record<string, string> = {
  DUPLICATE: "Already in the CMS", STRONG: "Strong match to a CMS job", POSSIBLE: "May already be in the CMS",
};

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => { const [y, m, d] = iso.split("-"); return `${Number(d)} ${MONTH[Number(m) - 1]} ${y}`; };

/** Applications, by the last date the portal's row gives: never "closed" for certain, since dates get extended. */
export function applicationsLine(f: Pick<FoundJob, "lastDate" | "applications" | "date" | "lastDateConflict" | "lastDateAmbiguous">): { text: string; tone: "ok" | "warn" | "muted" } {
  if (f.lastDateConflict?.length) return { text: `Its rows on the page print different last dates (${f.lastDateConflict.map(day).join(", ")}): none is taken; check the notice`, tone: "warn" };
  if (f.lastDateAmbiguous?.length) return { text: `This link is listed for more than one announcement on the page, not all with a last date (printed: ${f.lastDateAmbiguous.map(day).join(", ")}): none is taken; check the notice`, tone: "warn" };
  if (f.lastDate && f.applications === "LAST_DATE_PASSED") return { text: `Last date ${day(f.lastDate)} has passed — closed unless it was extended; check the official site`, tone: "warn" };
  if (f.lastDate) return { text: `Last date ${day(f.lastDate)} (as the portal gives it)`, tone: "ok" };
  return { text: f.date ? `No last date given (date shown: ${day(f.date)})` : "No last date given", tone: "muted" };
}

/** The CMS jobs to name with the match itself, and the rest as only alike: a duplicate's headline names only its job. */
export function splitMaybe(f: Pick<FoundJob, "match" | "maybe">): { headline: FoundJob["maybe"]; alike: FoundJob["maybe"] } {
  if (f.match === "DUPLICATE" || f.match === "STRONG") return { headline: f.maybe.filter((m) => m.kind === f.match), alike: f.maybe.filter((m) => m.kind !== f.match) };
  return { headline: f.maybe, alike: [] };
}

export function DiscoverPanel({ onPick }: { onPick: (job: FoundJob) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [found, setFound] = useState<FoundJob[] | null>(null);
  const [notJobs, setNotJobs] = useState(0);

  const search = async () => {
    setBusy(true);
    setErr(null);
    setFound(null);
    const res = await fetch("/api/admin/cms/import/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? `HTTP ${res.status}`); return; }
    setFound(d.found);
    setNotJobs(Number(d.notJobs ?? 0));
  };

  if (!open) {
    return (
      <div style={{ marginBottom: 12 }}>
        <button onClick={() => setOpen(true)} style={quietBtn}>Find jobs on a listing page…</button>
      </div>
    );
  }
  return (
    <div data-discover style={{ ...PANEL, padding: 16, marginBottom: 16, display: "grid", gap: 10, fontSize: 12, color: C.text }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "#c7d2e6" }}>Find jobs on a page</div>
      <div style={{ color: C.muted, lineHeight: 1.5 }}>
        The address of a page that lists jobs: a portal&apos;s state page, or a commission&apos;s notices page. That one page is read (if its robots.txt allows); nothing is saved. A portal&apos;s page is research, never official.
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ flex: "1 1 360px" }}><span style={labelStyle}>Listing page</span>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (e.g. a Bihar jobs page)" style={inputStyle} />
        </label>
        <button onClick={() => { void search(); }} disabled={busy || !url.trim()} style={quietBtn}>{busy ? "Reading the page…" : "Find jobs"}</button>
        <button onClick={() => { setOpen(false); setFound(null); setErr(null); }} style={{ ...quietBtn, color: C.muted, borderColor: C.border }}>Close</button>
      </div>
      {err && <div role="alert" style={{ color: C.red }}>{err}</div>}
      {found && found.length === 0 && <div style={{ color: C.muted }}>No recruitment links found on that page.</div>}
      {notJobs > 0 && <div data-not-jobs={notJobs} style={{ color: C.muted }}>{notJobs} link{notJobs === 1 ? "" : "s"} naming no job (Apply, Corrigendum, a call letter…) under no recruitment on the page: not listed as jobs.</div>}
      {found && found.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {found.map((f) => <FoundRow key={f.url} f={f} onPick={onPick} />)}
        </div>
      )}
    </div>
  );
}


/** The CMS organisations a title fits equally, with their IDs when known: "Name (id) or Name (id)" (C1). */
function unclearNames(f: Pick<FoundJob, "organizationUnclear" | "organizationUnclearIds">): string {
  return (f.organizationUnclear ?? []).map((n, k) => { const id = f.organizationUnclearIds?.[k]; return id && id !== n ? `${n} (${id})` : n; }).join(" or ");
}

/** One listing as found: what it is, its last date, and how it compares with the CMS's jobs. */
export function FoundRow({ f, onPick }: { f: FoundJob; onPick: (job: FoundJob) => void }) {
  return (
    <div data-found-job style={{ display: "flex", gap: 10, alignItems: "flex-start", borderTop: `1px solid ${C.border}`, paddingTop: 6, flexWrap: "wrap" }}>
      {f.eligibilityExam
        ? <span data-eligibility-exam style={badge(C.muted)}>{f.kind === "UPDATE" ? "Eligibility exam update — not a recruitment" : "Eligibility exam — not a recruitment"}</span>
        : f.nonRecruitment
        ? <span data-non-recruitment={f.nonRecruitment} style={badge(C.muted)}>{NON_RECRUITMENT_LABEL[f.nonRecruitment]}</span>
        : <span style={badge(f.kind === "NEW" ? C.green : C.amber)}>{f.kind === "NEW" ? "Recruitment" : "Update"}</span>}
      <StatusBadge f={f} />
      <div style={{ flex: "1 1 360px", minWidth: 0 }}>
        <a href={f.url} target="_blank" rel="noopener noreferrer" style={{ color: C.text, textDecoration: "none" }}>{f.title}</a>
        <div style={{ color: C.muted, fontSize: 11 }}>
          {new URL(f.url).host}{f.official ? " · the body's own site" : " · portal or news site: research only"}
          {f.organizationUnclear?.length ? ` · organisation unclear — held under ${f.organizationUnclear.length} CMS organisations (${unclearNames(f)}): none chosen`
            : f.organizationName ? ` · ${f.organizationName}${f.organizationFrom === "OFFICIAL_SITE" ? " (from its official site)" : ""}` : " · organisation not recognised"}{f.notificationNumber ? ` · notice ${f.notificationNumber}` : ""}
        </div>
        {(() => { const a = applicationsLine(f); return (
          <div data-found-applications={f.applications ?? "UNKNOWN"} style={{ color: a.tone === "warn" ? C.amber : C.muted, fontSize: 11 }}>{a.text}</div>
        ); })()}
        {(() => {
          const { headline, alike } = splitMaybe(f);
          const jobLink = (m: { id: string; title: string; reason?: string; state?: CmsJobState }) => (
            <span key={m.id} style={{ marginRight: 8 }} title={m.reason}>
              <Link href={`/admin/cms/${m.id}`} style={{ color: C.accent }}>{m.title}</Link>
              {m.state && <span data-job-state={m.state} style={{ color: TONE[JOB_STATE_TONE[m.state]] }}> [{JOB_STATE_LABEL[m.state]}]</span>}
              {" "}(<Link href={`/admin/cms/import?record=${m.id}&url=${encodeURIComponent(f.url)}`} style={{ color: C.accent }}>bring this into it</Link>)
            </span>
          );
          return (
            <>
              {headline.length > 0
                ? (
                  <div data-found-match={f.match ?? ""} style={{ color: f.match === "DUPLICATE" ? C.muted : C.amber, fontSize: 11 }}>
                    {MATCH_WORDS[f.match ?? ""] ?? "May already be in the CMS"}{f.matchReason ? ` (${f.matchReason})` : ""}:{" "}
                    {headline.map(jobLink)}
                  </div>
                )
                : <div data-found-match="none" style={{ color: C.muted, fontSize: 11 }}>Not in the CMS: no job like it{f.matchReason && f.matchReason.includes("no job in the CMS yet") ? ` (${f.matchReason.split(";")[0]})` : ""}</div>}
              {(f.updateSignals?.length ?? 0) > 0 && (
                <div data-found-updates style={{ color: headline.length > 0 ? C.amber : C.muted, fontSize: 11 }}>
                  {headline.length > 0 ? "Possible update to that job — the page says: " : "The page also says: "}{f.updateSignals!.join(" · ")}
                </div>
              )}
              {(f.links?.length ?? 0) > 0 && (
                <div data-found-links style={{ color: C.muted, fontSize: 11 }}>
                  Under it on the page:{" "}
                  {f.links!.slice(0, 8).map((l) => <span key={l.url} style={{ marginRight: 8 }}><a href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: C.accent }}>{l.text}</a> ({ROLE_WORD[l.role]})</span>)}
                </div>
              )}
              {alike.length > 0 && (
                <div data-found-alike style={{ color: C.muted, fontSize: 11 }}>Also alike, not the same job: {alike.map(jobLink)}</div>
              )}
              {(f.differentNotice?.length ?? 0) > 0 && (
                <div data-found-other-notice style={{ color: C.muted, fontSize: 11 }}>
                  Like title, another notice number (probably another recruitment):{" "}
                  {f.differentNotice!.map((m) => <span key={m.id} style={{ marginRight: 8 }} title={m.reason}><Link href={`/admin/cms/${m.id}`} style={{ color: C.accent }}>{m.title}</Link></span>)}
                </div>
              )}
            </>
          );
        })()}
      </div>
      {/* C5: each button says which item it opens, for screen readers and voice control (the visible words stay). */}
      <button onClick={() => onPick(f)} aria-label={`Open “${f.title}” in Smart intake`} style={{ ...quietBtn, padding: "2px 8px" }}>Smart intake →</button>
    </div>
  );
}
