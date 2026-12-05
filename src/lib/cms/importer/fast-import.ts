// ═══════════════════════════════════════════════════════════
// Fast import C7: validated pre-ticking for a prepared recruitment package
// ═══════════════════════════════════════════════════════════
//
// Pure. Runs only on a preview read by code from a deliberately prepared package (R5's "Use prepared text without
// AI" with research marked prepared). It never publishes and never saves: it only decides which values start
// ticked, and says why on each item.
//
// Ticks (only a FILL or MATCHES item with no conflict and no doubt):
//   - a total of vacancies that agrees with everything else in the package (a post-wise table, or a category split);
//   - a link on the recruiting body's own site (C4), with nothing suspicious about it; an Apply Online link on a
//     listed partner's application site, or on a registration page checked for this notification (D2).
// Unticks, with the reason said:
//   - a separate total or category split when a vacancy table is offered (the table is the job's figures; saving both
//     is refused), or any of them when the table's sum and the total disagree;
//   - an application or fee date whose own line is about an exam, an admit card or a result;
//   - a last date before the opening date (both);
//   - eligibility whose posts are not the vacancy table's posts;
//   - any other link (a partner is never called the body's own site).
// Never ticks a value that replaces one already on the job (REPLACE / REPLACE_VERIFIED): existing (and published)
// values change only by the admin's own tick.

import type { Proposal, ProposalItem } from "@/lib/cms/importer/proposal";
import { deriveVacancies, type VacancyTable } from "@/lib/vacancy-table";
import { originForUrl, hostOf } from "@/lib/cms/importer/trusted-domains";
import { verifiedApplicationPage } from "@/lib/public-link-labels";

export interface PackageCheckResult { ticked: number; unticked: number; notes: string[] }

const APPLICATION_DATES = ["dates.applicationOpenDate", "dates.applicationCloseDate", "dates.feePaymentCloseDate", "dates.correctionWindowEnd"];
/** Words that make a date line about the examination, not the application window. */
const EXAM_WORDS = /\b(?:exam(?:ination)?s?|tier[\s-]*(?:i{1,3}|[1-3])\b|cbt|computer[\s-]+based\s+test|written\s+test|admit\s*cards?|admission\s+certificates?|call\s+letters?|results?|interviews?|skill\s+test)\b/i;
const OFFICIAL_LINK_TYPES = new Set(["APPLY_ONLINE", "OFFICIAL_WEBSITE", "OFFICIAL_NOTIFICATION", "CORRIGENDUM"]);

/** The same post: the same words, in any order, plurals evened out ("Assistant Manager" is not "Manager"). */
const words = (s: string) => [...new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map((w) => w.replace(/s$/, "")))].sort().join(" ");
const samePost = (a: string, b: string) => words(a) === words(b);

function flag(item: ProposalItem, note: string) { if (!item.flags.includes(note)) item.flags.push(note); }
const tickable = (i: ProposalItem) => !i.conflict && (i.action === "FILL" || i.action === "MATCHES");
/** A reader's doubt, a split that does not add up, or a post with no age: never ticked by the package check. */
const doubted = (i: ProposalItem) => i.doubtful === true || i.flags.some((f) => /^the posts add up to|^no age was read for/.test(f));

/**
 * notRead (D1): what the text gives but code could not read at all (no item to show), counted with what is left.
 * organizationId and notificationNumber (D2): the job's, for an apply link run by another body — a listed partner's
 * application site, or a registration page checked for this one notification.
 */
