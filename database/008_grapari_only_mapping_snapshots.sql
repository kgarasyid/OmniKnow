-- Peta Sebaran mapping snapshots contain active GraPARI units only.
BEGIN;

ALTER TABLE public.unit_mapping_snapshots
    DROP CONSTRAINT unit_mapping_snapshots_ctp_check;

ALTER TABLE public.unit_mapping_snapshots
    ADD CONSTRAINT unit_mapping_snapshots_ctp_check CHECK (ctp = 'GraPARI');

COMMENT ON TABLE public.unit_mapping_snapshots IS
    'Dated complete snapshots of the final active GraPARI mapping for the distribution map; ASK facts and non-GraPARI counts are separate.';

COMMIT;
