# OmniKnow developer handoff — current checkout

This document covers the active Git checkout. The original ZIP instructions and Rev X behavior are historical; see [SOURCE-AUDIT.md](SOURCE-AUDIT.md). The local `origin` points to `kgarasyid/OmniKnow`, but inspect `git status`, the current branch and the intended deployment target before publishing any changes. The last verified production release is recorded in [DASHBOARD-RELEASE.md](DASHBOARD-RELEASE.md).

## Run and edit

Open this checkout and install Node.js 24.x with npm. Run these commands from the repository root:

```sh
npm ci --ignore-scripts
npm run dev
```

Open http://127.0.0.1:5173. Edit source, save, and refresh. There are no npm application dependencies. If npm is unavailable, run `node scripts/serve.mjs` directly.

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
