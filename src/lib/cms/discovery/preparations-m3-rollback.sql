-- Discovery D3, M3 rollback: back to the M2 shape (preparations-schema.sql). Run only by
-- scripts/cms-upgrade-discovery-preparations-m3.ts --rollback, which first refuses while any row is READING, has
-- NEEDS_REVIEW, references a reading job, or has used more than 8 requests. One transaction.

DROP INDEX uq_lead_preps_active;
CREATE UNIQUE INDEX uq_lead_preps_active ON discovery_lead_preparations(lead_id) WHERE state IN ('PREPARING', 'READY');
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_reading_job;
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_reason_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_reason_check CHECK (reason_code IS NULL OR reason_code IN ('NO_SOURCE', 'LONG_NOTICE', 'BUDGET', 'AI_FAILED', 'NOTHING_READ', 'INTERRUPTED', 'REFUSED', 'ERROR'));
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_state_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_state_check CHECK (state IN ('PREPARING', 'READY', 'FAILED', 'USED', 'DISCARDED', 'EXPIRED'));
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_requests_check;
ALTER TABLE discovery_lead_preparations ADD CONSTRAINT lead_preps_requests_check CHECK (ai_requests BETWEEN 0 AND 8);
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_limit_check;
ALTER TABLE discovery_lead_preparations DROP CONSTRAINT lead_preps_job_fk;
ALTER TABLE discovery_lead_preparations DROP COLUMN ai_request_limit;
ALTER TABLE discovery_lead_preparations DROP COLUMN import_job_id;
