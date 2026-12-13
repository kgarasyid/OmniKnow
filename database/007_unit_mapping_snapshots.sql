-- One appendable snapshot table for the current GraPARI and non-GraPARI mapping.
-- A new snapshot_date holds a complete 470-unit (or later) master without
-- rewriting historical ASK placements.
BEGIN;

CREATE TABLE IF NOT EXISTS public.unit_mapping_snapshots (
    snapshot_date date NOT NULL,
    unit_id_siad text NOT NULL CHECK (unit_id_siad <> ''),
    unit_name text NOT NULL CHECK (unit_name <> ''),
    ctp text NOT NULL CHECK (ctp IN ('GraPARI', 'Call Center', 'E-Care')),
    area text,
    regional text,
    business_model text,
    mitra_pengelola text,
    branch text,
    bu_code text,
    grapari_source_name text,
    previous_name text,
    source_date date NOT NULL,
    source_file text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (snapshot_date, unit_id_siad)
);

ALTER TABLE public.unit_mapping_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unit_mapping_snapshots FROM PUBLIC;

DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON public.unit_mapping_snapshots FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON public.unit_mapping_snapshots FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_mapping_snapshots TO service_role;
    END IF;
END $$;

COMMENT ON TABLE public.unit_mapping_snapshots IS
    'Dated complete snapshots of the final active unit mapping for the distribution map; monthly ASK facts remain in ask_employees.';
COMMENT ON COLUMN public.unit_mapping_snapshots.snapshot_date IS
    'Date the combined mapping snapshot was assembled; use the latest complete date for the current map.';
COMMENT ON COLUMN public.unit_mapping_snapshots.source_date IS
    'Date of the GraPARI or non-GraPARI master workbook used for this row.';

COMMIT;
