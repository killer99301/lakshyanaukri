// ═══════════════════════════════════════════════════════════
// Discovery D3: the complete expected shape of discovery_lead_preparations
// ═══════════════════════════════════════════════════════════
//
// Pure. Every column (type, nullability, default), every named constraint and
// every index (including the partial predicate) that preparations-schema.sql
// creates. Preparation runs only when the database matches this exactly;
// anything missing, different or extra is a problem. Compared as the D2 links
// manifest compares (links-manifest.ts normaliseDef).

import { normaliseDef, type LinksSchemaSnapshot } from "@/lib/cms/discovery/links-manifest";

export type SchemaSnapshot = LinksSchemaSnapshot;
export const PREPARATIONS_TABLE = "discovery_lead_preparations";

export const PREPARATIONS_COLUMNS: SchemaSnapshot["columns"] = [
  { name: "id", type: "uuid", nullable: false, default: "gen_random_uuid()" },
  { name: "lead_id", type: "uuid", nullable: false, default: null },
  { name: "import_id", type: "uuid", nullable: true, default: null },
  { name: "mode", type: "character varying", nullable: false, default: null },
  { name: "recruitment_id", type: "uuid", nullable: true, default: null },
  { name: "state", type: "character varying", nullable: false, default: null },
  { name: "reason_code", type: "character varying", nullable: true, default: null },
  { name: "reason", type: "text", nullable: true, default: null },
  { name: "prev_status", type: "character varying", nullable: false, default: null },
  { name: "ai_requests", type: "integer", nullable: false, default: "0" },
  { name: "sources", type: "jsonb", nullable: false, default: "'[]'::jsonb" },
  { name: "lease_until", type: "timestamp with time zone", nullable: true, default: null },
  { name: "history", type: "jsonb", nullable: false, default: "'[]'::jsonb" },
  { name: "day", type: "date", nullable: false, default: null },
  { name: "created_by", type: "uuid", nullable: false, default: null },
  { name: "created_at", type: "timestamp with time zone", nullable: false, default: "now()" },
  { name: "updated_at", type: "timestamp with time zone", nullable: false, default: "now()" },
];

export const PREPARATIONS_CONSTRAINTS: Record<string, string> = {
  discovery_lead_preparations_pkey: "PRIMARY KEY (id)",
  lead_preps_created_by_fk: "FOREIGN KEY (created_by) REFERENCES admins(id)",
  lead_preps_existing_job: "CHECK ((((mode)::text = 'NEW'::text) OR (recruitment_id IS NOT NULL)))",
  lead_preps_failed_reason: "CHECK ((((state)::text <> 'FAILED'::text) OR (reason_code IS NOT NULL)))",
  lead_preps_has_import: "CHECK ((((state)::text <> ALL ((ARRAY['READY'::character varying, 'USED'::character varying, 'DISCARDED'::character varying])::text[])) OR (import_id IS NOT NULL)))",
  lead_preps_history_array: "CHECK ((jsonb_typeof(history) = 'array'::text))",
  lead_preps_import_fk: "FOREIGN KEY (import_id) REFERENCES recruitment_imports(import_id)",
  lead_preps_lead_fk: "FOREIGN KEY (lead_id) REFERENCES discovery_leads(id) ON DELETE CASCADE",
  lead_preps_mode_check: "CHECK (((mode)::text = ANY ((ARRAY['NEW'::character varying, 'EXISTING'::character varying])::text[])))",
  lead_preps_prev_status_check: "CHECK (((prev_status)::text = ANY ((ARRAY['NEW'::character varying, 'PROCESSING'::character varying, 'READY_FOR_REVIEW'::character varying, 'NEEDS_SOURCE'::character varying, 'NEEDS_CORRECTION'::character varying, 'DUPLICATE'::character varying, 'DISMISSED'::character varying])::text[])))",
  lead_preps_reason_check: "CHECK (((reason_code IS NULL) OR ((reason_code)::text = ANY ((ARRAY['NO_SOURCE'::character varying, 'LONG_NOTICE'::character varying, 'BUDGET'::character varying, 'AI_FAILED'::character varying, 'NOTHING_READ'::character varying, 'INTERRUPTED'::character varying, 'REFUSED'::character varying, 'ERROR'::character varying])::text[]))))",
  lead_preps_recruitment_fk: "FOREIGN KEY (recruitment_id) REFERENCES recruitments(id)",
  lead_preps_requests_check: "CHECK (((ai_requests >= 0) AND (ai_requests <= 8)))",
  lead_preps_running_lease: "CHECK ((((state)::text <> 'PREPARING'::text) OR (lease_until IS NOT NULL)))",
  lead_preps_sources_array: "CHECK ((jsonb_typeof(sources) = 'array'::text))",
  lead_preps_state_check: "CHECK (((state)::text = ANY ((ARRAY['PREPARING'::character varying, 'READY'::character varying, 'FAILED'::character varying, 'USED'::character varying, 'DISCARDED'::character varying, 'EXPIRED'::character varying])::text[])))",
};

