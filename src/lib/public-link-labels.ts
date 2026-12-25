// ═══════════════════════════════════════════════════════════
// Public link labels (owner-controlled publication, design rev. 3, §1.3)
// ═══════════════════════════════════════════════════════════
//
// A public link is called "official" only when its host is listed for the
// job's organisation in the code-reviewed registry (trusted-domains.ts,
// subdomains included). A listed application partner is "Apply Online" with
// the words "Applications are taken on <host>", never presented as the body's
// own site. Anything else is named by kind only. A job-news or aggregator site
// is never an Apply destination: it can only be "Other link".
//
// Worked out when the page is rendered, from the job's links and its
// organisation, so an existing published page takes these words at the next
// build without being published again. Pure: no database, no network.

import { hostOf, originForUrl } from "@/lib/cms/importer/trusted-domains";
import { PORTALS } from "@/lib/cms/importer/links";
import { KNOWN_AGGREGATORS } from "@/intelligence/org-registry";
import { isPdfAddress } from "@/lib/pdf-address";

/** A job-news site or aggregator: never an Apply Online destination (P2). */
export function isAggregatorHost(host: string | null): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/^www\./, "");
  if (PORTALS.test(h)) return true;
  return Object.keys(KNOWN_AGGREGATORS).some((d) => h === d.toLowerCase() || h.endsWith(`.${d.toLowerCase()}`));
}

export type PublicLinkKind = "notification" | "website" | "apply";

export interface PublicLinkWords {
  /** The words on the button or link. */
  label: string;
  /** The host is the recruiting body's own (AUTHORITY for this organisation). */
  official: boolean;
  /** May be shown as the Apply Online button. False for an aggregator, always. */
  asApply: boolean;
  /** A line under an application partner's button: where applications are taken. */
  note?: string;
  host: string | null;
}

/** The words on every application button (owner, 25 Dec 2026; the same as linkLabel("APPLY")). */
const APPLY = "Apply online";
const BY_KIND: Record<PublicLinkKind, string> = { notification: "Notification link", website: "Website link", apply: "Application link" };
const OFFICIAL: Record<PublicLinkKind, string> = { notification: "Official notification", website: "Official Website", apply: APPLY };

/**
 * Application pages run by another body, each checked on the recruiting body's own site for ONE recruitment: the
 * exact https registration path (never its whole host) and the notification it belongs to. A listed page is
 * "Apply Online" with where applications are taken only on the job with that notification number; it is never
 * called the body's own site, and the trusted-domains registry is not changed by it.
 * Fast import D2 (owner's decision, 4 Dec 2026): the notification binding is required; a page is not trusted for
 * another recruitment of the same body.
 */
export const VERIFIED_APPLICATION_PAGES: Array<{ organizationId: string; url: string; notificationNumber: string; checked: string }> = [
  // SBI Assistant Manager (Engineer – Fire), CRPD/SCO/2026-27/29: SBI's careers page (sbi.bank.in) links to this
  // IBPS-run registration page. Checked by the owner, 10 Nov 2026. Other IBPS registration pages are not covered.
  { organizationId: "sbi", url: "https://ibpsreg.ibps.in/sbiameoct26/", notificationNumber: "CRPD/SCO/2026-27/29", checked: "2026-11-10" },
];

const compact = (s: string) => s.toUpperCase().replace(/\s+/g, "");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The job's notification number names the listed one ("Advt. No. CRPD/SCO/2026-27/29"), not a longer one (".../290"). */
export function sameNotification(listed: string, jobNumber: string | null | undefined): boolean {
  if (!jobNumber) return false;
  return new RegExp(`(?:^|[^A-Z0-9])${escape(compact(listed))}(?![A-Z0-9])`).test(compact(jobNumber));
}

/**
 * The listed page this link opens, for this recruitment: https, the same host, the page's path or a page under it
 * (no other host, no near path), and the job's notification number is the page's own.
 */
export function verifiedApplicationPage(organizationId: string | undefined, url: string | undefined | null, notificationNumber: string | null | undefined) {
  if (!organizationId || !url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  return VERIFIED_APPLICATION_PAGES.find((p) => {
    if (p.organizationId !== organizationId || !sameNotification(p.notificationNumber, notificationNumber)) return false;
    const listed = new URL(p.url);
    const path = listed.pathname.endsWith("/") ? listed.pathname : `${listed.pathname}/`;
    const asked = u.pathname.endsWith("/") ? u.pathname : `${u.pathname}/`;
    return u.host.toLowerCase() === listed.host && asked.startsWith(path);
  }) ?? null;
}

/** opts.notificationNumber: the job's own, needed for a checked registration page (an apply link) to be "Apply Online". */
export function publicLinkWords(organizationId: string | undefined, url: string | undefined | null, kind: PublicLinkKind, opts: { notificationNumber?: string | null } = {}): PublicLinkWords {
  const host = hostOf(url ?? null);
  if (isAggregatorHost(host)) return { label: "Other link", official: false, asApply: false, host };
  const origin = originForUrl(organizationId ?? "", url ?? null);
  // "Notification PDF" says what it is, on any host, and only when the address is a PDF.
  if (kind === "notification" && isPdfAddress(url)) return { label: "Notification PDF", official: origin.role === "AUTHORITY", asApply: false, host };
  if (origin.role === "AUTHORITY") return { label: OFFICIAL[kind], official: true, asApply: kind === "apply", host };
  if (kind === "apply" && origin.role === "PARTNER" && (origin.purposes.includes("application") || origin.purposes.includes("all"))) {
    return { label: APPLY, official: false, asApply: true, note: `Applications are taken on ${host}`, host };
  }
  if (kind === "apply" && verifiedApplicationPage(organizationId, url, opts.notificationNumber)) {
    return { label: APPLY, official: false, asApply: true, note: `Applications are taken on ${host}`, host };
  }
  return { label: BY_KIND[kind], official: false, asApply: kind === "apply", host };
}

/** Shown where a job has no notification link (D5). */
export const NO_NOTICE_ADVICE = "Check the recruiting body's official notice before applying.";
