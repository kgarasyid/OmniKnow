# OmniKnow developer handoff — current checkout

This document covers the active Git checkout. The original ZIP instructions and Rev X behavior are historical; see [SOURCE-AUDIT.md](SOURCE-AUDIT.md). The local `origin` points to `kgarasyid/OmniKnow`, but inspect `git status`, the current branch and the intended deployment target before publishing any changes. The last verified production release is recorded in [DASHBOARD-RELEASE.md](DASHBOARD-RELEASE.md).

## Run and edit

Open this checkout and install Node.js 24.x with npm. Run these commands from the repository root:

```sh
npm ci --ignore-scripts
npm run dev
```

Open http://127.0.0.1:5173. Edit source, save, and refresh. There are no npm application dependencies. If npm is unavailable, run `node scripts/serve.mjs` directly.

## Local Supabase reports

`npm run dev` loads the ignored `.env.local` file. To use the existing OmniKnow database, set `SUPABASE_URL` and the server-only `SUPABASE_SERVICE_ROLE_KEY`, then set `SUPABASE_REPORTS_ENABLED=true` for ASK plus Learning/Hard Skill. `SUPABASE_GRAPARI_MAP_ENABLED=true` separately enables the Supabase map snapshot. Restart the server after changing configuration. Never commit the file or put the key in browser code. Startup fails if report flags are enabled without credentials, rather than silently showing local workbooks.

ASK details read `ask_employees.mitra_pengelola` for the selected reporting month when Supabase is enabled; multi-month ranking retains the latest included placement metadata. Missing values remain blank in the API and display as “—”. Some supplemental Learning fields still use packaged fallback snapshots; switching the report flags does not prove that all online deployment settings or assets match this checkout.

Local development uses the active `private-data/ask-clean-2026/2026-??/clean_rows.csv` files for ASK when Supabase report credentials are absent. It reads the same cleaned columns and KPI flag through the shared report builder; raw ASK workbooks are used only when the clean folder is unavailable. Restart localhost after changing clean files.

The ASK Ranking “Tanpa skor bulan terakhir” tab uses the local SIAD 30 November 2026 snapshot for `employee_status` when that file is present. It shows Status Employee and a month-by-month “Tidak masuk KPI per ...” note in place of AVG and Rank, with a 0/1 status filter. The deployment report API reads the secured `ask_siad_status_snapshots` table when ASK Supabase reports are enabled and snapshot rows have been seeded; until then these fields appear as unavailable there.

## Source map

| File | Responsibility |
|---|---|
| index.html | App shell, sidebar pages, base styles and roster logic |
| dashboard-workspace.js | Six dashboard categories, filtering UI and program tables |
| dashboard-insights.js | Executive Summary, participant charts, rankings and E-Care |
| dashboard-period.js | Date ranges, dated demo history, chart MoM and detailed VoC |
| dashboard-workspace.css | Dashboard styles, palette and responsive layouts |
| dashboard-downloads.js | PDF and native XLSX generation |
| survey-monitor.js | Separate pre/post survey connections and pairing |
| api/survey-feed.js | Server-side feed reader |
| survey-feed-template.gs | Optional Google Apps Script feed template |
| server/ and api/ | Authenticated gateway, CMS, reporting and feed APIs |
| database/ | SQL schema and reporting workflow definitions |
| scripts/ | Local servers, data preparation, build and tests |
| reference/ | Historical recovered baseline, not the current application |

Script order matters: global helpers are initialized by index.html. There is no bundler. The build copies browser assets to `dist/`; Vercel routes requests through `api/gateway.js`. Do not edit `dist/` or the frozen files in `reference/`.

## Verify

```sh
npm run build
npm run check
npm run test:assessment
npm run test:survey
npm run test:dashboard
node scripts/test-period.mjs
npm run preview
```

Preview: http://127.0.0.1:4173. Use fictional records for local tests. The build and check commands are required after edits; feature tests should cover the areas changed. `verify:baseline` checks exact Rev X identity and is expected to fail for the edited application. `verify:live` compares with the current public response and does not deploy anything.

## Executive Summary and data

The Summary tab begins with summaries for GraPARI, Call Center and E-Care, pain points, and exactly three proposed plans. The selected range and filters drive its counts, ASK scores, paired post-test scores and feedback ratings. ASK weighting is 40% Attitude, 30% Skill, 30% Knowledge. The labelled showcase threshold is 80. Recommendation populations can overlap; no completed action or company policy is inferred.

Demo history and some legacy edits use browser `localStorage`; those edits do not become shared records. Local report endpoints can read ignored files from `private-data/`. Production report endpoints read generated `deployment-data/` snapshots by default. Supabase supplies the CMS, and opt-in report flags can switch ASK or ASK plus Learning/Hard Skill to Supabase; see [AUTH-SETUP.md](AUTH-SETUP.md). The gateway supports Microsoft and Supabase sign-in, but a deployment's active mode must be verified from its environment settings. See [SURVEY-CONNECTIONS.md](SURVEY-CONNECTIONS.md) for the separate survey feed.

