-- Apply after 001_reporting_workflow.sql. Run each migration once.
BEGIN;

-- Preserve the original cells before applying source-specific cleaning rules.
CREATE TABLE reporting.source_row (
    batch_id bigint NOT NULL REFERENCES reporting.import_batch,
    sheet_name text NOT NULL CHECK (btrim(sheet_name) <> ''),
    row_number integer NOT NULL CHECK (row_number >= 1),
    cells jsonb NOT NULL CHECK (jsonb_typeof(cells) = 'object'),
    disposition text NOT NULL DEFAULT 'pending'
        CHECK (disposition IN ('pending', 'accepted', 'excluded')),
    decision_note text,
    CHECK (disposition <> 'excluded' OR NULLIF(btrim(decision_note), '') IS NOT NULL),
    PRIMARY KEY (batch_id, sheet_name, row_number)
);

-- SIAD identifiers remain text, including any leading zeroes.
CREATE TABLE reporting.agent (
    agent_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    siad_id text NOT NULL UNIQUE CHECK (btrim(siad_id) <> '' AND siad_id = btrim(siad_id))
);

-- One ASK roster observation per agent and batch. A corrected workbook creates
-- a new batch, preserving the placement and scores used by earlier releases.
CREATE TABLE reporting.ask_observation (
    batch_id bigint NOT NULL,
    agent_id bigint NOT NULL REFERENCES reporting.agent,
    sheet_name text NOT NULL,
    row_number integer NOT NULL,
    employee_name text,
    job_title text,
    channel text CHECK (channel IN ('GraPARI', 'Call Center', 'E-Care')),
    business_model text CHECK (business_model IN ('MOMO', 'TOMO')),
    area text,
    region text,
    source_unit_id text,
    unit_name text,
    quadrant text,
    attitude numeric CHECK (attitude BETWEEN 0 AND 100),
    skill numeric CHECK (skill BETWEEN 0 AND 100),
    knowledge numeric CHECK (knowledge BETWEEN 0 AND 100),
    eligible boolean NOT NULL,
    exclusion_reason text,
    rule_version text NOT NULL CHECK (btrim(rule_version) <> ''),
    CHECK (business_model IS NULL OR (channel IS NOT NULL AND channel = 'GraPARI')),
    CHECK (eligible OR NULLIF(btrim(exclusion_reason), '') IS NOT NULL),
    CHECK (NOT eligible OR (
        attitude IS NOT NULL AND skill IS NOT NULL AND knowledge IS NOT NULL
        AND channel IS NOT NULL
        AND (channel <> 'GraPARI' OR business_model IS NOT NULL)
    )),
    PRIMARY KEY (batch_id, agent_id),
    UNIQUE (batch_id, sheet_name, row_number),
    FOREIGN KEY (batch_id, sheet_name, row_number)
        REFERENCES reporting.source_row (batch_id, sheet_name, row_number)
);

CREATE INDEX ask_observation_agent_history ON reporting.ask_observation (agent_id, batch_id);

-- Reuse the batch lock and finalized-state guard used by import issues.
CREATE TRIGGER guard_source_row BEFORE INSERT OR UPDATE OR DELETE ON reporting.source_row
FOR EACH ROW EXECUTE FUNCTION reporting.guard_import_issue();

CREATE TRIGGER guard_ask_observation BEFORE INSERT OR UPDATE OR DELETE ON reporting.ask_observation
FOR EACH ROW EXECUTE FUNCTION reporting.guard_import_issue();

CREATE FUNCTION reporting.check_ask_batch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, reporting AS $$
DECLARE
    actual_read bigint;
    actual_accepted bigint;
    actual_excluded bigint;
BEGIN
    IF NEW.status <> 'validated' OR NEW.source_key <> 'ask' THEN
        RETURN NEW;
    END IF;

    SELECT count(*), count(*) FILTER (WHERE disposition = 'accepted'),
           count(*) FILTER (WHERE disposition = 'excluded')
    INTO actual_read, actual_accepted, actual_excluded
    FROM reporting.source_row WHERE batch_id = NEW.batch_id;

    IF actual_read = 0 OR NEW.rows_read IS DISTINCT FROM actual_read
       OR NEW.rows_accepted IS DISTINCT FROM actual_accepted
       OR NEW.rows_excluded IS DISTINCT FROM actual_excluded
       OR actual_read <> actual_accepted + actual_excluded THEN
        RAISE EXCEPTION 'ASK batch % has pending rows or inconsistent counts', NEW.batch_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM reporting.source_row r
        LEFT JOIN reporting.ask_observation a
          ON (a.batch_id, a.sheet_name, a.row_number) = (r.batch_id, r.sheet_name, r.row_number)
        WHERE r.batch_id = NEW.batch_id AND (
            (r.disposition = 'accepted' AND a.agent_id IS NULL)
            OR (r.disposition = 'excluded' AND a.agent_id IS NOT NULL)
        )
    ) THEN
        RAISE EXCEPTION 'ASK batch % detail does not match accepted source rows', NEW.batch_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER check_ask_batch BEFORE INSERT OR UPDATE ON reporting.import_batch
FOR EACH ROW EXECUTE FUNCTION reporting.check_ask_batch();

-- Only observations selected by the active release contribute to its detail.
-- Roster rows excluded from ASK scoring remain available for reconciliation.
CREATE VIEW reporting.active_ask_observations AS
SELECT p.report_month, r.revision, a.*
FROM reporting.report_period p
JOIN reporting.report_release r ON r.release_id = p.active_release_id
JOIN reporting.release_source s ON s.release_id = r.release_id AND s.source_key = 'ask'
JOIN reporting.ask_observation a ON a.batch_id = s.batch_id;

COMMIT;
