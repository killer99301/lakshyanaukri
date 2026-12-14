// ═══════════════════════════════════════════════════════════
// The CMS jobs list, one page at a time
// ═══════════════════════════════════════════════════════════
// Search, filter, counts and paging all happen in the database, so every
// record can be reached however many there are, and only one page of light
// columns is ever sent to the browser.

import { sql } from "@/lib/db";

export const LIST_FILTERS = ["ALL", "DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

export const PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const MAX_QUERY = 200;

// Approved records are drafts that have not gone live yet.
const STATES: Record<ListFilter, string[]> = {
  ALL: ["DRAFT", "APPROVED", "PUBLISHED", "ARCHIVED"],
  DRAFT: ["DRAFT", "APPROVED"],
  PUBLISHED: ["PUBLISHED"],
  ARCHIVED: ["ARCHIVED"],
};

export interface ListRequest {
  q: string;
  filter: ListFilter;
  page: number;
  pageSize: number;
}

const wholeNumber = (value: string | null, fallback: number, max: number): number =>
  value && /^\d{1,7}$/.test(value) ? Math.min(Math.max(Number(value), 1), max) : fallback;

/** Reads the list address. Anything unusable falls back to the first page of everything. */
export function parseListRequest(params: URLSearchParams): ListRequest {
  const status = (params.get("status") ?? "").toUpperCase();
  return {
    q: (params.get("q") ?? "").replaceAll("\0", "").trim().slice(0, MAX_QUERY),
    filter: LIST_FILTERS.find((f) => f === status) ?? "ALL",
    page: wholeNumber(params.get("page"), 1, 1_000_000),
    pageSize: wholeNumber(params.get("pageSize"), PAGE_SIZE, MAX_PAGE_SIZE),
  };
}

export async function listRecordsPage({ q, filter, page, pageSize }: ListRequest) {
  // strpos, not LIKE: "%" and "_" in a search are ordinary characters.
  const tally = (await sql`
    SELECT draft_state, count(*)::int AS held,
      count(*) FILTER (WHERE ${q}::text = ''
        OR strpos(lower(coalesce(title_text, '')), lower(${q}::text)) > 0
        OR strpos(lower(coalesce(organization_name, '')), lower(${q}::text)) > 0
        OR strpos(lower(organization_id), lower(${q}::text)) > 0
        OR strpos(lower(slug), lower(${q}::text)) > 0)::int AS matched
    FROM recruitments
    GROUP BY draft_state
  `) as Array<{ draft_state: string; held: number; matched: number }>;

  const add = (f: ListFilter, key: "held" | "matched") =>
    tally.filter((t) => STATES[f].includes(t.draft_state)).reduce((n, t) => n + t[key], 0);
  const counts = Object.fromEntries(LIST_FILTERS.map((f) => [f, add(f, "held")])) as Record<ListFilter, number>;
  const total = add(filter, "matched");

  // A page past the end (records moved, or an old link) becomes the last page.
  const shown = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));

  // The id settles ties, so records saved at the same moment keep one order
  // and none is repeated on, or missing from, the next page.
  const records = total === 0 ? [] : await sql`
    SELECT
      id, slug, draft_state, record_revision,
      organization_id, organization_name, title_text, gov_type,
      created_at, updated_at, published_at, taken_down IS NOT NULL AS taken_down
    FROM recruitments
    WHERE draft_state = ANY(${STATES[filter]}::text[])
      AND (${q}::text = ''
        OR strpos(lower(coalesce(title_text, '')), lower(${q}::text)) > 0
        OR strpos(lower(coalesce(organization_name, '')), lower(${q}::text)) > 0
        OR strpos(lower(organization_id), lower(${q}::text)) > 0
        OR strpos(lower(slug), lower(${q}::text)) > 0)
    ORDER BY updated_at DESC, id
    LIMIT ${pageSize} OFFSET ${(shown - 1) * pageSize}
  `;

  return { records, total, counts, page: shown, pageSize };
}
