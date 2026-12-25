"use client";

// ═══════════════════════════════════════════════════════════
// Admin: what needs attention today
// ═══════════════════════════════════════════════════════════
//
// Shown above the job list. Lists live jobs with something due, overdue or
// going stale, worked out from the dates and stages already on each record.
// It is a prompt to go and check the official source; it changes nothing.
// Four groups, most pressing first; Housekeeping starts folded.

import { useEffect, useState } from "react";
import Link from "next/link";
import { groupAttention, isPressing, type AttentionLevel, type JobAttention } from "@/lib/cms/attention";

const C = {
  card: "rgba(14,21,38,0.72)", border: "rgba(148,163,184,0.14)", text: "#e2e8f0", muted: "#8c9bb8",
  accent: "#62b5ff", amber: "#d29922", red: "#f85149", green: "#3fb950",
};

const GROUP: Record<AttentionLevel, { color: string; hint: string }> = {
  NOW: { color: C.red, hint: "Closes today or tomorrow, or an exam within 3 days without an admit card link" },
  SOON: { color: C.amber, hint: "Other near exams and closing dates" },
  WATCH: { color: C.accent, hint: "The official notice calls the date tentative; nothing to confirm" },
  CHECK: { color: C.muted, hint: "Dates that have passed and wait for an official source" },
};

interface AiSetupView { model: string | null; modelUsed: string; searchModel: string | null; keySet: boolean; keyEnds: string | null; keyLength: number }
interface AiUsage { cap: number; today: { total: number; failed: number; refused: number; byFeature: Record<string, number> }; lastSevenDays: number; labels: Record<string, string>; setup?: AiSetupView }
interface Loaded { jobs: JobAttention[]; liveCount: number; telegramReady: boolean; ai: AiUsage | null; problem: string | null }

async function fetchAttention(): Promise<Loaded> {
  try {
    const res = await fetch("/api/admin/cms/attention");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    return { jobs: data.jobs ?? [], liveCount: data.liveCount ?? 0, telegramReady: Boolean(data.telegramReady), ai: data.ai ?? null, problem: null };
  } catch (e) {
    return { jobs: [], liveCount: 0, telegramReady: false, ai: null, problem: e instanceof Error ? e.message : String(e) };
  }
}

export function AttentionPanel() {
  const [data, setData] = useState<Loaded | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchAttention().then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, []);

  async function sendNow() {
    setSending(true);
    setSent(null);
    try {
      const res = await fetch("/api/admin/cms/attention", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = await res.json();
      setSent(body.sent === "sent" ? "Sent to your Telegram." : body.error ?? "Telegram did not accept the message.");
    } catch {
      setSent("Could not reach the server.");
    } finally {
      setSending(false);
    }
  }

  if (!data) return null;
  if (data.problem) {
    return <div role="alert" style={{ color: C.red, fontSize: 12, marginBottom: 16 }}>Could not work out what needs attention: {data.problem}</div>;
  }

  const pressing = data.jobs.filter((j) => j.items.some(isPressing));
  const groups = groupAttention(data.jobs);

  return (
    <section aria-label="Needs attention" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: groups.length > 0 ? 12 : 0 }}>
        <div>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#f1f5ff" }}>Needs attention</span>
          <span style={{ fontSize: 12, color: pressing.length > 0 ? C.amber : C.green, marginLeft: 10 }}>
            {pressing.length > 0
              ? `${pressing.length} of ${data.liveCount} live job${data.liveCount === 1 ? "" : "s"}`
              : `Nothing pressing across ${data.liveCount} live job${data.liveCount === 1 ? "" : "s"}`}
          </span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          {sent && <span role="status" style={{ fontSize: 12, color: C.muted }}>{sent}</span>}
          <button
            onClick={() => { void sendNow(); }}
            disabled={sending || !data.telegramReady}
            title={data.telegramReady ? "Sends this list to your own Telegram chat now. The same message arrives every morning." : "Private Telegram messages are not set up yet."}
            style={{ background: "none", border: `1px solid ${C.border}`, color: data.telegramReady ? C.accent : C.muted, cursor: sending || !data.telegramReady ? "not-allowed" : "pointer", fontSize: 12, padding: "4px 10px", borderRadius: 6 }}
          >
            {sending ? "Sending…" : "Send to my Telegram"}
          </button>
        </div>
      </div>

      {groups.map((group) => (
        <details key={group.level} data-attention-group={group.level} open={group.level !== "CHECK"} style={{ borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
          <summary style={{ cursor: "pointer", fontSize: 12, lineHeight: 1.5, color: C.muted }}>
            <b style={{ color: GROUP[group.level].color, fontSize: 13 }}>{group.label} ({group.jobs.length})</b>
            <span style={{ marginLeft: 8 }}>{GROUP[group.level].hint}</span>
          </summary>
          {group.jobs.map((job) => (
            <div key={job.id} style={{ borderLeft: `2px solid ${GROUP[group.level].color}`, margin: "10px 0 0 2px", paddingLeft: 12 }}>
              <Link href={`/admin/cms/${job.id}`} style={{ color: C.text, fontSize: 13, fontWeight: 600, textDecoration: "none" }}>{job.title}</Link>
              <span style={{ color: C.muted, fontSize: 12, marginLeft: 8 }}>{job.organizationName}</span>
              {job.items.map((item) => (
                <div key={item.message} style={{ color: C.text, fontSize: 12, lineHeight: 1.5, marginTop: 3 }}>{item.message}</div>
              ))}
            </div>
          ))}
        </details>
      ))}

      {data.ai && (
        <div style={{ borderTop: `1px solid ${C.border}`, marginTop: groups.length > 0 ? 0 : 12, paddingTop: 10, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
          AI requests today: <b style={{ color: data.ai.today.total >= data.ai.cap ? C.red : C.text }}>{data.ai.today.total} of {data.ai.cap}</b>
          {Object.entries(data.ai.today.byFeature).filter(([, n]) => n > 0).map(([f, n]) => ` · ${data.ai!.labels[f] ?? f} ${n}`).join("")}
          {data.ai.today.failed > 0 ? ` · ${data.ai.today.failed} failed` : ""}
          {data.ai.today.refused > 0 ? ` · ${data.ai.today.refused} stopped by the daily limit` : ""}
          {` · last 7 days: ${data.ai.lastSevenDays}`}
          {data.ai.setup && (
            <div data-ai-setup>
              AI set-up (only you see this): model <b style={{ color: data.ai.setup.model ? C.text : C.red }}>{data.ai.setup.modelUsed}</b>
              {data.ai.setup.model ? "" : " (GEMINI_MODEL is not set: this is the code's fallback)"}
              {data.ai.setup.searchModel ? ` · search model ${data.ai.setup.searchModel}` : ""}
              {" · key "}{data.ai.setup.keySet
                ? <b style={{ color: C.text }}>{data.ai.setup.keyEnds ? `…${data.ai.setup.keyEnds}` : "set"} ({data.ai.setup.keyLength} characters)</b>
                : <b style={{ color: C.red }}>not set</b>}
              {" — compare with the key's ending on Google AI Studio's API keys page."}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
