"use client";

// D4: the daily run's status for the owner. Today's and yesterday's run, step by step, whether the morning message
// was sent (at most once), anything incomplete, and Resume / Stop. Shown only when the daily run is switched on.

import { useEffect, useState } from "react";
import { C, PANEL, quietBtn } from "../import/ui";

interface Step { key: string; state: string; why?: string }
interface Run { day: string; mode: string; status: string; steps: Step[]; notes: string[]; blocked: string[]; digest: { state: string; why?: string }; plan: Array<{ title: string }> | null }
interface Status { mode: "off" | "dry" | "on"; store: boolean; why?: string; today?: Run | null; yesterday?: Run | null; stopped?: boolean; result?: string; error?: string }

export function SchedulePanel() {
  const [st, setSt] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetch("/api/admin/cms/discovery/schedule").then((r) => r.json()).then(setSt).catch(() => setSt(null));
  useEffect(() => { void load(); }, []);
  if (!st || st.mode === "off") return null;
  const act = async (action: string) => {
    setBusy(true);
    const r = await fetch("/api/admin/cms/discovery/schedule", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    setSt(await r.json().catch(() => null)); setBusy(false);
  };
  const line = (r: Run | null | undefined, label: string) => r ? (
    <div data-d4-run={label} style={{ color: r.status === "DONE" ? C.muted : C.amber }}>
      {label}: {r.status.toLowerCase()}{r.mode === "dry" ? " (dry run)" : ""} · {r.steps.length} step{r.steps.length === 1 ? "" : "s"} recorded · message: {r.digest.state.toLowerCase()}{r.digest.why ? ` (${r.digest.why})` : ""}
      {r.blocked.length > 0 && <div>Did not run: {r.blocked.join("; ")}</div>}
      {r.notes.slice(-3).map((n, i) => <div key={i}>Note: {n}</div>)}
    </div>
  ) : <div style={{ color: C.muted }}>{label}: no run.</div>;
  return (
    <div data-d4-panel style={{ ...PANEL, padding: 12, marginBottom: 12, display: "grid", gap: 6, fontSize: 12, color: C.text }}>
      <div style={{ fontWeight: 700 }}>Daily discovery run ({st.mode === "dry" ? "dry run: nothing is prepared" : "on"})</div>
      {!st.store && <div style={{ color: C.amber }}>Not running: {st.why}.</div>}
      {st.stopped && <div data-d4-stopped style={{ color: C.red }}>The kill switch is on: no step runs until it is cleared.</div>}
      {line(st.today, "Today")}
      {line(st.yesterday, "Yesterday")}
      {st.error && <div role="alert" style={{ color: C.red }}>{st.error}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button data-d4-resume disabled={busy || !st.store} onClick={() => { void act("resume"); }} style={quietBtn}>Resume today&apos;s run</button>
        {st.stopped
          ? <button data-d4-clear disabled={busy} onClick={() => { void act("clear-stop"); }} style={quietBtn}>Clear the kill switch</button>
          : <button data-d4-stop disabled={busy || !st.store} onClick={() => { void act("stop"); }} style={{ ...quietBtn, color: C.red, borderColor: `${C.red}66` }}>Stop the daily run</button>}
      </div>
    </div>
  );
}
