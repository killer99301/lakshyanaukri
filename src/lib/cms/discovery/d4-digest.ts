// ═══════════════════════════════════════════════════════════
// Discovery D4: the morning message (pure)
// ═══════════════════════════════════════════════════════════
//
// One private message to the owner's admin chat (never the public channel), built from the day's run record and a
// few counts. It says what happened, including what did not: failed portals, stale sources, an incomplete run
// yesterday, a dry run. Prepared imports are always "for your review", never verified. At most 4,096 characters
// (Telegram's limit), HTML-escaped as the attention digest is.

export interface D4DigestInput {
  day: string;
  mode: "dry" | "on";
  status: string;
  blocked?: string[];
  portals?: Array<{ id: string; status: string; error?: string }>;
  newLeads?: number;
  prepared?: Array<{ title: string; reviewUrl: string; lastSeen: string | null }>;
  wouldPrepare?: string[];
  notPrepared?: Array<{ title: string; why: string }>;
  needsOrganisation?: number;
  proposals?: number;
  budget?: { requests: number; requestsLimit: number; siteTotal: number; cap: number; headroom: number } | null;
  notes?: string[];
  previous?: { day: string; status: string; notes: string[] } | null;
  adminUrl: string;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const MAX = 4096;

export function buildD4Digest(i: D4DigestInput): string {
  const L: string[] = [`<b>LakshyaNaukri discovery — ${esc(i.day)}${i.mode === "dry" ? " (dry run: nothing prepared)" : ""}</b>`];
  if (i.previous && i.previous.status !== "DONE") {
    L.push("", `⚠️ Yesterday's run (${esc(i.previous.day)}) did not finish: ${esc(i.previous.status.toLowerCase())}${i.previous.notes.length ? ` — ${esc(i.previous.notes.slice(-2).join("; "))}` : ""}.`);
  }
  if (i.blocked?.length) {
    L.push("", `Did not run today: ${esc(i.blocked.join("; "))}.`, "", esc(`${i.adminUrl}/admin/cms/discovery`));
    return clip(L);
  }
  if (i.portals) {
    const failed = i.portals.filter((p) => p.status !== "OK" && p.status !== "EMPTY");
    L.push("", `Portals: ${i.portals.length} checked${failed.length ? `, ${failed.length} failed (${esc(failed.map((p) => `${p.id}: ${p.error ?? p.status}`).join("; "))})` : ""}`);
    if (failed.length === i.portals.length && i.portals.length) L.push("No portal could be read today: anything prepared comes from leads found earlier (their last-seen dates are shown).");
  } else {
    L.push("", "Portals: not checked today (the check did not run).");
  }
  if (i.newLeads !== undefined) L.push(`New leads today: ${i.newLeads}`);
  if (i.mode === "dry") {
    L.push("", i.wouldPrepare?.length ? `Would prepare (${i.wouldPrepare.length}):` : "Would prepare: none qualifies today.");
    for (const t of (i.wouldPrepare ?? []).slice(0, 10)) L.push(`  • ${esc(t)}`);
  } else {
    L.push("", i.prepared?.length ? `Ready for your review (prepared on schedule, research until you check the official notice): ${i.prepared.length}` : "Ready for your review: none prepared today.");
    for (const p of (i.prepared ?? []).slice(0, 10)) L.push(`  • ${esc(p.title)}${p.lastSeen ? ` (last seen on a portal ${esc(p.lastSeen)})` : ""} — ${esc(p.reviewUrl)}`);
    if (i.notPrepared?.length) {
      L.push(`Not prepared: ${i.notPrepared.length}`);
      for (const n of i.notPrepared.slice(0, 5)) L.push(`  • ${esc(n.title)}: ${esc(n.why)}`);
    }
  }
  const choice: string[] = [];
  if (i.needsOrganisation) choice.push(`${i.needsOrganisation} need you to choose the organisation`);
  if (i.proposals) choice.push(`${i.proposals} link proposal${i.proposals === 1 ? "" : "s"} to confirm or reject`);
  if (choice.length) L.push(`Needs your choice: ${choice.join("; ")}`);
  if (i.budget) L.push(`AI today: preparation ${i.budget.requests} of ${i.budget.requestsLimit} · site ${i.budget.siteTotal} of ${i.budget.cap} (${i.budget.headroom} kept for you)`);
  if (i.status !== "DONE" && i.status !== "RUNNING") L.push("", `Run status: ${esc(i.status.toLowerCase())}.`);
  for (const n of (i.notes ?? []).slice(-3)) L.push(`Note: ${esc(n)}`);
  L.push("", esc(`${i.adminUrl}/admin/cms/discovery`));
  return clip(L);
}

function clip(lines: string[]): string {
  const text = lines.join("\n");
  return text.length <= MAX ? text : `${text.slice(0, MAX - 40)}\n…(shortened; see the admin)`;
}
