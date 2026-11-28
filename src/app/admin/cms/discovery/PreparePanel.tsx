"use client";

// D3: "Prepare the next N" and today's free-tier use. One lead per request, in turn, with a stop button; closing the
// page stops after the current lead. Each prepared import waits on its lead for the admin's review in Smart intake:
// nothing here saves, publishes or links anything.

import { useEffect, useRef, useState } from "react";
import { C, PANEL, inputStyle, quietBtn } from "../import/ui";

interface Overview {
  state: "OFF" | "READY" | "UNAVAILABLE"; problems?: string[]; budgetProblem?: string;
  budget?: { leads: number; requests: number; siteTotal: number; cap: number; limits: { leadsPerDay: number; requestsPerDay: number; requestsPerLead: number; headroom: number; batch: number } };
  next: Array<{ id: string; title: string }>;
}

export function PreparePanel({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(3);
  const [ov, setOv] = useState<Overview | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const stop = useRef(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/cms/discovery/prepare?next=${n}`).then((r) => r.json()).then((d) => { if (alive) setOv(d as Overview); }).catch(() => { if (alive) setOv(null); });
    return () => { alive = false; };
  }, [n, tick]);

  if (!ov || ov.state === "OFF") return null;
  if (ov.state === "UNAVAILABLE") {
    return <div data-prepare-panel="UNAVAILABLE" style={{ ...PANEL, padding: 12, marginBottom: 12, color: C.amber, fontSize: 12 }}>Automatic preparation is unavailable: {(ov.problems ?? []).join("; ")}.</div>;
  }
  const b = ov.budget;
  const run = async () => {
    setRunning(true); stop.current = false; setLog([]);
    for (const l of ov.next) {
      if (stop.current) { setLog((x) => [...x, "Stopped."]); break; }
      setLog((x) => [...x, `Preparing “${l.title.slice(0, 80)}”…`]);
      const res = await fetch(`/api/admin/cms/discovery/leads/${l.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "PREPARE", batch: true }) });
      const d = await res.json().catch(() => ({}));
      const o = d.outcome as { state: string; why?: string; code?: string } | undefined;
      setLog((x) => [...x.slice(0, -1), `“${l.title.slice(0, 80)}”: ${!res.ok ? (d.error ?? `HTTP ${res.status}`) : o?.state === "READY" ? "prepared import ready" : o?.why ?? o?.state}`]);
      if (o && (o.code === "BUDGET" || o.code === "UNCERTAIN")) { setLog((x) => [...x, "Stopped: today's budget, or its count, does not allow more."]); break; }
    }
    setRunning(false); setTick((t) => t + 1); onDone();
  };
  return (
    <div data-prepare-panel="READY" style={{ ...PANEL, padding: 12, marginBottom: 12, display: "grid", gap: 6, fontSize: 12, color: C.text }}>
      <div style={{ fontWeight: 700 }}>Prepare imports automatically</div>
      <div style={{ color: C.muted, lineHeight: 1.5 }}>
        Reads, with Smart intake, only addresses it may read automatically: official sites, and portal pages whose published terms permit it (none at present, so leads seen only on portals are left for you to open in Smart intake). The result is kept as a preview on the lead for you to review.
        Nothing is saved to a job or published; every value stays research until you check the official notice.
      </div>
      {b ? (
        <div data-prepare-budget style={{ color: C.muted }}>
          Today: {b.leads} of {b.limits.leadsPerDay} leads, {b.requests} of {b.limits.requestsPerDay} AI requests (at most {b.limits.requestsPerLead} a lead).
          The site has used {b.siteTotal} of its {b.cap} AI requests; the last {b.limits.headroom} are kept for you.
        </div>
      ) : <div data-prepare-budget style={{ color: C.amber }}>{ov.budgetProblem ?? "Today's use could not be read."}</div>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <select aria-label="How many leads" value={n} onChange={(e) => setN(Number(e.target.value))} disabled={running} style={{ ...inputStyle, width: 70 }}>
          {[1, 2, 3, 4, 5].map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <button data-prepare-next disabled={running || !b || ov.next.length === 0} onClick={() => { void run(); }} style={quietBtn}>
          Prepare the next {Math.min(n, ov.next.length)} {ov.next.length === 1 ? "lead" : "leads"}
        </button>
        {running && <button data-prepare-stop onClick={() => { stop.current = true; }} style={{ ...quietBtn, color: C.red, borderColor: `${C.red}66` }}>Stop after this lead</button>}
        {!running && ov.next.length === 0 && <span style={{ color: C.muted }}>No lead qualifies now.</span>}
      </div>
      {log.length > 0 && <ul data-prepare-log style={{ margin: 0, paddingLeft: 18, color: C.muted }}>{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
    </div>
  );
}
