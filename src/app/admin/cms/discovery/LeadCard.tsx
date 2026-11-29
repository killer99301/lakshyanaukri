"use client";

// New Jobs Found (N3): one lead, with every place it was seen, what it may be
// in the CMS, what needs a look, and the admin's review actions.

import { useState } from "react";
import Link from "next/link";
import type { Lead } from "@/lib/cms/discovery/repository";
import { C, badge, inputStyle, quietBtn } from "../import/ui";
import { LINK_KIND_LABEL, LINK_ORIGIN_LABEL, STATUS_LABEL, attention, checkUpdatesHref, classify, deadline, handoffUrls, intakeHref, safeHref, updateType, type Tone, unclearList } from "./lead-view";
import type { LeadLink } from "@/lib/cms/discovery/links";
import { JOB_STATE_LABEL, JOB_STATE_TONE } from "@/lib/cms/discovery/job-state";

const STATE_TONE = { green: C.green, amber: C.amber, muted: C.muted } as const;
/** R5: the matched CMS job's state as it is now: Published, Draft, Approved or Archived. */
function JobState({ state }: { state?: keyof typeof JOB_STATE_LABEL }) {
  return state ? <span data-job-state={state} style={badge(STATE_TONE[JOB_STATE_TONE[state]])}>{JOB_STATE_LABEL[state]}</span> : null;
}

export type ReviewAction = "READY_FOR_REVIEW" | "NEEDS_SOURCE" | "NEEDS_CORRECTION" | "DUPLICATE" | "DISMISS" | "REOPEN" | "CONFIRM_LINK" | "REJECT_LINK" | "REVIVE_LINK" | "PREPARE";
const TONE: Record<Tone, string> = { green: C.green, amber: C.amber, red: C.red, muted: C.muted, accent: C.accent };
const day = (iso: string) => iso.slice(0, 10);