export const PREPARATIONS_INDEXES: Record<string, string> = {
  discovery_lead_preparations_pkey: "CREATE UNIQUE INDEX discovery_lead_preparations_pkey ON public.discovery_lead_preparations USING btree (id)",
  idx_lead_preps_day: "CREATE INDEX idx_lead_preps_day ON public.discovery_lead_preparations USING btree (day, state)",
  idx_lead_preps_import: "CREATE INDEX idx_lead_preps_import ON public.discovery_lead_preparations USING btree (import_id)",
  uq_lead_preps_active: "CREATE UNIQUE INDEX uq_lead_preps_active ON public.discovery_lead_preparations USING btree (lead_id) WHERE ((state)::text = ANY ((ARRAY['PREPARING'::character varying, 'READY'::character varying])::text[]))",
};

const isNotNull = (c: { name: string; def: string }) => /^NOT NULL\b/i.test(c.def.trim());

// ── M3 (owner decision 28 Nov 2026): long official notices read across runs (preparations-m3.sql) ──
export interface PreparationsManifest { columns: SchemaSnapshot["columns"]; constraints: Record<string, string>; indexes: Record<string, string> }
export const M2_MANIFEST: PreparationsManifest = { columns: PREPARATIONS_COLUMNS, constraints: PREPARATIONS_CONSTRAINTS, indexes: PREPARATIONS_INDEXES };
export const M3_MANIFEST: PreparationsManifest = {
  columns: [...PREPARATIONS_COLUMNS,
    { name: "import_job_id", type: "uuid", nullable: true, default: null },
    { name: "ai_request_limit", type: "smallint", nullable: false, default: "8" }],
  constraints: {
    ...PREPARATIONS_CONSTRAINTS,
    lead_preps_job_fk: "FOREIGN KEY (import_job_id) REFERENCES recruitment_import_jobs(job_id) ON DELETE SET NULL",
    lead_preps_limit_check: "CHECK (((ai_request_limit >= 1) AND (ai_request_limit <= 20)))",
    lead_preps_reading_job: "CHECK ((((state)::text <> 'READING'::text) OR (import_job_id IS NOT NULL)))",
    lead_preps_reason_check: "CHECK (((reason_code IS NULL) OR ((reason_code)::text = ANY ((ARRAY['NO_SOURCE'::character varying, 'LONG_NOTICE'::character varying, 'BUDGET'::character varying, 'AI_FAILED'::character varying, 'NOTHING_READ'::character varying, 'INTERRUPTED'::character varying, 'REFUSED'::character varying, 'ERROR'::character varying, 'NEEDS_REVIEW'::character varying])::text[]))))",
    lead_preps_requests_check: "CHECK (((ai_requests >= 0) AND (ai_requests <= ai_request_limit)))",
    lead_preps_state_check: "CHECK (((state)::text = ANY ((ARRAY['PREPARING'::character varying, 'READY'::character varying, 'FAILED'::character varying, 'USED'::character varying, 'DISCARDED'::character varying, 'EXPIRED'::character varying, 'READING'::character varying])::text[])))",
  },
  indexes: {
    ...PREPARATIONS_INDEXES,
    uq_lead_preps_active: "CREATE UNIQUE INDEX uq_lead_preps_active ON public.discovery_lead_preparations USING btree (lead_id) WHERE ((state)::text = ANY ((ARRAY['PREPARING'::character varying, 'READY'::character varying, 'READING'::character varying])::text[]))",
  },
};

