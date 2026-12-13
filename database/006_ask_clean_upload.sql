-- Apply after 003_training_cms_tables.sql to the intended Supabase database.
-- Existing ASK rows predate the clean export and remain included in reports.
BEGIN;

ALTER TABLE public.ask_employees
    ADD COLUMN IF NOT EXISTS kpi_included boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.ask_employees.kpi_included IS
    'ASK clean flag: true includes the row in dashboard KPI; false preserves it for review without counting it.';

COMMIT;
