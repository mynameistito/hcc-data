# Shared checkout agreement

Astra owns root configuration, package manifests, lockfile, packages/core, apps/api, web/server integration entry, engineering records and verification. The initial scaffold and assignment are untracked, so use exclusive directories in this checkout. No commits, no deployments, no shared config edits by specialists. Report files, decisions, tests, results, gaps and integration needs. Use relative ESM .ts imports, strict TypeScript, Vitest *.test.ts and bunx ultracite fix/check on owned paths. Use the existing lint rules unchanged.

- Data Sol owns packages/sources, scripts/sources and docs/datasets. Catalogue, ArcGIS releases, animals, food, facilities and GIS data.
- Transport Sol owns packages/transport, scripts/transport, docs/transport. Parking audit, warehouse releases, traffic and active modes.
- Web Sol owns apps/web except src/server.ts, package.json and vite.config.ts. All UI, charts, maps and routes. Waikato yellow, black and red, with teal for the river and links. Overpass type.
- Client Sol owns packages/sdk (except manifest), apps/cli, apps/mcp, docs/mcp.
- Platform Sol owns infra, packages/ingestion, docs/operations except costs.
- Evidence Sol owns packages/evidence and docs/evidence. Bin Day audit and council, economy, population and housing discovery.
- Assurance Sol owns docs/security, docs/operations/costs.md and scripts/costs.
- QA Sol owns e2e and tests/browser. Independent Sol reviews before handoff.

Import Dataset, Row and Release from packages/core/types.ts. Each source team exports const datasets: Dataset[] and releases: Release[] from its packages/<name>/index.ts. No raw sensitive data. Only approved, validated records in releases. Each dataset has at most one bundled release. Row fields use date (ISO local YYYY-MM-DD), name, suburb (display label), latitude, longitude, count, amount (NZD) where applicable. Other keys camelCase. IDs include parking, pedestrian-count, cycling-count, traffic-detectors, traffic-routes, traffic-links, hire-trips, hire-routes, hire-status (Transport), playgrounds, suburbs, dog-complaints, food-verifications, traffic-counts (Data). Categories match first route segment, e.g. animals or food-safety. Public fields derived from release rows. Document sensitive fields separately. Core exports datasets: Dataset[], releases: Release[], findDataset(id), findRelease(id) from packages/core/index.ts.

REST /api/v1 JSON success {data,meta}, errors {error:{code,message}, requestId}. GET /datasets returns Dataset[], /datasets/:id returns Dataset, /datasets/:id/records returns Row[] with meta.nextCursor string|null. /datasets/:id/downloads?format=csv|json downloads all approved rows. POST /query body Query, /compare body {queries: Query[]}. Query results are Row[], aggregated value keyed value. Web may import core directly for SSR, avoid bundling large rows. MCP entry apps/mcp/index.ts exports handleMcp(request: Request, dispatch: (request: Request) => Promise<Response>): Promise<Response> using same-origin REST internally. Local dev port 3000.

## Integrated handoffs

The workstreams were grouped by shared data and file ownership. Repository and CI covered 01. Data covered 02, 08–11 alongside Web on mapping. Platform covered 03, 04 and operational measurements in 19. Transport covered 05–07. Evidence covered 12. Web and analytics covered 13–14. The contract specialist and integration owner covered 15. Client and the follow-up transport handoff covered 16. Assurance covered 17 and the cost scenarios in 19. QA and the integration owner covered 18. Independent Sol review covered 20. The integration owner reconciled the handoffs, shared contracts, browser findings, release gates and [regressions](verification.md).
