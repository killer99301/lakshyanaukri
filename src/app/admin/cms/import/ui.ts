// Shared look for the importer's admin screens: the same tokens, panel and
// inputs as the record editor, so the importer reads as part of the CMS.

import type React from "react";
import { describeAiValue } from "@/lib/cms/ai-assist-apply";
import { STAGE_KIND_LABEL } from "@/lib/exam-stage-kind";
import type { ExamStageKind } from "@/types";
import type { AgeCriteria } from "@/types/recruitment-record";

export const C = {
  bg: "#070b16",
  surface: "rgba(14,21,38,0.72)",
  border: "rgba(148,163,184,0.14)",
  text: "#e2e8f0",
  muted: "#8c9bb8",
  accent: "#62b5ff",
  green: "#3fb950",
  amber: "#d29922",
  red: "#f85149",
  orange: "#f0883e",
};

export const PANEL: React.CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 14,
  backdropFilter: "blur(10px)",
  WebkitBackdropFilter: "blur(10px)",
  boxShadow: "0 1px 0 rgba(255,255,255,0.03) inset, 0 18px 40px rgba(0,0,0,0.28)",
};

export const inputStyle: React.CSSProperties = {
  width: "100%", padding: "7px 10px", background: "#070b16", border: "1px solid #2b3a5c", borderRadius: 5,
  color: "#e2e8f0", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit",
};

export const labelStyle: React.CSSProperties = { display: "block", fontSize: 11, color: "#8c9bb8", marginBottom: 4, fontWeight: 500 };

export const primaryBtn: React.CSSProperties = {
  padding: "9px 18px", background: "linear-gradient(135deg, #f97316, #fb7185)", boxShadow: "0 0 22px rgba(249,115,22,0.35)",
  color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer",
};

export const quietBtn: React.CSSProperties = {
  padding: "6px 12px", background: "none", color: C.accent, border: `1px solid ${C.accent}55`, borderRadius: 6,
  fontSize: 12, fontWeight: 600, cursor: "pointer",
};

export function badge(color: string): React.CSSProperties {
  return { display: "inline-block", padding: "1px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: color + "22", color, border: `1px solid ${color}44`, whiteSpace: "nowrap" };
}

/** A proposed or current value, in words. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-24" → "24 Oct 2026", wherever it appears in a text. */
export function readableDates(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => (Number(mo) >= 1 && Number(mo) <= 12 ? `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}` : m));
}

