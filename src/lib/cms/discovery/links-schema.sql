-- ═══════════════════════════════════════════════════════════
-- Discovery D2: what became of a lead (owner-approved design, revision 2, 21 Nov 2026)
-- ═══════════════════════════════════════════════════════════
--
-- One additive table. No existing table, column, row or index is changed.
-- Applied only by scripts/cms-add-discovery-links.ts (one transaction), after
-- the owner's approval; checked in full by links-manifest.ts.
--
-- One row per lead and job, whatever its state: a REJECTED row blocks any new
-- row for the same pair, so a rejection is never proposed again. At most one
-- CONFIRMED outcome per lead. The system only ever proposes; a confirmation
-- names its admin. Every change is appended to history.

CREATE TABLE IF NOT EXISTS discovery_lead_links (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id         UUID         NOT NULL,
  recruitment_id  UUID         NOT NULL,
  link_kind       VARCHAR(12)  NOT NULL,
  state           VARCHAR(10)  NOT NULL,
  origin          VARCHAR(16)  NOT NULL,
  import_id       UUID,
  reason          TEXT,
  history         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  created_by      UUID,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  decided_by      UUID,
  decided_at      TIMESTAMPTZ,
  CONSTRAINT lead_links_lead_fk        FOREIGN KEY (lead_id) REFERENCES discovery_leads(id) ON DELETE CASCADE,
  CONSTRAINT lead_links_recruitment_fk FOREIGN KEY (recruitment_id) REFERENCES recruitments(id),
  CONSTRAINT lead_links_import_fk      FOREIGN KEY (import_id) REFERENCES recruitment_imports(import_id),
  CONSTRAINT lead_links_created_by_fk  FOREIGN KEY (created_by) REFERENCES admins(id),
  CONSTRAINT lead_links_decided_by_fk  FOREIGN KEY (decided_by) REFERENCES admins(id),
  CONSTRAINT lead_links_kind_check     CHECK (link_kind IN ('NEW_JOB', 'UPDATE_OF', 'DUPLICATE_OF')),
  CONSTRAINT lead_links_state_check    CHECK (state IN ('PROPOSED', 'CONFIRMED', 'REJECTED', 'SUPERSEDED')),
  CONSTRAINT lead_links_origin_check   CHECK (origin IN ('ADMIN_CHOICE', 'IMPORT_APPLIED', 'SYSTEM_MATCH')),
  -- The system never confirms: a confirmed link's origin is the admin's choice or the import the admin applied.
  CONSTRAINT lead_links_system_never_confirms CHECK (origin <> 'SYSTEM_MATCH' OR state IN ('PROPOSED', 'REJECTED', 'SUPERSEDED')),
  CONSTRAINT lead_links_confirm_names_admin   CHECK (state <> 'CONFIRMED' OR decided_by IS NOT NULL),
  CONSTRAINT lead_links_applied_has_import    CHECK (origin <> 'IMPORT_APPLIED' OR import_id IS NOT NULL),
  -- created_by is NULL only for a row the system proposed (kept so when an admin later confirms it).
  CONSTRAINT lead_links_history_array         CHECK (jsonb_typeof(history) = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_links_pair ON discovery_lead_links(lead_id, recruitment_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_links_confirmed ON discovery_lead_links(lead_id) WHERE state = 'CONFIRMED';
CREATE INDEX IF NOT EXISTS idx_lead_links_recruitment ON discovery_lead_links(recruitment_id, state);
