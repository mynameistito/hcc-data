# Integration report · 22 December 2026 NZDT

**Local candidate verified. Production publication withheld.** The independent Hamilton data service runs on a local Cloudflare Worker with TanStack Start, REST, OpenAPI and Streamable HTTP MCP. The Bun CLI and workspace SDK use the public API. A separate ingestion and publication system has local recovery tests. The deployed account, external clients, domains and continuous operation remain unverified.

[Run locally and try the clients](../../README.md) · [Architecture](../architecture/overview.md) · [Complete inventory](../datasets/catalogue.md) · [Coverage](../datasets/data-quality.md) · [Requirements](requirements.md) · [Decisions needed](blockers.md)

## Reproduction and observed results

Windows, Bun 1.5.0 and Node 24.22.1. The initially untracked implementation was tested from a fresh directory containing the Git file list plus untracked, non-ignored files. That directory was initialised with Git, without copying installed dependencies, build output, local runtime bindings, caches or a working-tree history. The shared Bun package cache was available. This exercise does not establish what a remote clone would contain before commit.

| Check | Observed result |
| --- | --- |
| `bun install --frozen-lockfile` | 859 packages installed in 24.42 s in the isolated copy |
| `bun run --cwd apps/web dev --port 3298` | HTTP 200 on the overview and health. The page contained City overview. Health reported 61 datasets and 37 available. Stopped the isolated server after the check. |
| `bun run ci` | Strict TypeScript, Ultracite lint and formatting, 61 matching artefact digests, 172 Vitest tests across 21 files, two successful Turbo build tasks with no cached task in the isolated copy |
| `bun run knip` | No findings after registering source builders and the Alchemy entry and removing unused exports and dependencies |
| `bun audit` and `bun audit --production` | No reported vulnerabilities across 1,015 and 411 resolved packages respectively. [Dependency remediation](../security/dependency-review.md) |
| `bun run release:production` | Expected exit 1. All 61 digests lack recorded decisions. No fabricated approvals. |
| `bun run build` and `bun run --cwd apps/web preview` | Local production build and preview on port 3000. Vite warned about large client chunks. ECharts and MapLibre load on demand in the overview. |
| `bunx wrangler deploy --dry-run --config apps/web/dist/server/wrangler.json --outdir .git/worker-dry` | 20 static files, 8,483.83 KiB total Worker upload estimate, 1,717.76 KiB gzip. No bindings in this local bundle. No upload performed. |
| `bunx playwright test --workers=4 --reporter=list` | 211 passed in 2.1 minutes after the final responsive fixes. The additional live parity project below was then added and run separately. |
| `bunx playwright test --project release --reporter=list` | 1 passed. The running site, REST, SDK, MCP and downloaded JSON agreed on the cycling release and total. |
| `bunx playwright test --project responsive --project measurements --workers 2 --reporter=json` | 31 passed, no failures, skips or retries. [Six Chromium samples](measurements.json) from the pre-final-spacing build, also exercised by the full matrix. |
| HTTP sweep of the preview sitemap | 178 distinct URLs returned HTTP 200, a server-rendered h1 and no missing-page message. Unknown top-level and dataset paths returned 404. Discovery files, OpenAPI, API index, health and status returned 200. |

Browser coverage includes Chromium, WebKit and Firefox at phone, tablet and desktop sizes. The responsive project captured two pages at six widths in both themes. Automated axe checks and keyboard tests complement visual review. No formal screen-reader conformance audit or field INP sample was obtained.

## Release and client results

