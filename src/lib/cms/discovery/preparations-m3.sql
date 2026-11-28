-- ═══════════════════════════════════════════════════════════
-- Discovery D3, M3 (owner decision 28 Nov 2026): long official notices read across runs
-- ═══════════════════════════════════════════════════════════
--
-- Upgrades discovery_lead_preparations from its M2 shape (preparations-schema.sql) in ONE transaction, run by
-- scripts/cms-upgrade-discovery-preparations-m3.ts only when the table is exactly the M2 shape. Existing rows keep
-- their meaning: their allowance is the ordinary 8 (ai_request_limit's default), and no existing row is READING.
--
--   ai_request_limit  the lead's own AI request allowance: 8 ordinarily; at most 20 for an eligible long official
--                     notice, set from that notice's own reading estimate (never simply 20)
--   import_job_id     the Smart intake reading job a long notice is read in (its tables are the importer's own)
--   READING           a long notice being read across runs: no lease, resumed by the next Prepare or daily step
--   NEEDS_REVIEW      a reading that could not be completed within its allowance, or not reliably: the admin decides
--
-- Rollback (the script's --rollback): the reverse statements, refused while any row is READING, has NEEDS_REVIEW,
-- references a reading job, or has used more than 8 requests.

ALTER TABLE discovery_lead_preparations ADD COLUMN import_job_id UUID;
ALTER TABLE discovery_lead_preparations ADD COLUMN ai_request_limit SMALLINT NOT NULL DEFAULT 8;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_job_fk FOREIGN KEY (import_job_id) REFERENCES recruitment_import_jobs(job_id) ON DELETE SET NULL;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_limit_check CHECK (ai_request_limit BETWEEN 1 AND 20);
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_requests_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_requests_check CHECK (ai_requests >= 0 AND ai_requests <= ai_request_limit);
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_state_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_state_check CHECK (state IN ('PREPARING', 'READY', 'FAILED', 'USED', 'DISCARDED', 'EXPIRED', 'READING'));
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_reason_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_reason_check CHECK (reason_code IS NULL OR reason_code IN ('NO_SOURCE', 'LONG_NOTICE', 'BUDGET', 'AI_FAILED', 'NOTHING_READ', 'INTERRUPTED', 'REFUSED', 'ERROR', 'NEEDS_REVIEW'));
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_reading_job CHECK (state <> 'READING' OR import_job_id IS NOT NULL);
DROP INDEX uq_lead_preps_active;
CREATE UNIQUE INDEX uq_lead_preps_active ON discovery_lead_preparations(lead_id) WHERE state IN ('PREPARING', 'READY', 'READING');
