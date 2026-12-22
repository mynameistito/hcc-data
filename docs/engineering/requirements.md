# Assignment traceability

Snapshot on 22 December 2026 NZDT. Scope follows [the engineering brief](../../HCC-Data-Astra.md). Verified means there is evidence for the stated scope. Partial means a specific subset works. Blocked requires an external decision, data or environment. Excluded identifies an intentional boundary. See [verification](verification.md) for observed results and [constraints](blockers.md) for B1–B7.

## Sections 1–41

| Section | Status | Evidence and remaining scope |
| --- | --- | --- |
| 1 Mission | partial | [Local application](../../README.md) with real observations. Continuous coverage and external release remain open. |
| 2 Orchestration | verified | [Ownership](agent-ownership.md) and [review](independent-review.md) across 20 workstreams grouped by module. |
| 3 Existing systems | verified | [Parking audit](../transport/parking-audit.md) and [Bin Day audit](../evidence/bin-day.md). No replacement or redirect. |
| 4 Stack | partial | [Runtime](../architecture/effect-services.md), lockfile and production build. Selective Effect services and local Cloudflare coverage. |
| 5 Architecture | verified | [Package boundaries](../architecture/overview.md), separate operator and read paths. |
| 6 Discovery | partial | [Inventory](../datasets/catalogue.md) and publisher probes. Start and end of all histories remain unknown. |
| 7 Registry | partial | [Registry](../datasets/source-registry.md) with disclosure flags. Manual change inspection, unknown cadence and incomplete field dictionaries. |
| 8 Ingestion | partial | [Adapters](../../packages/ingestion), resumable jobs and bounded windows. One registered pilot, limited drift detection. |
| 9 Storage | partial | [Storage](../architecture/storage.md) with D1 and R2 simulation. Historical partitions and spatial serving at scale remain open. |
| 10 Website | partial | [Screens](verification.md) and responsive tests. No formal assistive technology sign-off. |
| 11 Routes | verified | [Route definitions](../../apps/web/src/topics.ts) and 178 server-rendered sitemap checks. Coverage varies by topic. |
| 12 Homepage | partial | [Overview](screenshots/overview.png), date controls, map, activity and releases. No persistent custom layout or reconciled spending indicator. |
| 13 Analytics | partial | [Methodology](../datasets/methodology.md), grouped queries, trends, gap handling and exports. Limited chart families and comparable periods. |
| 14 Parking | partial | [Disclosed daily and weekly figures](../transport/data.md). Missing full history, hourly, vehicle and zone analyses. |
| 15 Traffic | partial | Site activations and survey years. Link and route delays blocked by B3. |
| 16 Active modes | partial | Counter-days, interval coverage and city hire totals. Limited event, matched history and directional analysis. |
| 17 Animals | partial | [City aggregates](../datasets/arcgis.md). No case-level or validated individual longitudinal reporting. |
| 18 Food | partial | Aggregate actions and registrations. No verified current safety or complete follow-up outcomes. |
| 19 Map | partial | [MapLibre](screenshots/map.png) points, clusters, density, opacity and text alternative. No PMTiles, comprehensive polygons or modelled hazards. |
| 20 Suburbs | partial | 45 clipped [localities](../datasets/arcgis.md), profiles and comparison. Some unmatched points and missing compatible denominators. |
| 21 Waste | partial | [Collection service](../evidence/bin-day.md), notices, calendar and existing address lookup. No integrated household address engine. |
| 22 Transparency | partial | [Indexed evidence](../evidence/README.md). Financial metrics and automated review queue outstanding. |
| 23 Population, economy, housing | partial | Census, estimates, business locations and dwellings. Other series remain leads. |
| 24 Explorer | partial | Search, filters, records, projections, examples, export and grouping. Limited historical versions and chart builder. |
| 25 REST | partial | [Contracts](../api/endpoints.md) and [tests](../../apps/api/spec.test.ts). No version-pinned cursor or distributed quotas. |
| 26 MCP | partial | [13 tools](../mcp/tools.md), resources, prompts, HTTP and stdio. Some calculations use generic queries. B5. |
| 27 SDK and CLI | verified | [Local usage](../mcp/getting-started.md), automated and live local smoke tests. External distribution excluded. |
| 28 Discovery | partial | [Worker routes](../../apps/web/src/discovery.ts), machine-readable index, sitemap and developer pages. Live canonical host and social previews need validation. |
| 29 Security | partial | [Threat model](../security/threat-model.md), [privacy](../security/privacy.md) and [gate](../datasets/publication.md). B1 and B7. |
| 30 Performance and cost | partial | [Cost model](../operations/costs.md), [Lighthouse](lighthouse.md) and local budgets. No real account or field telemetry. |
| 31 Accessibility and SEO | partial | Keyboard, axe, layout, discovery and lab results. Further manual WCAG 2.2 AA review required. |
| 32 Tests | partial | [Local suites](verification.md) cover stores, contracts and browser behaviour. Remote delivery, large imports and failure drills incomplete. |
| 33 CI/CD | partial | [Workflow](../../.github/workflows/ci.yml) and [minutes](../operations/ci.md). Local checks and controlled preflights, no hosted execution evidence. |
| 34 Environments | partial | [Alchemy](../../infra/alchemy.run.ts), templates and Worker configuration. B2. |
| 35 Administration | partial | [Monitoring](../operations/monitoring.md), protected operator endpoints and public status. No complete operator dashboard or remote alert drill. |
| 36 Documentation | verified | [Project entry](../../README.md), [ADR](../decisions/0001-publication.md), source onboarding, interfaces and runbooks. |
| 37 Phases | partial | [Plan](implementation-plan.md) through local remediation. Remote verification pending. |
| 38 Quality | partial | Strict types, lint and tests. Review findings and operational limits below. |
| 39 Acceptance | partial | Separate evidence below. |
| 40 Reporting | verified | [Verification](verification.md), source inventory and remaining actions. |
| 41 Review | verified | [Independent findings](independent-review.md) and follow-up checks. Open findings retained. |

