CREATE TABLE IF NOT EXISTS public.report_snapshots (
  kind text PRIMARY KEY,
  payload jsonb NOT NULL,
  source_version text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.report_snapshots ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.report_snapshots TO service_role;

COMMENT ON TABLE public.report_snapshots IS 'Server-only pre-aggregated report snapshots (ask_summary, learning) for fast cold starts.';
