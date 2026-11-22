-- ═══════════════════════════════════════════════════════════
-- Discovery D3: private preparations (owner-approved design, 22 Nov 2026)
-- ═══════════════════════════════════════════════════════════
--
-- One additive table. No existing table, column, row or index is changed.
-- Applied only by scripts/cms-add-discovery-preparations.ts (one transaction),
-- after the owner's approval; checked in full by preparations-manifest.ts.
--
-- A preparation is the system doing a lead's Smart intake work: it ends in an
-- ordinary stored preview (READY), or in a plain reason why not (FAILED). It
-- never saves, publishes or links anything. One active (PREPARING or READY)
-- preparation per lead; a run holds a lease, so a crash frees itself. At most
-- 8 AI requests per preparation, enforced here too.

CREATE TABLE IF NOT EXISTS discovery_lead_preparations (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id         UUID         NOT NULL,
  import_id       UUID,
  mode            VARCHAR(10)  NOT NULL,
  recruitment_id  UUID,
  state           VARCHAR(10)  NOT NULL,
  reason_code     VARCHAR(20),
  reason          TEXT,
  prev_status     VARCHAR(20)  NOT NULL,
  ai_requests     INTEGER      NOT NULL DEFAULT 0,
  sources         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  lease_until     TIMESTAMPTZ,
  history         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  day             DATE         NOT NULL,
  created_by      UUID         NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT lead_preps_lead_fk        FOREIGN KEY (lead_id) REFERENCES discovery_leads(id) ON DELETE CASCADE,
  CONSTRAINT lead_preps_import_fk      FOREIGN KEY (import_id) REFERENCES recruitment_imports(import_id),
  CONSTRAINT lead_preps_recruitment_fk FOREIGN KEY (recruitment_id) REFERENCES recruitments(id),
  CONSTRAINT lead_preps_created_by_fk  FOREIGN KEY (created_by) REFERENCES admins(id),
  CONSTRAINT lead_preps_mode_check     CHECK (mode IN ('NEW', 'EXISTING')),
  CONSTRAINT lead_preps_state_check    CHECK (state IN ('PREPARING', 'READY', 'FAILED', 'USED', 'DISCARDED', 'EXPIRED')),
  CONSTRAINT lead_preps_reason_check   CHECK (reason_code IS NULL OR reason_code IN ('NO_SOURCE', 'LONG_NOTICE', 'BUDGET', 'AI_FAILED', 'NOTHING_READ', 'INTERRUPTED', 'REFUSED', 'ERROR')),
  CONSTRAINT lead_preps_prev_status_check CHECK (prev_status IN ('NEW', 'PROCESSING', 'READY_FOR_REVIEW', 'NEEDS_SOURCE', 'NEEDS_CORRECTION', 'DUPLICATE', 'DISMISSED')),
  -- The per-lead limit (D3 decision 2), held by the database as well as the code.
  CONSTRAINT lead_preps_requests_check CHECK (ai_requests BETWEEN 0 AND 8),
  CONSTRAINT lead_preps_existing_job   CHECK (mode = 'NEW' OR recruitment_id IS NOT NULL),
  -- A ready, used or discarded preparation always points at its stored preview; a running one always holds a lease.
  CONSTRAINT lead_preps_has_import     CHECK (state NOT IN ('READY', 'USED', 'DISCARDED') OR import_id IS NOT NULL),
  CONSTRAINT lead_preps_running_lease  CHECK (state <> 'PREPARING' OR lease_until IS NOT NULL),
  CONSTRAINT lead_preps_failed_reason  CHECK (state <> 'FAILED' OR reason_code IS NOT NULL),
  CONSTRAINT lead_preps_sources_array  CHECK (jsonb_typeof(sources) = 'array'),
  CONSTRAINT lead_preps_history_array  CHECK (jsonb_typeof(history) = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_preps_active ON discovery_lead_preparations(lead_id) WHERE state IN ('PREPARING', 'READY');
CREATE INDEX IF NOT EXISTS idx_lead_preps_day ON discovery_lead_preparations(day, state);
CREATE INDEX IF NOT EXISTS idx_lead_preps_import ON discovery_lead_preparations(import_id);
