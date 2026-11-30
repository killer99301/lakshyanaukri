// ═══════════════════════════════════════════════════════════
// Which hosts may speak for which organisation, and for what
// ═══════════════════════════════════════════════════════════
//
// Pure and client-safe. A reviewed list, changed only in code. AUTHORITY
// hosts are the recruiting body's own; PARTNER hosts (an exam agency, a
// national application portal) are trusted only for the purposes listed.
// A host not listed for the job's organisation is UNLISTED: its documents
// can be read and shown, never used to verify a value.
//
// Adding an organisation is one entry here. Keys are recruitments.organization_id.

import type { Purpose } from "@/lib/cms/importer/fields";

export type OriginRole = "AUTHORITY" | "PARTNER" | "UNLISTED" | "NONE";

/**
 * `path` (Fast import C4): a host shared by many organisations is trusted for one of them only at the addresses
 * whose path matches (SBI's registrations on ibpsreg.ibps.in are all under "/sbi…"). Without the path, or with
 * another, it is UNLISTED: never trusted by host alone.
 */
interface HostEntry { host: string; role: "AUTHORITY" | "PARTNER"; purposes: Array<Purpose | "all">; path?: RegExp }

export const TRUSTED_DOMAINS: Record<string, HostEntry[]> = {
  // LIC Housing Finance apprentices: LIC HFL is the authority; BFSI SSC runs
  // the exam and takes the fee; applications go through the NATS portal.
  "lic-hfl": [
    { host: "lichousing.com", role: "AUTHORITY", purposes: ["all"] },
    { host: "bfsissc.com", role: "PARTNER", purposes: ["exam", "fee_payment"] },
    { host: "nats.education.gov.in", role: "PARTNER", purposes: ["application"] },
  ],
  ssc: [{ host: "ssc.gov.in", role: "AUTHORITY", purposes: ["all"] }],
  upsc: [
    { host: "upsc.gov.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "upsconline.gov.in", role: "AUTHORITY", purposes: ["all"] },
    // Fast import C4 (owner's GO, 30 Nov 2026): UPSC's Online Recruitment Application portal, named in its
    // advertisements ("https://upsconline.nic.in"): trusted where candidates apply and pay, not for the notice itself.
    { host: "upsconline.nic.in", role: "PARTNER", purposes: ["application", "fee_payment"] },
  ],
  bpsc: [
    { host: "bpsc.bihar.gov.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "bpsc.bih.nic.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "onlinebpsc.bihar.gov.in", role: "AUTHORITY", purposes: ["all"] },
  ],
  ibps: [{ host: "ibps.in", role: "AUTHORITY", purposes: ["all"] }],
  // State Bank of India (owner's decision, 2026-11-09): sbi.bank.in, where SBI's careers page and its notice PDFs
  // are served. Its other names are not added until confirmed. The IBPS-run registration site
  // (ibpsreg.ibps.in) is NOT listed: SBI links to it advertisement by advertisement, and this registry is per
  // organisation, so it stays neutrally labelled ("Application link").
  // Fast import C4 (owner's GO, 30 Nov 2026): ibpsreg.ibps.in is trusted for SBI only at its SBI registrations
  // (path "/sbi…", as SBI's careers page links them), and only for applying and paying; any other bank's
  // registration on the same host stays unlisted.
  sbi: [
    { host: "sbi.bank.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "ibpsreg.ibps.in", role: "PARTNER", purposes: ["application", "fee_payment"], path: /^\/sbi[a-z0-9]/i },
  ],
  // Fast import C4: the organisations of the first batch (29–30 Nov 2026), each its own published site.
  ntpc: [{ host: "ntpc.co.in", role: "AUTHORITY", purposes: ["all"] }],
  rcfl: [{ host: "rcfltd.com", role: "AUTHORITY", purposes: ["all"] }],
  "uttar-pradesh-subordinate-services-selec": [{ host: "upsssc.gov.in", role: "AUTHORITY", purposes: ["all"] }],
  // Bihar Technical Service Commission. Its online form runs on its own NIC
  // PARIKSHA portal (owner's decision, 2026-10-25): trusted for applications
  // only, never for the notice, eligibility, age, vacancies or fees. Other
  // pariksha.nic.in sites are not covered.
  btsc: [
    { host: "btsc.bihar.gov.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "btsc.pariksha.nic.in", role: "PARTNER", purposes: ["application"] },
  ],
  rrb: [
    { host: "rrbcdg.gov.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "rrbapply.gov.in", role: "AUTHORITY", purposes: ["all"] },
    { host: "indianrailways.gov.in", role: "AUTHORITY", purposes: ["all"] },
  ],
};

/** Hostname without "www.", lower case; null when the address cannot be read. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const covers = (entryHost: string, host: string) => host === entryHost || host.endsWith(`.${entryHost}`);

/** The role and purposes of a host for an organisation, frozen into each retrieval. A path-limited entry needs the path. */
export function originFor(organizationId: string, host: string | null, path?: string | null): { role: OriginRole; purposes: Array<Purpose | "all"> } {
  if (!host) return { role: "NONE", purposes: [] };
  const entry = (TRUSTED_DOMAINS[organizationId] ?? []).find((e) => covers(e.host, host) && (!e.path || (!!path && e.path.test(path))));
  return entry ? { role: entry.role, purposes: entry.purposes } : { role: "UNLISTED", purposes: [] };
}

/** The same for a whole address: its host and its path. */
export function originForUrl(organizationId: string, url: string | null | undefined): { role: OriginRole; purposes: Array<Purpose | "all"> } {
  const host = hostOf(url);
  let path: string | null = null;
  try { path = url ? new URL(url).pathname : null; } catch { path = null; }
  return originFor(organizationId, host, path);
}

/** Whether a document from this origin may verify a field with this purpose. */
export function authorityCovers(role: OriginRole, purposes: string[], purpose: Purpose): boolean {
  if (role === "AUTHORITY") return true;
  if (role === "PARTNER") return purposes.includes(purpose);
  return false;
}