export function showValue(value: unknown, fieldPath?: string): string {
  // CMS 2.0 U3: a new announcement, or one to mark superseded.
  if (fieldPath?.startsWith("updates#") && value && typeof value === "object" && "op" in (value as object)) {
    const v = value as { op: string; entry?: { date: string; title: string; description: string; sourceUrl?: string; action?: string; relevantUntil?: string; event?: { kind: string; stage?: string } };
      target?: { date: string; title: string }; reason?: string; replacedByNew?: boolean; replacedBy?: string; sourceUrl?: string };
    if (v.op === "ADD" && v.entry) {
      const e = v.entry;
      return readableDates([`${e.date} · ${e.title}`, e.description,
        e.event ? `Kind: ${e.event.kind.toLowerCase().replace(/_/g, " ")}${e.event.stage ? `, ${e.event.stage}` : ""}` : "",
        e.action ? `Button: the job's ${e.action.toLowerCase().replace(/_/g, " ")} link` : "",
        e.relevantUntil ? `Relevant until ${e.relevantUntil}` : "",
        e.sourceUrl ? `Official notice: ${e.sourceUrl}` : ""].filter(Boolean).join("\n"));
    }
    if (v.op === "SUPERSEDE" && v.target) {
      return readableDates([`Superseded: ${v.target.date} · ${v.target.title}`, `Reason (never shown publicly): ${v.reason ?? ""}`,
        v.replacedByNew ? "Replaced by: this update's new announcement" : v.replacedBy ? "Replaced by: a newer announcement of the job" : "",
        v.sourceUrl ? `Official notice: ${v.sourceUrl}` : ""].filter(Boolean).join("\n"));
    }
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return readableDates(value);
  if (value && typeof value === "object" && !Array.isArray(value) && "url" in (value as object)) {
    const l = value as { label?: string; url: string; official?: boolean };
    return `${l.label ?? "Link"}: ${l.url}${l.official ? " (official)" : ""}`;
  }
  // Exam stages: name, then the date or what the notice says instead.
  if (fieldPath === "examStages" && Array.isArray(value)) {
    // Each entry's class, set by code from its name: an unrecognised one says so.
    return (value as Array<{ name: string; dateIso?: string; dateDisplay?: string; notes?: string; certainty?: string; kind?: ExamStageKind }>)
      .map((s, i) => `${i + 1}. ${s.name} — ${s.dateIso ?? s.dateDisplay ?? s.notes ?? "date not announced"}${s.certainty === "TENTATIVE" ? " (tentative)" : ""}${s.kind ? ` [${s.kind === "UNCLASSIFIED" ? "not classified — check" : STAGE_KIND_LABEL[s.kind].toLowerCase()}]` : ""}`).join("\n");
  }
  // Vacancy rows with their category split.
  if (fieldPath === "vacancies.breakdown" && Array.isArray(value)) {
    return (value as Array<{ post: string; count: number; payScale?: string; breakdown?: Record<string, unknown> }>).map((r) => {
      const split = Object.entries(r.breakdown ?? {}).filter(([, n]) => typeof n === "number").map(([k, n]) => `${k.length <= 5 ? k.toUpperCase() : k} ${n}`).join(", ");
      return `${r.post}: ${r.count}${r.payScale ? ` (${r.payScale})` : ""}${split ? ` — ${split}` : ""}`;
    }).join("\n");
  }
  if (fieldPath === "conditions" && Array.isArray(value)) return (value as string[]).map((n, i) => `${i + 1}. ${n}`).join("\n");
  // Fast import C1/C2: eligibility post by post — each post's qualifications, experience and pay, as they will be saved.
  if (fieldPath === "eligibility" && Array.isArray(value) && (value as Array<{ experience?: unknown; payScale?: unknown }>).some((p) => p.experience || p.payScale)) {
    return (value as Array<{ post: string; qualification?: string[]; experience?: string[]; payScale?: string }>).map((p) => [
      `${p.post}:`,
      ...(p.qualification ?? []).map((q) => `  • ${q}`),
      ...(p.experience?.length ? [`  Experience: ${p.experience.join("; ")}`] : []),
      ...(p.payScale ? [`  Pay: ${p.payScale}`] : []),
    ].join("\n")).join("\n");
  }
  // Fast import C3: the job's listing details, as the jobs list and search show them.
  if (fieldPath === "classification" && value && typeof value === "object") {
    const c = value as { qualification?: string; category?: string; state?: string; shortDescription?: string };
    return [c.qualification ? `Qualification: ${c.qualification}` : "", c.category ? `Category: ${c.category}` : "", c.state ? `Location: ${c.state}` : "",
      c.shortDescription ? `Short description: ${c.shortDescription}` : ""].filter(Boolean).join("\n");
  }
  // Ages: the overall range if there is one, upper ages as printed, then each post with its own rules.
  if (fieldPath === "age" && value && typeof value === "object") {
    const a = value as AgeCriteria;
    const range = (p: { min?: number; max?: number }) => (p.min != null && p.max != null ? `${p.min} to ${p.max} years` : p.max != null ? `up to ${p.max} years` : p.min != null ? `${p.min} years and above` : "");
    const lines = [describeAiValue({ ...a, postWise: undefined, categoryMax: undefined, evidence: undefined })].filter(Boolean);
    if (a.asOf && !lines.some((l) => l.includes(a.asOf!))) lines.push(`Age counted on ${a.asOf}`);
    if (a.categoryMax?.length) lines.push(`Upper age as printed — ${a.categoryMax.map((c) => `${c.category}: ${c.max}`).join("; ")}`);
    for (const p of a.postWise ?? []) {
      const born = p.bornFrom || p.bornTo ? `born ${p.bornFrom ?? "(earliest date not read)"} to ${p.bornTo ?? "(latest date not read)"}` : "";
      lines.push(`${p.post}: ${[range(p), born, p.asOf ? `age as on ${p.asOf}` : "",
        p.relaxations?.length ? `own relaxations ${p.relaxations.map((r) => `${r.category} ${r.years ?? r.text}`).join(", ")}` : "",
        p.categoryMax?.length ? `upper age ${p.categoryMax.map((c) => `${c.category} ${c.max}`).join(", ")}` : ""].filter(Boolean).join("; ")}`);
    }
    return readableDates(lines.join("\n"));
  }
  return readableDates(describeAiValue(value));
}

/** Field classes for the check list, in words and colours. */
export const CLASS_LOOK: Record<string, { label: string; color: string }> = {
  VERIFIED: { label: "Verified", color: C.green },
  NOT_APPLICABLE: { label: "Not applicable", color: C.green },
  NOT_STATED: { label: "Not stated", color: C.accent },
  NOT_YET_OPEN: { label: "Link not released yet — reviewed", color: C.accent },
  SUPPORTED: { label: "In the official notice — not checked yet", color: C.amber },
  RESEARCH_ONLY: { label: "From research only", color: C.orange },
  UNSUPPORTED: { label: "No official source", color: C.red },
  CONFLICTING: { label: "Sources disagree", color: C.red },
  LEGACY: { label: "Entered before import", color: C.amber },
  MISSING: { label: "Not filled in", color: C.red },
};
