// ═══════════════════════════════════════════════════════════
// Discovery D2: the complete expected shape of discovery_lead_links
// ═══════════════════════════════════════════════════════════
//
// Pure. Every column (type, nullability, default), every named constraint
// (its definition) and every index (its definition, including the partial
// predicate) that links-schema.sql creates. Linkage is enabled only when the
// database matches this exactly; anything missing, different or extra is a
// problem. Definitions are compared after removing what Postgres versions
// print differently (casts, brackets, "public.", spacing). NOT NULL is checked
// through the columns: newer Postgres also lists it as a constraint.

export interface LinksSchemaSnapshot {
  columns: Array<{ name: string; type: string; nullable: boolean; default: string | null }>;
  constraints: Array<{ name: string; def: string }>;
  indexes: Array<{ name: string; def: string }>;
}

export const LINKS_TABLE = "discovery_lead_links";

export const LINKS_COLUMNS: LinksSchemaSnapshot["columns"] = [
  { name: "id", type: "uuid", nullable: false, default: "gen_random_uuid()" },
  { name: "lead_id", type: "uuid", nullable: false, default: null },
  { name: "recruitment_id", type: "uuid", nullable: false, default: null },
  { name: "link_kind", type: "character varying", nullable: false, default: null },
  { name: "state", type: "character varying", nullable: false, default: null },
  { name: "origin", type: "character varying", nullable: false, default: null },
  { name: "import_id", type: "uuid", nullable: true, default: null },
  { name: "reason", type: "text", nullable: true, default: null },
  { name: "history", type: "jsonb", nullable: false, default: "'[]'::jsonb" },
  { name: "created_by", type: "uuid", nullable: true, default: null },
  { name: "created_at", type: "timestamp with time zone", nullable: false, default: "now()" },
  { name: "decided_by", type: "uuid", nullable: true, default: null },
  { name: "decided_at", type: "timestamp with time zone", nullable: true, default: null },
];

export const LINKS_CONSTRAINTS: Record<string, string> = {
  discovery_lead_links_pkey: "PRIMARY KEY (id)",
  lead_links_lead_fk: "FOREIGN KEY (lead_id) REFERENCES discovery_leads(id) ON DELETE CASCADE",
  lead_links_recruitment_fk: "FOREIGN KEY (recruitment_id) REFERENCES recruitments(id)",
  lead_links_import_fk: "FOREIGN KEY (import_id) REFERENCES recruitment_imports(import_id)",
  lead_links_created_by_fk: "FOREIGN KEY (created_by) REFERENCES admins(id)",
  lead_links_decided_by_fk: "FOREIGN KEY (decided_by) REFERENCES admins(id)",
  lead_links_kind_check: "CHECK (((link_kind)::text = ANY ((ARRAY['NEW_JOB'::character varying, 'UPDATE_OF'::character varying, 'DUPLICATE_OF'::character varying])::text[])))",
  lead_links_state_check: "CHECK (((state)::text = ANY ((ARRAY['PROPOSED'::character varying, 'CONFIRMED'::character varying, 'REJECTED'::character varying, 'SUPERSEDED'::character varying])::text[])))",
  lead_links_origin_check: "CHECK (((origin)::text = ANY ((ARRAY['ADMIN_CHOICE'::character varying, 'IMPORT_APPLIED'::character varying, 'SYSTEM_MATCH'::character varying])::text[])))",
  lead_links_system_never_confirms: "CHECK ((((origin)::text <> 'SYSTEM_MATCH'::text) OR ((state)::text = ANY ((ARRAY['PROPOSED'::character varying, 'REJECTED'::character varying, 'SUPERSEDED'::character varying])::text[]))))",
  lead_links_confirm_names_admin: "CHECK ((((state)::text <> 'CONFIRMED'::text) OR (decided_by IS NOT NULL)))",
  lead_links_applied_has_import: "CHECK ((((origin)::text <> 'IMPORT_APPLIED'::text) OR (import_id IS NOT NULL)))",
  lead_links_history_array: "CHECK ((jsonb_typeof(history) = 'array'::text))",
};

export const LINKS_INDEXES: Record<string, string> = {
  discovery_lead_links_pkey: "CREATE UNIQUE INDEX discovery_lead_links_pkey ON public.discovery_lead_links USING btree (id)",
  uq_lead_links_pair: "CREATE UNIQUE INDEX uq_lead_links_pair ON public.discovery_lead_links USING btree (lead_id, recruitment_id)",
  uq_lead_links_confirmed: "CREATE UNIQUE INDEX uq_lead_links_confirmed ON public.discovery_lead_links USING btree (lead_id) WHERE ((state)::text = 'CONFIRMED'::text)",
  idx_lead_links_recruitment: "CREATE INDEX idx_lead_links_recruitment ON public.discovery_lead_links USING btree (recruitment_id, state)",
};

/** A definition without what differs between Postgres versions: casts, brackets, schema prefix, spacing, case. */
export function normaliseDef(def: string): string {
  return def
    .replace(/::(?:text|character varying|jsonb)(?:\[\])?/gi, "")
    .replace(/\bpublic\./gi, "")
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const isNotNull = (c: { name: string; def: string }) => /^NOT NULL\b/i.test(c.def.trim());

/** Every difference from the manifest, as lines to print; empty when the table is exactly as expected. */
export function linksProblems(s: LinksSchemaSnapshot): string[] {
  if (s.columns.length === 0) return [`table ${LINKS_TABLE} is missing`];
  const problems: string[] = [];
  const have = new Map(s.columns.map((c) => [c.name, c]));
  for (const want of LINKS_COLUMNS) {
    const c = have.get(want.name);
    if (!c) { problems.push(`column ${want.name} is missing`); continue; }
    if (c.type !== want.type) problems.push(`column ${want.name} is ${c.type}, expected ${want.type}`);
    if (c.nullable !== want.nullable) problems.push(`column ${want.name} is ${c.nullable ? "nullable" : "NOT NULL"}, expected ${want.nullable ? "nullable" : "NOT NULL"}`);
    if ((c.default === null ? null : normaliseDef(c.default)) !== (want.default === null ? null : normaliseDef(want.default))) {
      problems.push(`column ${want.name} default is ${c.default ?? "none"}, expected ${want.default ?? "none"}`);
    }
  }
  for (const c of s.columns) if (!LINKS_COLUMNS.some((w) => w.name === c.name)) problems.push(`unexpected column ${c.name}`);
  const cons = new Map(s.constraints.filter((c) => !isNotNull(c)).map((c) => [c.name, c.def]));
  for (const [name, def] of Object.entries(LINKS_CONSTRAINTS)) {
    const got = cons.get(name);
    if (got === undefined) problems.push(`constraint ${name} is missing`);
    else if (normaliseDef(got) !== normaliseDef(def)) problems.push(`constraint ${name} differs: ${got}`);
  }
  for (const name of cons.keys()) if (!(name in LINKS_CONSTRAINTS)) problems.push(`unexpected constraint ${name}`);
  const idx = new Map(s.indexes.map((i) => [i.name, i.def]));
  for (const [name, def] of Object.entries(LINKS_INDEXES)) {
    const got = idx.get(name);
    if (got === undefined) problems.push(`index ${name} is missing`);
    else if (normaliseDef(got) !== normaliseDef(def)) problems.push(`index ${name} differs: ${got}`);
  }
  for (const name of idx.keys()) if (!(name in LINKS_INDEXES)) problems.push(`unexpected index ${name}`);
  return problems;
}