export function LeadCard({ lead, busy, onAction }: {
  lead: Lead; busy?: boolean;
  onAction: (action: ReviewAction, extra: { reason?: string; note?: string; recruitmentId?: string; linkId?: string }) => void;
}) {
  const [asking, setAsking] = useState<null | "DISMISS" | "DUPLICATE">(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [job, setJob] = useState("");
  const cls = classify(lead);
  const due = deadline(lead);
  const linked = lead.match.recruitmentId && lead.match.kind !== "POSSIBLE" ? lead.match.candidates.find((c) => c.id === lead.match.recruitmentId) : null;
  const closed = lead.status === "DISMISSED" || lead.status === "DUPLICATE";
  const act = (a: ReviewAction, extra: { reason?: string; recruitmentId?: string } = {}) => { onAction(a, { ...extra, ...(note.trim() ? { note } : {}) }); setAsking(null); setReason(""); setNote(""); };

  return (
    <div data-lead={lead.id} data-lead-status={lead.status} data-lead-kind={lead.kind} data-lead-match={lead.match.kind}
      style={{ borderTop: `1px solid ${C.border}`, padding: "12px 0", display: "grid", gap: 6, fontSize: 12, color: C.text }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span data-lead-class style={badge(TONE[cls.tone])}>{cls.label}</span>
        {lead.kind === "UPDATE" && <span data-lead-update-type style={badge(C.amber)}>{updateType(lead.title)} · found on a portal, not confirmed</span>}
        {due.state === "LAST_DATE_PASSED" && <span data-lead-deadline="passed" style={badge(C.muted)} title={due.why}>Last date shown has passed ({due.lastDate}){due.asOf ? ` · as of the ${due.asOf} portal check` : ""}</span>}
        {due.state === "OPEN" && <span data-lead-deadline="open" style={badge(C.green)} title={due.why}>Last date shown: {due.lastDate}{due.asOf ? ` · as of the ${due.asOf} portal check` : ""}</span>}
        <span data-lead-status-badge style={badge(closed ? C.muted : C.accent)}>{STATUS_LABEL[lead.status]}</span>
        <span style={{ fontSize: 14, fontWeight: 600, flex: "1 1 320px", minWidth: 0, overflowWrap: "anywhere" }} data-lead-title>{lead.title}</span>
      </div>
      <div style={{ color: C.muted }}>
        {lead.organizationId ? <>Organisation: <b style={{ color: C.text }}>{lead.organizationName ?? lead.organizationId}</b></>
          : lead.organizationUnclear?.length ? <span data-lead-org-unclear style={{ color: C.amber }}>Organisation unclear — held under {lead.organizationUnclear.length} CMS organisations ({unclearList(lead.organizationUnclear)}): none chosen</span>
          : lead.organizationName ? <span data-lead-named-body style={{ color: C.amber }}>Named in the title: <b>{lead.organizationName}</b> (not an organisation in the CMS)</span>
          : <span style={{ color: C.amber }}>Organisation not recognised</span>}
        {lead.notificationNumber ? <> · Notice <b style={{ color: C.text }}>{lead.notificationNumber}</b></> : null}
        {` · first seen ${day(lead.firstSeenAt)} · last seen ${day(lead.lastSeenAt)} · seen in ${lead.seenRuns} run${lead.seenRuns === 1 ? "" : "s"}`}
      </div>
      {lead.statusReason && <div data-lead-reason style={{ color: C.muted }}>Reason: {lead.statusReason}</div>}

      <div data-lead-sources style={{ display: "grid", gap: 2 }}>
        <div style={{ color: C.muted }}>Seen on {lead.sources.length} source{lead.sources.length === 1 ? "" : "s"}:</div>
        {lead.sources.map((s) => {
          const href = safeHref(s.itemUrl);
          return (
            <div key={`${s.sourceId}:${s.itemUrl}`} data-lead-source style={{ paddingLeft: 10, overflowWrap: "anywhere" }}>
              {s.sourceName} {s.official ? <span style={{ color: C.green }}>(official site)</span> : <span style={{ color: C.muted }}>(portal: research)</span>} —{" "}
              {href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" style={{ color: C.accent }}>{s.titleSeen}</a> : <span data-unsafe-link>{s.titleSeen} (link not shown: {s.itemUrl})</span>}
              {s.nearbyDate ? ` · ${s.nearbyDate}` : ""}
              {s.previousRowDate ? <span data-lead-source-previous style={{ color: C.muted }}>{` · no date now (previously shown ${s.previousRowDate})`}</span> : null}
              {s.current === false ? <span data-lead-source-gone style={{ color: C.muted }}> · not listed at its portal&apos;s latest check</span> : null}
            </div>
          );
        })}
      </div>

      {linked && (
        <div data-lead-linked style={{ color: lead.match.kind === "DUPLICATE" ? C.muted : C.accent }}>
          {lead.kind === "UPDATE" ? "About the CMS job" : lead.match.kind === "DUPLICATE" ? "Already in the CMS" : "Matches"}: <Link href={`/admin/cms/${linked.id}`} style={{ color: C.accent }}>{linked.title}</Link> <JobState state={linked.state} /> — {lead.match.reason}
        </div>
      )}
      {lead.match.kind === "POSSIBLE" && lead.match.candidates.length > 0 && (
        <div data-lead-candidates style={{ color: C.amber, display: "grid", gap: 2 }}>
          <div>May be one of these CMS jobs. Nothing is merged: choose the job before bringing the lead into it.</div>
          {lead.match.candidates.map((c) => (
            <div key={c.id} style={{ paddingLeft: 10 }}>
              <Link href={`/admin/cms/${c.id}`} style={{ color: C.accent }}>{c.title}</Link> <JobState state={c.state} /> <span style={{ color: C.muted }}>({c.reason})</span>{" "}
              <Link href={intakeHref(lead, c.id)} data-review-against={c.id} style={{ color: C.accent }}>This is the job — review the lead against it</Link>
            </div>
          ))}
        </div>
      )}
      {lead.kind === "UPDATE" && !linked && lead.match.kind !== "POSSIBLE" && (
        <div data-lead-unmatched style={{ color: C.amber }}>No CMS job was matched to this update. It stays listed here; when you know which job it is about, open that job and use Smart intake into it.</div>
      )}
      <LeadLinks lead={lead} busy={busy} onAction={onAction} />
      <LeadPreparation lead={lead} busy={busy} onAction={onAction} />
      <ul data-lead-attention style={{ margin: 0, paddingLeft: 18, color: C.amber }}>
        {attention(lead).map((a) => <li key={a}>{a}</li>)}
      </ul>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {/* An update is never opened as a new job: it is brought into the job it is about. */}
        {lead.kind === "NEW" && <Link href={intakeHref(lead)} data-open-intake style={{ ...quietBtn, textDecoration: "none" }}>Open in Smart intake as a new job →</Link>}
        {linked && <Link href={intakeHref(lead, linked.id)} data-review-against={linked.id} style={{ ...quietBtn, textDecoration: "none" }}>{lead.kind === "UPDATE" ? `Bring into “${linked.title}” in Smart intake` : `Review against “${linked.title}”`} →</Link>}
        {linked && lead.kind === "UPDATE" && (
          <Link href={checkUpdatesHref(linked.id, handoffUrls(lead)[0])} data-check-updates-link style={{ ...quietBtn, textDecoration: "none" }} title="Opens the job; its Check for updates uses one AI request, and only when you press Check there">Check for updates on the job (AI, only when you press Check) →</Link>
        )}
        {!closed && (["READY_FOR_REVIEW", "NEEDS_SOURCE", "NEEDS_CORRECTION"] as const).filter((a) => a !== lead.status).map((a) => (
          <button key={a} disabled={busy} onClick={() => act(a)} style={quietBtn}>{STATUS_LABEL[a]}</button>
        ))}
        {!closed && lead.match.candidates.length > 0 && <button disabled={busy} onClick={() => setAsking("DUPLICATE")} style={quietBtn}>Duplicate…</button>}
        {!closed && <button disabled={busy} onClick={() => setAsking("DISMISS")} style={{ ...quietBtn, color: C.red, borderColor: `${C.red}66` }}>Dismiss…</button>}
        {closed && <button disabled={busy} onClick={() => act("REOPEN")} style={quietBtn}>Reopen</button>}
      </div>
      {asking && (
        <div data-lead-ask={asking} style={{ display: "grid", gap: 6, maxWidth: 640 }}>
          {asking === "DUPLICATE" && (
            <select aria-label="The CMS job it duplicates" value={job} onChange={(e) => setJob(e.target.value)} style={inputStyle}>
              <option value="">Choose the CMS job it duplicates…</option>
              {lead.match.candidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          )}
          <input aria-label={asking === "DISMISS" ? "Why it is dismissed" : "Reason (optional)"} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder={asking === "DISMISS" ? "Why it is dismissed (required)" : "Reason (optional)"} maxLength={500} style={inputStyle} />
          <input aria-label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" maxLength={2000} style={inputStyle} />
          <div style={{ display: "flex", gap: 6 }}>
            <button disabled={busy || (asking === "DISMISS" ? reason.trim().length < 3 : !job)} onClick={() => act(asking, asking === "DUPLICATE" ? { reason, recruitmentId: job } : { reason })} style={quietBtn}>
              {asking === "DISMISS" ? "Dismiss the lead" : "Mark as duplicate"}
            </button>
            <button onClick={() => setAsking(null)} style={{ ...quietBtn, color: C.muted, borderColor: C.border }}>Cancel</button>
          </div>
        </div>
      )}
      {lead.notes && <details><summary style={{ color: C.muted, cursor: "pointer" }}>Notes and earlier statuses</summary><pre data-lead-notes style={{ whiteSpace: "pre-wrap", color: C.muted, margin: 0, fontFamily: "inherit" }}>{lead.notes}</pre></details>}
    </div>
  );
}

/**
 * D2: what became of the lead. Confirmed outcome first; proposals to confirm or reject (a reason is required);
 * rejected and superseded links folded away, each can be revived. Shown only where lead links run.
 */
function LeadLinks({ lead, busy, onAction }: { lead: Lead; busy?: boolean; onAction: (a: ReviewAction, x: { reason?: string; linkId?: string }) => void }) {
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  if (lead.linkage === "UNAVAILABLE") {
    return <div data-lead-links="UNAVAILABLE" style={{ color: C.amber }}>Lead links are unavailable here (their table is not as expected): a save from this lead is refused until you choose to save without recording it.</div>;
  }
  const links = lead.links ?? [];
  if (lead.linkage !== "READY" || links.length === 0) return null;
  const open = links.filter((l) => l.state === "CONFIRMED" || l.state === "PROPOSED");
  const closed = links.filter((l) => l.state === "REJECTED" || l.state === "SUPERSEDED");
  const job = (l: LeadLink) => <Link href={`/admin/cms/${l.recruitmentId}`} style={{ color: C.accent }}>{l.recruitmentTitle || l.recruitmentId}</Link>;
  return (
    <div data-lead-links="READY" style={{ display: "grid", gap: 4 }}>
      {open.map((l) => (
        <div key={l.id} data-lead-link={l.state} style={{ color: l.state === "CONFIRMED" ? C.green : C.amber }}>
          {l.state === "CONFIRMED" ? "Outcome" : "Proposed, not confirmed"}: {LINK_KIND_LABEL[l.kind]} — {job(l)} <span style={{ color: C.muted }}>({LINK_ORIGIN_LABEL[l.origin]})</span>{" "}
          {l.state === "PROPOSED" && <button disabled={busy} data-link-confirm={l.id} onClick={() => onAction("CONFIRM_LINK", { linkId: l.id })} style={quietBtn}>Confirm</button>}{" "}
          <button disabled={busy} data-link-reject={l.id} onClick={() => { setRejecting(l.id); setWhy(""); }} style={{ ...quietBtn, color: C.red, borderColor: `${C.red}66` }}>Wrong link…</button>
          {rejecting === l.id && (
            <span style={{ display: "inline-flex", gap: 6, marginLeft: 6 }}>
              <input aria-label="Why the link is wrong" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder="Why it is wrong" style={inputStyle} />
              <button disabled={busy || why.trim().length < 3} onClick={() => { onAction("REJECT_LINK", { linkId: l.id, reason: why.trim() }); setRejecting(null); }} style={quietBtn}>Reject</button>
            </span>
          )}
        </div>
      ))}
      {closed.length > 0 && (
        <details data-lead-links-closed><summary style={{ color: C.muted, cursor: "pointer" }}>{closed.length} rejected or superseded link{closed.length === 1 ? "" : "s"} (never proposed again)</summary>
          {closed.map((l) => (
            <div key={l.id} data-lead-link={l.state} style={{ color: C.muted, paddingLeft: 10 }}>
              {l.state === "REJECTED" ? "Rejected" : "Superseded"}: {LINK_KIND_LABEL[l.kind]} — {job(l)}{" "}
              <button disabled={busy} data-link-revive={l.id} onClick={() => onAction("REVIVE_LINK", { linkId: l.id })} style={quietBtn}>Revive as a proposal</button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

/**
 * D3: the lead's automatic preparation. A ready one opens in Smart intake for the admin's review (every value Pending,
 * research until the official notice is checked); a failed or skipped one says why; otherwise Prepare, when it
 * qualifies. Shown only where automatic preparation runs.
 */
function LeadPreparation({ lead, busy, onAction }: { lead: Lead; busy?: boolean; onAction: (a: ReviewAction, x: Record<string, never>) => void }) {
  if (!lead.prepare || lead.prepare === "OFF") return null;
  if (lead.prepare === "UNAVAILABLE") return <div data-lead-prepare="UNAVAILABLE" style={{ color: C.amber }}>Automatic preparation is unavailable on this site (its table or lead links are not as expected).</div>;
  const p = lead.preparation;
  if (p?.state === "READY" && p.importId) {
    return (
      <div data-lead-prepare="READY" style={{ color: C.green }}>
        Prepared import ready (made {p.createdAt.slice(0, 10)}{p.scheduled ? " by the scheduled daily run, not by you pressing Prepare" : ""}, {p.aiRequests} AI request{p.aiRequests === 1 ? "" : "s"}): prepared automatically — research until you check the official notice.{" "}
        {p.scheduled && <span data-lead-prepare-scheduled style={{ color: C.muted }}>[SCHEDULE] </span>}
        <Link href={`/admin/cms/import?${new URLSearchParams({ lead: lead.id, prepared: p.importId }).toString()}`} data-open-prepared aria-label={`Review the prepared import for “${lead.title}” in Smart intake`} style={{ color: C.accent }}>Review it in Smart intake →</Link>
      </div>
    );
  }
  if (p?.state === "PREPARING") return <div data-lead-prepare="PREPARING" style={{ color: C.amber }}>Being prepared…</div>;
  if (p?.state === "READING") {
    return (
      <div data-lead-prepare="READING" style={{ color: C.amber }}>
        Reading its long official notice ({p.aiRequests} of {p.aiRequestLimit} AI requests used): {p.reason ?? "it carries on at the next Prepare or daily run"}.{" "}
        <button data-prepare={lead.id} disabled={busy} onClick={() => onAction("PREPARE", {})} aria-label={`Carry on reading the long notice for “${lead.title}”`} style={quietBtn}>Carry on reading now</button>
      </div>
    );
  }
  const last = p && (p.state === "FAILED" || p.state === "EXPIRED" || p.state === "DISCARDED")
    ? <span data-lead-prepare-last={p.state} style={{ color: C.muted }}>{p.state === "FAILED" ? `${p.reasonCode === "NEEDS_REVIEW" ? "Needs your review" : "Last preparation failed"}: ${p.reason ?? p.reasonCode}` : p.state === "EXPIRED" ? "Its prepared import expired (older than 7 days)." : "You discarded its prepared import."} </span>
    : null;
  const ok = lead.preparable?.ok;
  return (
    <div data-lead-prepare={ok ? "CAN" : "CANNOT"} style={{ color: C.muted }}>
      {last}
      {ok
        ? <button data-prepare={lead.id} disabled={busy} onClick={() => onAction("PREPARE", {})} aria-label={`Prepare an import automatically for “${lead.title}”`} style={quietBtn}>Prepare an import automatically</button>
        : lead.preparable && !lead.preparable.ok ? <span data-lead-prepare-why={lead.preparable.code}>{lead.preparable.why}</span> : null}
    </div>
  );
}
