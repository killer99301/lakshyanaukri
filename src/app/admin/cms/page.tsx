"use client";
// ═══════════════════════════════════════════════════════════
// Phase D: CMS — Recruitment Records List
// ═══════════════════════════════════════════════════════════

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AttentionPanel } from "./AttentionPanel";
import { ImporterLink } from "./import/ImporterLink";

const S = {
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    flexWrap: "wrap",
    marginBottom: 20,
  } as React.CSSProperties,
  h1: {
    fontSize: 24,
    fontWeight: 800,
    letterSpacing: "-0.01em",
    color: "#f1f5ff",
    margin: 0,
  } as React.CSSProperties,
  btn: {
    padding: "9px 18px",
    background: "linear-gradient(135deg, #f97316, #fb7185)",
    boxShadow: "0 0 22px rgba(249,115,22,0.35)",
    color: "#fff",
    border: "none",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    textDecoration: "none",
    display: "inline-block",
  } as React.CSSProperties,
  card: {
    background: "rgba(14,21,38,0.72)",
    border: "1px solid rgba(148,163,184,0.14)",
    borderRadius: 14,
    overflow: "hidden",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    boxShadow: "0 1px 0 rgba(255,255,255,0.03) inset, 0 18px 40px rgba(0,0,0,0.28)",
  } as React.CSSProperties,
  table: {
    width: "100%",
    borderCollapse: "collapse" as const,
    fontSize: 13,
  } as React.CSSProperties,
  th: {
    textAlign: "left" as const,
    padding: "10px 16px",
    color: "#8c9bb8",
    background: "rgba(7,11,22,0.55)",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.06em",
    textTransform: "uppercase" as const,
    borderBottom: "1px solid #1c2740",
  } as React.CSSProperties,
  td: {
    padding: "12px 16px",
    borderBottom: "1px solid #131c31",
    color: "#e2e8f0",
    verticalAlign: "top" as const,
  } as React.CSSProperties,
  link: {
    color: "#62b5ff",
    textDecoration: "none",
    fontWeight: 600,
    fontSize: 14,
  } as React.CSSProperties,
  empty: {
    textAlign: "center" as const,
    color: "#8c9bb8",
    padding: "60px 24px",
    fontSize: 14,
  } as React.CSSProperties,
};

const STATE_COLORS: Record<string, string> = {
  DRAFT:     "#d29922",
  APPROVED:  "#3fb950",
  PUBLISHED: "#62b5ff",
  ARCHIVED:  "#8c9bb8",
};

const STATE_LABELS: Record<string, string> = {
  DRAFT:     "Draft",
  APPROVED:  "Approved",
  PUBLISHED: "Published",
  ARCHIVED:  "Archived",
};

const FILTERS = ["ALL", "DRAFT", "PUBLISHED", "ARCHIVED"] as const;
type Filter = (typeof FILTERS)[number];

interface RecordRow {
  id: string;
  slug: string;
  draft_state: string;
  organization_id: string;
  organization_name: string;
  title_text: string;
  gov_type: string;
  updated_at: string;
  /** Set the first time the record went live; stays set while it is edited again. */
  published_at?: string | null;
  /** Taken off the website: hidden from every public page, record kept. */
  taken_down?: boolean;
}

// A job that is live but has been reopened for editing: the public still sees
// the last published version.
const editingLive = (r: RecordRow) => Boolean(r.published_at) && (r.draft_state === "DRAFT" || r.draft_state === "APPROVED");

interface ListPage {
  records: RecordRow[];
  /** Records matching the filter and the search, on every page. */
  total: number;
  /** Records held under each filter, whatever is being searched. */
  counts: Record<Filter, number>;
  page: number;
  pageSize: number;
}

const pagerButton = (disabled: boolean): React.CSSProperties => ({
  padding: "6px 12px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 600,
  background: "transparent",
  color: "#e2e8f0",
  border: "1px solid #2b3a5c",
  cursor: disabled ? "default" : "pointer",
  opacity: disabled ? 0.4 : 1,
});

