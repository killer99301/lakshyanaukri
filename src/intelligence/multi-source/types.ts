// ═══════════════════════════════════════════════════════════
// Phase 9A: Multi-Source Discovery — Internal Types
// ═══════════════════════════════════════════════════════════

import type { SourceTier } from "../types";

// ─── Raw hit from one source adapter ─────────────────────────

export interface RawDiscovery {
  sourceId: string;
  sourceName: string;
  sourceTier: SourceTier;
  sourceUrl: string;
  organizationId: string;
  organizationName: string;
  title: string;
  href: string;
  notificationNumber?: string;
  normalizedNotifNumber: string;
  pdfUrl?: string;
  nearbyDate?: string;
  /** The text after the link in its own row, and where it stopped (extractLinks); HTML listings only. */
  rowText?: string;
  rowTextEnds?: "ROW_END" | "NEXT_LINK" | "LIMIT";
  /** Set by the CMS discovery collector (C2): this link's rows on the page print different last dates, so none is taken. */
  rowDateConflict?: boolean;
  /** The different last dates those rows print (with rowDateConflict or rowDateAmbiguous). */
  rowDatesSeen?: string[];
  /** Set by the CMS discovery collector: this link is printed on several rows and not every row prints a last date of
   * its own, so which announcement a printed date belongs to is not known; none is taken (borrowing fix). */
  rowDateAmbiguous?: boolean;
  titleSimilarityKey: string;
  sourceUrlFingerprint: string;
  confidence: number;
  discoveredAt: string;
  rawExcerpt: string;
  /** Set by the CMS discovery collector: a recruitment announced, or an update (result, admit card…) of one. */
  kind?: "NEW" | "UPDATE";
}

// ─── Clustering ───────────────────────────────────────────────

// MERGED:        Strong identity: exact notif# OR exact URL OR PDF hash match.
//                Safe to produce one candidate.
// POSSIBLE_MATCH: Title similarity >= 0.75 across sources — supporting signal only.
//                 Human must verify before treating as same recruitment.
// HELD:          No match basis, not enough evidence even for POSSIBLE_MATCH.
//                Not surfaced; logged only.
export type ClusterStatus = "MERGED" | "POSSIBLE_MATCH" | "HELD";

export interface DiscoveryCluster {
  clusterId: string;
  organizationId: string;
  status: ClusterStatus;
  mergeReason: string;
  titleSimilarityScore?: number;
  primaryHit: RawDiscovery;
  additionalHits: RawDiscovery[];
}

// ─── Source fetch result ──────────────────────────────────────

export type SourceFetchStatus =
  | "OK"
  | "EMPTY"
  | "UNAVAILABLE"
  | "BLOCKED"
  | "PARSE_ERROR";

export interface SourceFetchResult {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  status: SourceFetchStatus;
  hitCount: number;
  httpStatus?: number;
  error?: string;
  fetchedAt: string;
}

// ─── Source configuration ─────────────────────────────────────

export type DiscoveryAdapterType = "RSS" | "HTML_LINKS";

export interface MultiSourceConfig {
  id: string;
  name: string;
  type: DiscoveryAdapterType;
  url: string;
  tier: SourceTier;
  enabled: boolean;
  orgFilter?: string[];
  rateLimitDelayMs?: number;
  notes?: string;
}

// ─── Run result ───────────────────────────────────────────────

export interface MultiSourceRunResult {
  runId: string;
  startedAt: string;
  completedAt: string;
  isDryRun: boolean;
  sourceResults: SourceFetchResult[];
  rawHitCount: number;
  clusterCount: number;
  mergedClusters: number;
  possibleMatchClusters: number;
  heldClusters: number;
  clusters: DiscoveryCluster[];
  candidatesProduced: number;
  candidatesSkipped: number;
  errors: Array<{ sourceId: string; message: string }>;
}