- [Transport](../transport/data.md) includes selected dates only. The 12 released parking days total 449 notices and NZ$29,413 in fees issued. The SDK and official MCP client each returned NZ$776 for 1 April 2022. REST reported 26 notices for that date. The CLI returned matching parking catalogue entries with `bun run cli datasets search parking`.
- The official MCP TypeScript client connected to the running Worker, discovered 13 tools and five fixed resources and rejected individual hire routes. The cycling observation sum was 15,242. The [monthly CSV](../api/examples.md) reported 8,240 and 7,002 detections, each over seven observed days. The [client scenarios](../mcp/scenarios.md) list evidence and limits. Hosted vendor clients were not exercised.
- Generated OpenAPI describes 37 paths. [Contract tests](../../apps/api/spec.test.ts) exercise real handlers and cover errors, representations and conditional GET. Offset cursors are valid within one release. A version change requires restarting pagination.
- [Local ingestion tests](../../infra/runner.test.ts) exercise checkpoints, replay, corrupt candidates, promotion and rollback in local storage. [Publication tests](../../apps/api/publication.test.ts) simulate a private reader and check concurrent selections, a degraded version, withdrawal, schema changes, failed reads and export permissions. Configured failures do not fall back to the bundle. A deployed multi-Worker exercise is outstanding.

## Rendered review

[Overview](screenshots/overview.png) · [Live basemap](screenshots/map.png) · [Parking](screenshots/parking.png) · [Phone in dark mode](screenshots/overview-390-dark.png) · [Tablet](screenshots/parking-768-light.png)

The linked screenshots were retaken on 22 December 2026 after the redesign, from the local development server with normal tile requests. The homepage map is drawn without basemap tiles. Responsive runs deliberately blocked tile requests to test an unavailable basemap. Map height, gap labels, keyboard focus, search navigation, theme persistence, mobile controls and cramped tablet breadcrumbs were corrected. The second browser run passed 192 of 202 tests. The nine date failures came from testing a default grain that is omitted in the URL. Tests now independently verify invalid ranges and preservation of an explicit non-default month. The remaining WebKit failure involved dismissing the dialog before its link navigation. The subsequent complete runs passed.

The rebuilt [Lighthouse mobile audit](lighthouse.md) recorded 95 performance, 100 accessibility, 100 best practices and 100 SEO on both routes. Overview LCP was 2.42 s and parking LCP 2.28 s. No CSP diagnostic recurred after disabling Zod code generation. Initial mobile overview transfer was 931,828 bytes after deferring the map and chart. Each Lighthouse condition has one sample. Those measurements preceded the final narrow-screen spacing change. The six unthrottled Playwright samples ranged from 132 to 316 ms LCP with maximum observed layout shift below 0.002.

## Independent review disposition

The [original review](independent-review.md) is preserved as a point-in-time record. The following is the integration owner's disposition.

| Risk | Response | Remaining exposure |
| --- | --- | --- |
| Approval | Added manifest digests, separate approvals, withdrawal registry and production refusal. | Real reviewers, contributor thresholds and cross-release inference checks remain outstanding. |
| Active versions | Added request-scoped selection through an optional private reader. Configured responses use no-store. | One dataset pilot. Remote promotion, cache purge and channel parity drills pending. |
| Misleading totals | Rejected sums of non-additive measures across observations, preserved absent values and required complete ranking buckets. | Interpret source-specific reporting grains and coverage before comparing. |
| Periods and gaps | Labelled observation dates, gap categories and incomplete cycling months. Recorded requested periods separately from release bounds on query results. | Some endpoints still require inspecting individual observations for effective coverage. |
| Provenance and API | Kept metadata with queries, added release evidence to monthly exports and generated response contract checks. | CSV consumers must preserve metadata links. Version-pinned multi-page reads remain open. |
| Readiness | Distinguished local verification from publication and recorded pending work. | [B1–B7](blockers.md) remain active. |

## Operating envelope

The [cost scenarios](../operations/costs.md) cover four traffic levels and three MCP usage levels. They estimate NZ$9.14–32.66 per steady month or NZ$82.75–107.20 in the representative backfill month at an illustrative NZ$1.75 per US dollar, excluding GST and shared-account consumption. [CI estimates](../operations/ci.md) give 606 GitHub Actions minutes monthly, or 766 with the example merge queue. These are forecasts. No account billing, deployment, DNS change, package publication or paid commitment occurred. Follow [the staging runbook](../operations/deployment.md) after authorisation.