/** Which approved shape the table has exactly (M2, or M3 with long-notice reading), or every difference from M3. */
export function preparationsShape(s: SchemaSnapshot): { shape: "M2" | "M3" } | { shape: null; problems: string[] } {
  const m3 = preparationsProblems(s, M3_MANIFEST);
  if (m3.length === 0) return { shape: "M3" };
  if (preparationsProblems(s, M2_MANIFEST).length === 0) return { shape: "M2" };
  return { shape: null, problems: m3 };
}

/** Every difference from a manifest (M2 by default), as lines to print; empty when the table is exactly as expected. */
export function preparationsProblems(s: SchemaSnapshot, m: PreparationsManifest = M2_MANIFEST): string[] {
  const PREPARATIONS_COLUMNS = m.columns, PREPARATIONS_CONSTRAINTS = m.constraints, PREPARATIONS_INDEXES = m.indexes;
  if (s.columns.length === 0) return [`table ${PREPARATIONS_TABLE} is missing`];
  const problems: string[] = [];
  const have = new Map(s.columns.map((c) => [c.name, c]));
  for (const want of PREPARATIONS_COLUMNS) {
    const c = have.get(want.name);
    if (!c) { problems.push(`column ${want.name} is missing`); continue; }
    if (c.type !== want.type) problems.push(`column ${want.name} is ${c.type}, expected ${want.type}`);
    if (c.nullable !== want.nullable) problems.push(`column ${want.name} is ${c.nullable ? "nullable" : "NOT NULL"}, expected ${want.nullable ? "nullable" : "NOT NULL"}`);
    if ((c.default === null ? null : normaliseDef(c.default)) !== (want.default === null ? null : normaliseDef(want.default))) {
      problems.push(`column ${want.name} default is ${c.default ?? "none"}, expected ${want.default ?? "none"}`);
    }
  }
  for (const c of s.columns) if (!PREPARATIONS_COLUMNS.some((w) => w.name === c.name)) problems.push(`unexpected column ${c.name}`);
  const cons = new Map(s.constraints.filter((c) => !isNotNull(c)).map((c) => [c.name, c.def]));
  for (const [name, def] of Object.entries(PREPARATIONS_CONSTRAINTS)) {
    const got = cons.get(name);
    if (got === undefined) problems.push(`constraint ${name} is missing`);
    else if (normaliseDef(got) !== normaliseDef(def)) problems.push(`constraint ${name} differs: ${got}`);
  }
  for (const name of cons.keys()) if (!(name in PREPARATIONS_CONSTRAINTS)) problems.push(`unexpected constraint ${name}`);
  const idx = new Map(s.indexes.map((i) => [i.name, i.def]));
  for (const [name, def] of Object.entries(PREPARATIONS_INDEXES)) {
    const got = idx.get(name);
    if (got === undefined) problems.push(`index ${name} is missing`);
    else if (normaliseDef(got) !== normaliseDef(def)) problems.push(`index ${name} differs: ${got}`);
  }
  for (const name of idx.keys()) if (!(name in PREPARATIONS_INDEXES)) problems.push(`unexpected index ${name}`);
  return problems;
}