## Git and deployment access

This checkout already has Git history and a GitHub `origin`; do not run `git init` or create a replacement Vercel project. Keep original workbooks, credentials, browser storage and `.vercel` state out of Git. The local `deployment-data/` directory is ignored; a production release needs reviewed, authorized snapshots included through the intended release process. Confirm the target Vercel project, Git commit, data access and environment variables before any deployment. The older first-time connection procedure in [REMOTE-SETUP.md](REMOTE-SETUP.md) is retained as a historical handoff record.


## Manual ASK KPI decisions by month

ASK Ranking provides **Review KPI** with four choices: verified inclusion, confirmed exclusion, included pending score review, and excluded pending score review. The form requires a start/end month, explanation, and reviewer name. The end month defaults to the start month. Each month in the explicit range is stored independently; later months do not inherit a decision. All requested months must have exactly one source row for the NIK. Inclusion requires valid 0–100 A/S/K and final scores; valid zero is allowed. SIAD contract dates are not used to infer joining.

Inclusion pending review moves the person from the visible active ranking to Review Nilai ASK for any selected month still under review, while their eligible scores continue to determine KPI totals, averages and rank positions. Consequently displayed ranking numbers can have gaps. Excluded months are removed from KPI totals and AVG denominators. ASK Ranking AVG and the JOB audit AVG divide by the count of positive scores only. A source zero stays visible but does not enter the AVG numerator or denominator; ten positive months out of January–November therefore divide by ten. With no positive month, AVG and rank show as unavailable. Confirmed exclusion is listed in Sudah Terkonfirmasi. Older confirmed exclusions can coexist with an active ranking for a later eligible month. Review/confirmed panels list individual month decisions and allow editing; previous decisions remain in audit history. Each panel has a separate CSV export of monthly decisions.

On localhost, `/api/local-ask-monthly-decisions` saves the decision JSON together with the affected monthly clean Excel workbooks, using backups and rollback if a replacement fails. It updates `kpi_included`, `Kuadran ASK`, `Validasi KPI`, and `Catatan Validasi` on the `final` sheet; ASK scores and JOB remain unchanged. Decisions are applied after existing local overrides to the shared local reporting source and included in the cache key. They persist across server restarts. The deployed endpoint reads and writes `ask_monthly_confirmations` in Supabase for authorized Microsoft users or Supabase admins, updating the ASK row through a server-only RPC; this does not write local Excel. Secured SIAD status, JOB/unit history, pending cases, and web confirmations are described in [DATABASE-WORKFLOW.md](DATABASE-WORKFLOW.md). The JOB/unit web workflow requires the pending cases to be seeded and the relevant report flag enabled. Web confirmations update Supabase in one RPC transaction, and the local Excel export must be synchronized separately.

When `npm run dev` runs with the local ASK clean directory, Supabase ASK reports enabled, and a server role key configured, it also checks Supabase monthly decisions on startup and every 60 seconds. Newer web decisions update the matching local `final_copy.xlsx` workbooks and `private-data/ask-monthly-kpi-decisions.json` together through the existing backup and rollback writer. It copies the four KPI result fields from Supabase after checking the local NIK/month row and ASK score; newer local decisions, missing or duplicate rows, and score mismatches are reported for review and left alone. A failed pass retries on the next interval. The computer and local server must be running; a web deployment cannot write files on an offline computer. This sync does not update JOB or CTP/unit confirmations.

Validation: `node scripts/test-ask-monthly-decisions.mjs`, `npm run build`, `npm run check`. Monthly tests cover four outcomes, historical/month isolation, rank gaps, AVG denominators, concurrent saves, atomic range validation, persisted history and valid zero scores. At implementation, the existing `test-ask-four-month-ranking.mjs` fails at line 31 (`9 !== 4`) against both the pre-change HEAD ranking implementation and the new implementation; its older zero-score expectation is not changed by this feature.

Review Nilai ASK now presents one row per person with source scores across the selected months, pending month markers, KPI status, reason, and a month selector with Konfirmasi. The 23 existing all-zero January–November cases are shown in that grid with the display reason “Perlu Review ASK”; they remain excluded under the existing zero-score decision until an explicit per-person/month confirmation changes them. Opening confirmation for a zero-score person defaults to January–November, and subsequent choices can target a single remaining month. Explicitly confirmed months are retained in decision history, and a fully confirmed zero-score person leaves the pending grid. No new decisions are seeded for these 23 people by the display change.
The Review Nilai ASK grid also displays JOB, Job Name, CTP, Area / Site, Unit, Region, and Mitra Pengelola. Monthly decisions use these fields from the corresponding clean ASK row. The all-zero group uses the same metadata carried by its ASK ranking record.