## Section 39 acceptance checks

| Item | Status | Evidence |
| --- | --- | --- |
| Monorepo | verified | Clean source copy, two Turbo builds |
| Local development | verified | Clean install, local development Worker and HTTP smoke |
| Frozen install | verified | 859 packages installed in the isolated directory |
| Strict types | verified | tsc --noEmit |
| Ultracite | verified | Repository lint and formatting |
| Production builds | verified | SDK and application bundles |
| Unit tests | verified | [Vitest results](verification.md) |
| Integration tests | verified | Local dispatch, storage, MCP and client suites |
| End-to-end tests | verified | [Playwright matrix](verification.md) |
| Registry documentation | verified | [61 entries](../datasets/catalogue.md) |
| Source verification | partial | [Coverage](../datasets/data-quality.md), B3 |
| Licensing decisions | partial | [Usage](../datasets/licensing.md), B1 |
| Privacy decisions | partial | [Disclosure](../security/publication-policy.md), B1 and B7 |
| Ingestion | partial | [Adapters](../../packages/ingestion/adapters.test.ts), cycling pilot |
| Resumable backfills | verified | [Local replay](../../infra/runner.test.ts) |
| Refresh scheduling | partial | Local cron deduplication, paused in configuration |
| Quality controls | partial | Source validation and digests, incomplete cross-release review |
| R2 | verified | Miniflare candidates, checkpoints and rollback |
| D1 | verified | Miniflare migrations, state, lease and generation checks |
| Cloudflare resource definitions | partial | Local tests and type checking, B2 |
| Homepage | verified | [Rendered overview](screenshots/overview.png) |
| Domain dashboards | partial | Source-backed routes and coverage limits in sections 14–23 |
| Maps | partial | [Rendered map](screenshots/map.png), B6 |
| Suburb profiles | partial | Slug routes and comparisons, unmatched geography |
| Universal explorer | partial | Browser search and records tests, B6 |
| REST | verified | Real dispatcher and loopback checks |
| OpenAPI | verified | [Contract tests](../../apps/api/spec.test.ts) |
| Remote MCP | blocked | No authorised HTTPS deployment, B2 |
| Interoperability | partial | Official SDK on loopback and stdio, B5 |
| SDK | verified | [SDK](../../packages/sdk) tests and local parking result |
| CLI | verified | [CLI](../../apps/cli) tests and local search |
| Authorised downloads | verified | CSV and JSON contract tests, monthly cycling check and denied exports |
| Public status | partial | Source states and limitations, no remote incident history |
| Protected admin | partial | Local Access checks and job controls, B2 |
| Themes | verified | Light, dark and system |
| Responsive views | verified | 360, 390, 768, 1024, 1440 and 1920 CSS pixels |
| Accessibility | partial | Automated checks, keyboard tests, B6 |
| Performance | partial | [Mobile lab](lighthouse.md), no field INP |
| Privacy controls | partial | Restricted routes denied and publication held, B1 |
| Security review | partial | [Dependency review](../security/dependency-review.md), B7 |
| Monthly costs | verified | [Scenario model](../operations/costs.md) |
| Runner minutes | verified | [Forecast](../operations/ci.md) |
| CI | partial | Local equivalent passed, hosted actions untested |
| CD | blocked | Preflight only, B1 and B2 |
| Recovery | verified | [Local procedure](../operations/recovery.md) and storage tests |
| Deployment | blocked | [Runbook](../operations/deployment.md), B2 |
| Rollback | verified | [Local generation switch](../operations/rollback.md) |
| Existing projects | verified | Both audits, no migration |
| Independent audit | verified | [Review](independent-review.md) |
| Findings addressed | partial | [Disposition](verification.md), B1–B7 |
| Regression checks | verified | Vitest and Playwright after corrections |
| Matrix | verified | Sections 1–41 mapped above |
| Blockers | verified | [Impact and actions](blockers.md) |
| Raw individual mobility and household exports | excluded | [Privacy policy](../security/privacy.md) |
| External package release | excluded | Requires separate authorisation |