function updatedLabel(iso: string | undefined, now: number): string {
  if (!iso) return "—";
  const then = new Date(iso);
  const days = Math.floor((now - then.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function CmsListPage() {
  return (
    <Suspense fallback={<div style={S.empty}>Loading records…</div>}>
      <JobsList />
    </Suspense>
  );
}

function JobsList() {
  // The address remembers the page, filter and search, so coming back from a
  // job returns to the same place in the list.
  const address = useSearchParams();
  const [typed, setTyped] = useState(address.get("q") ?? "");
  const [query, setQuery] = useState(typed.trim());
  const [filter, setFilter] = useState<Filter>(FILTERS.find((f) => f === address.get("status")) ?? "ALL");
  const [page, setPage] = useState(Math.max(1, Number.parseInt(address.get("page") ?? "1", 10) || 1));
  const [loaded, setLoaded] = useState<{ key: string; at: number; list: ListPage } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const listTop = useRef<HTMLDivElement>(null);

  // Search once typing pauses; a new search starts at its first page.
  useEffect(() => {
    const next = typed.trim();
    if (next === query) return;
    const timer = setTimeout(() => { setQuery(next); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [typed, query]);

  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (filter !== "ALL") params.set("status", filter);
  if (page > 1) params.set("page", String(page));
  const key = params.toString();

  useEffect(() => {
    const suffix = key ? `?${key}` : "";
    if (window.location.search !== suffix) window.history.replaceState(null, "", `${window.location.pathname}${suffix}`);
    // A slower answer to an earlier choice must never replace the current one.
    const request = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/admin/cms/records${suffix}`, { signal: request.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = (await res.json()) as ListPage;
        if (request.signal.aborted) return;
        setLoaded({ key, at: Date.now(), list });
        setFailed(null);
      } catch (e) {
        if (!request.signal.aborted) setFailed({ key, message: String(e) });
      }
    })();
    return () => request.abort();
  }, [key, attempt]);

  const error = failed?.key === key ? failed.message : null;
  if (!loaded) {
    return error
      ? <div style={{ ...S.empty, color: "#f85149" }}>Error: {error}</div>
      : <div style={S.empty}>Loading records…</div>;
  }

  const { records, total, counts, pageSize } = loaded.list;
  const busy = loaded.key !== key && !error;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = (loaded.list.page - 1) * pageSize + 1;
  const goTo = (next: number) => {
    setPage(next);
    listTop.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div>
      <div style={S.header}>
        <div>
          <h1 style={S.h1}>Jobs</h1>
          <div style={{ fontSize: 13, color: "#8c9bb8", marginTop: 4 }}>
            Create a record, fill it with AI Assist, check it, then publish.
          </div>
        </div>
        <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Link href="/admin/cms/discovery" style={{ ...S.btn, background: "none", boxShadow: "none", border: "1px solid #62b5ff66", color: "#62b5ff" }}>New jobs found</Link>
          <Link href="/admin/cms/updates" style={{ ...S.btn, background: "none", boxShadow: "none", border: "1px solid #62b5ff66", color: "#62b5ff" }}>Updates needed</Link>
          <ImporterLink href="/admin/cms/import" style={{ ...S.btn, background: "none", boxShadow: "none", border: "1px solid #62b5ff66", color: "#62b5ff" }}>Smart intake</ImporterLink>
          <Link href="/admin/cms/new" style={S.btn}>+ New job</Link>
        </span>
      </div>

      <AttentionPanel />

      {counts.ALL === 0 ? (
        <div style={{ ...S.card, ...S.empty }}>
          No records yet.{" "}
          <Link href="/admin/cms/new" style={{ color: "#62b5ff" }}>
            Create the first one.
          </Link>
        </div>
      ) : (
        <>
          <div ref={listTop} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14, scrollMarginTop: 72 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {FILTERS.map((f) => {
                const active = filter === f;
                return (
                  <button
                    key={f}
                    onClick={() => { setFilter(f); setPage(1); }}
                    aria-pressed={active}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      background: active ? "#16223d" : "transparent",
                      color: active ? "#fff" : "#8c9bb8",
                      border: `1px solid ${active ? "#f97316" : "#2b3a5c"}`,
                    }}
                  >
                    {f === "ALL" ? "All" : STATE_LABELS[f]}{" "}
                    <span style={{ opacity: 0.7, fontVariantNumeric: "tabular-nums" }}>{counts[f]}</span>
                  </button>
                );
              })}
            </div>
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Search by title or organisation…"
              aria-label="Search jobs"
              style={{
                marginLeft: "auto",
                width: "min(320px, 100%)",
                padding: "8px 12px",
                background: "#070b16",
                border: "1px solid #2b3a5c",
                borderRadius: 8,
                color: "#e2e8f0",
                fontSize: 13,
                fontFamily: "inherit",
              }}
            />
          </div>

          <div aria-busy={busy} style={{ ...S.card, overflowX: "auto", opacity: busy ? 0.6 : 1 }}>
            {error ? (
              <div role="alert" style={{ ...S.empty, color: "#f85149" }}>
                Could not load the list ({error}).{" "}
                <button onClick={() => { setFailed(null); setAttempt((n) => n + 1); }} style={pagerButton(false)}>Try again</button>
              </div>
            ) : records.length === 0 ? (
              <div style={S.empty}>Nothing matches. Clear the search or pick another filter.</div>
            ) : (
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Job</th>
                    <th style={S.th}>Organisation</th>
                    <th style={S.th}>Status</th>
                    <th style={S.th}>Updated</th>
                    <th style={S.th} />
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const color = r.taken_down ? "#f85149" : STATE_COLORS[r.draft_state] ?? "#8c9bb8";
                    return (
                      <tr key={r.id} className="cms-row">
                        <td style={S.td}>
                          <Link href={`/admin/cms/${r.id}`} style={S.link}>
                            {r.title_text ?? r.slug}
                          </Link>
                          <div style={{ color: "#6e7681", fontSize: 11, marginTop: 3 }}>{r.slug}</div>
                        </td>
                        <td style={S.td}>
                          {r.organization_name ?? r.organization_id}
                          <div style={{ color: "#6e7681", fontSize: 11, marginTop: 3 }}>{r.gov_type ?? ""}</div>
                        </td>
                        <td style={S.td}>
                          <span style={{
                            display: "inline-block",
                            padding: "2px 10px",
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 600,
                            background: color + "22",
                            color,
                            border: `1px solid ${color}44`,
                            whiteSpace: "nowrap",
                          }}>
                            {r.taken_down ? "Off the website" : editingLive(r) ? "Live · being edited" : STATE_LABELS[r.draft_state] ?? r.draft_state}
                          </span>
                        </td>
                        <td style={{ ...S.td, color: "#8c9bb8", fontSize: 12, whiteSpace: "nowrap" }}>
                          {updatedLabel(r.updated_at, loaded.at)}
                        </td>
                        <td style={{ ...S.td, textAlign: "right", whiteSpace: "nowrap" }}>
                          {(r.draft_state === "PUBLISHED" || editingLive(r)) && !r.taken_down && (
                            <a
                              href={`/jobs/${r.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: "#8c9bb8", fontSize: 12, textDecoration: "none", marginRight: 14 }}
                            >
                              View live ↗
                            </a>
                          )}
                          <Link href={`/admin/cms/${r.id}`} style={{ color: "#62b5ff", fontSize: 12, fontWeight: 600, textDecoration: "none" }}>
                            Open →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          {!error && total > 0 && (
            <nav aria-label="Pages of jobs" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 14, fontSize: 12, color: "#8c9bb8", fontVariantNumeric: "tabular-nums" }}>
              <span role="status">
                Showing {first}–{first + records.length - 1} of {total} {total === 1 ? "record" : "records"}
              </span>
              {pages > 1 && (
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button disabled={busy || loaded.list.page <= 1} onClick={() => goTo(loaded.list.page - 1)} style={pagerButton(loaded.list.page <= 1)}>← Previous</button>
                  Page {loaded.list.page} of {pages}
                  <button disabled={busy || loaded.list.page >= pages} onClick={() => goTo(loaded.list.page + 1)} style={pagerButton(loaded.list.page >= pages)}>Next →</button>
                </span>
              )}
            </nav>
          )}
          <style>{".cms-row td { transition: background-color .15s ease; } .cms-row:hover td { background: rgba(99,102,241,0.08); }"}</style>
        </>
      )}
    </div>
  );
}