export function applyPackageChecks(proposal: Proposal, opts: { notRead?: string[]; organizationId?: string; notificationNumber?: string | null } = {}): PackageCheckResult {
  const res: PackageCheckResult = { ticked: 0, unticked: 0, notes: [] };
  const untick = (i: ProposalItem, why: string) => { flag(i, why); if (i.defaultTicked) { i.defaultTicked = false; res.unticked++; } };
  const tick = (i: ProposalItem, why: string) => {
    if (!tickable(i)) return; // never over a value already on the job
    flag(i, why);
    if (!i.defaultTicked) { i.defaultTicked = true; res.ticked++; }
  };
  const items = proposal.items;

  // ── Vacancies: one set of figures, and it must add up ──
  const tables = items.filter((i) => i.kind === "FIELD" && i.fieldPath === "vacancies.table" && !i.conflict);
  const totals = items.filter((i) => i.kind === "FIELD" && i.fieldPath === "vacancies.total");
  const splits = items.filter((i) => i.kind === "FIELD" && i.fieldPath === "vacancies.breakdown");
  const table = tables.length === 1 ? tables[0] : null;
  const tablePosts: string[] = [];
  if (table) {
    const t = table.value as VacancyTable;
    for (const r of t.rows ?? []) if (r.at?.post) tablePosts.push(r.at.post);
    const sum = deriveVacancies(t).total;
    const agree = (n: unknown) => typeof n === "number" && !!sum && sum.complete && sum.value === n;
    const disagreeing = totals.filter((x) => typeof x.value === "number" && !agree(x.value));
    if (disagreeing.length) {
      const note = `the vacancy table adds up to ${sum?.complete ? sum.value : "an incomplete figure"}, the text's total is ${disagreeing.map((x) => x.value).join(" / ")} — check both against the notice before saving either`;
      for (const i of [table, ...totals]) untick(i, note);
    } else if (tickable(table) && !doubted(table)) {
      tick(table, `ticked: the package's vacancy table${sum?.complete ? ` (adds up to ${sum.value})` : ""}, with nothing in the package contradicting it`);
    }
    for (const x of [...totals.filter((t) => !disagreeing.includes(t)), ...splits]) untick(x, "not ticked: the vacancy table above is the job's figures, and the total is calculated from it");
  } else {
    // No table: a total ticks when nothing in the package contradicts it (one value, and any category split adds up to it).
    for (const t of totals) {
      if (totals.length > 1 || typeof t.value !== "number" || doubted(t)) continue;
      const bad = splits.some((b) => Array.isArray(b.value) && (b.value as Array<{ count?: number }>).reduce((n, r) => n + (r.count ?? 0), 0) !== t.value);
      if (bad) continue; // proposal.ts has already said so and left both unticked
      tick(t, "ticked: the package's total, and nothing in the package contradicts it");
    }
  }

  // ── Dates: an application or fee date must be about the application window ──
  for (const i of items.filter((x) => x.kind === "FIELD" && APPLICATION_DATES.includes(x.fieldPath))) {
    const quotes = i.claims.map((c) => c.quote ?? "").join(" ");
    if (EXAM_WORDS.test(quotes) && !/\b(?:apply|application|registration|fee|online)\b/i.test(quotes)) {
      untick(i, "not ticked: its line is about an exam, an admit card or a result, not the application window — check which date this is");
    }
  }
  const one = (path: string) => { const xs = items.filter((x) => x.kind === "FIELD" && x.fieldPath === path && typeof x.value === "string"); return xs.length === 1 ? xs[0] : null; };
  const open = one("dates.applicationOpenDate"), close = one("dates.applicationCloseDate"), fee = one("dates.feePaymentCloseDate");
  if (open && close && (close.value as string) < (open.value as string)) {
    for (const i of [open, close]) untick(i, `not ticked: the last date (${close.value}) is before the opening date (${open.value})`);
  }
  if (open && fee && (fee.value as string) < (open.value as string)) untick(fee, `not ticked: the fee deadline (${fee.value}) is before the opening date (${open.value})`);

  // ── Eligibility: post by post, the same posts as the vacancy table ──
  if (tablePosts.length) {
    for (const e of items.filter((x) => x.kind === "FIELD" && x.fieldPath === "eligibility" && Array.isArray(x.value))) {
      const posts = (e.value as Array<{ post: string }>).map((p) => p.post);
      const strangers = posts.filter((p) => !tablePosts.some((t) => samePost(p, t)));
      if (strangers.length) untick(e, `not ticked: ${strangers.map((p) => `“${p}”`).join(", ")} is not a post of the vacancy table — check the post names`);
    }
  }

  // ── Links: the body's own site; for Apply Online also a listed partner's application site, or a registration
  // page checked for this notification (D2). Never a host or path that merely looks like the body's. ──
  let partnerApply = false;
  for (const l of items.filter((x) => x.kind === "LINK")) {
    const v = l.value as { type?: string; official?: boolean; url?: string };
    // The proposal's own note on a listed partner's site is a description, not a doubt.
    const blocking = l.flags.filter((f) => f !== "tracking removed" && f !== "found in research text" && !/the application site listed for this organisation — run by another body/.test(f));
    const https = (v.url ?? "").toLowerCase().startsWith("https://");
    const origin = originForUrl(opts.organizationId ?? "", v.url ?? null);
    const partnerSite = v.type === "APPLY_ONLINE" && https && origin.role === "PARTNER" && (origin.purposes.includes("application") || origin.purposes.includes("all"));
    const checkedPage = v.type === "APPLY_ONLINE" && !partnerSite ? verifiedApplicationPage(opts.organizationId, v.url, opts.notificationNumber) : null;
    if (v.official === true && OFFICIAL_LINK_TYPES.has(v.type ?? "") && blocking.length === 0) {
      tick(l, "ticked: on the recruiting body's own site");
    } else if ((partnerSite || checkedPage) && blocking.length === 0) {
      tick(l, checkedPage
        ? `ticked: Apply Online on ${hostOf(v.url)}, the registration page checked for this notification (${checkedPage.notificationNumber}) — run by another body, not the recruiting body's own site`
        : "ticked: the application site listed for this organisation (run by another body, not its own site)");
      if (l.defaultTicked) partnerApply = true;
    } else if (l.defaultTicked === false && v.official !== true) {
      flag(l, v.type === "APPLY_ONLINE"
        ? "not ticked: not the recruiting body's own site, and not a registration page checked for this notification — check that the body's own notice or careers page links here before ticking"
        : "not ticked: not on the recruiting body's own site — check the address before ticking");
    }
  }
  // The proposal's "no Apply Online link from the recruiting body" warning is answered by the ticked partner link.
  if (partnerApply) proposal.warnings = proposal.warnings.filter((w) => !w.startsWith("No Apply Online link from the recruiting body"));

  // ── Everything that stays for the admin is said once, at the top ──
  const left = items.filter((i) => !i.defaultTicked && i.action !== "MATCHES");
  const notRead = opts.notRead ?? [];
  const ticked = items.filter((i) => i.defaultTicked).length;
  // D1: never "0 left" while the text gives something code could not read.
  const unread = notRead.length ? ` Not read, so not in the draft: ${notRead.join(", ")} (${notRead.length} more for you to enter in the job editor).` : "";
  res.notes.push(`Prepared package checked: ${ticked} value${ticked === 1 ? "" : "s"} ticked after the checks; ${left.length + notRead.length} left for you to decide (each says why).${unread} Nothing is published from here.`);
  return res;
}
