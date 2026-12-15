-- Replace one complete GraPARI snapshot atomically from the authenticated CMS gateway.
CREATE OR REPLACE FUNCTION public.cms_replace_grapari_mapping(p_snapshot_date date, p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    row_count integer;
BEGIN
    IF p_snapshot_date IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
        RAISE EXCEPTION 'Snapshot date and rows are required';
    END IF;
    row_count := jsonb_array_length(p_rows);
    IF row_count < 1 OR row_count >= 1000 THEN
        RAISE EXCEPTION 'Snapshot must contain 1 to 999 units';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_rows) AS r(
            snapshot_date date, unit_id_siad text, unit_name text, ctp text,
            area text, regional text, source_date date, source_file text
        )
        WHERE r.snapshot_date IS DISTINCT FROM p_snapshot_date
           OR nullif(trim(r.unit_id_siad), '') IS NULL
           OR nullif(trim(r.unit_name), '') IS NULL
           OR r.ctp IS DISTINCT FROM 'GraPARI'
           OR nullif(trim(r.area), '') IS NULL
           OR nullif(trim(r.regional), '') IS NULL
           OR r.source_date IS NULL
           OR nullif(trim(r.source_file), '') IS NULL
    ) THEN
        RAISE EXCEPTION 'Snapshot has incomplete or mismatched rows';
    END IF;
    IF (SELECT count(DISTINCT r.unit_id_siad)
        FROM jsonb_to_recordset(p_rows) AS r(unit_id_siad text)) <> row_count THEN
        RAISE EXCEPTION 'Snapshot has duplicate Unit IDs';
    END IF;

    DELETE FROM public.unit_mapping_snapshots WHERE snapshot_date = p_snapshot_date;
    INSERT INTO public.unit_mapping_snapshots (
        snapshot_date, unit_id_siad, unit_name, ctp, area, regional,
        business_model, mitra_pengelola, branch, bu_code,
        grapari_source_name, previous_name, source_date, source_file
    )
    SELECT p_snapshot_date, r.unit_id_siad, r.unit_name, r.ctp, r.area, r.regional,
           r.business_model, r.mitra_pengelola, r.branch, r.bu_code,
           r.grapari_source_name, r.previous_name, r.source_date, r.source_file
    FROM jsonb_to_recordset(p_rows) AS r(
        snapshot_date date, unit_id_siad text, unit_name text, ctp text,
        area text, regional text, business_model text, mitra_pengelola text,
        branch text, bu_code text, grapari_source_name text, previous_name text,
        source_date date, source_file text
    );
    RETURN row_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_replace_grapari_mapping(date, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cms_replace_grapari_mapping(date, jsonb) TO service_role;
