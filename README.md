# HCC-Data

Explore public data for Kirikiriroa Hamilton, New Zealand. This is an independent community project. Hamilton City Council does not operate or endorse it.

[City overview](docs/engineering/screenshots/overview.png) · [Map](docs/engineering/screenshots/map.png) · [Dataset catalogue](docs/datasets/catalogue.md) · [Verification](docs/engineering/verification.md) · [Remaining work](docs/engineering/blockers.md)

The site is at [hcc-data.mynameistito.com](https://hcc-data.mynameistito.com). It contains **56 catalogue entries, 32 releases and 11,107 rows**. The releases include transport aggregates, localities, facilities, city statistics and an index of public documents. The site, REST API, MCP, SDK and CLI read from the same catalogue.

## Start locally

Use Bun 1.5.0 and Node.js 24 from a Git checkout. The local release requires no account, API key, infrastructure provisioning or publisher import.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [the overview](http://localhost:3000/), [explorer](http://localhost:3000/explore), [map](http://localhost:3000/map) or [source status](http://localhost:3000/status). The map requests OpenStreetMap tiles when visible. The location list works independently of the tiles. Use the keyboard shortcut Ctrl+K or Command+K to search.

## Read the data

```sh
curl 'http://localhost:3000/api/v1/cycling/summary?startDate=2020-10-01&endDate=2020-10-02'
bun run cli datasets search cycling
bun run cli suburbs show dinsdale
bun run cli export cycling-count --format csv > cycling-count.csv
```

```ts
import { createHccClient } from "./packages/sdk/index.ts";

const client = createHccClient({ origin: "http://localhost:3000" });
const result = await client.cycling.summary({
  startDate: "2020-10-01",
  endDate: "2020-10-02",
});
console.log(result.data, result.meta);
```

Connect a local Streamable HTTP MCP client with the following configuration.

```json
{ "mcpServers": { "hcc-data": { "url": "http://localhost:3000/mcp" } } }
```

See [REST examples](docs/api/examples.md), [OpenAPI](http://localhost:3000/openapi.json), [client setup](docs/mcp/client-configuration.md), [MCP tools](docs/mcp/tools.md) and [CLI reference](docs/mcp/README.md).

Read [the methodology](docs/datasets/methodology.md) before comparing values. API dates include the start and exclude the end in Pacific/Auckland. The web date picker includes both displayed dates. The example above covers 1 October only. The two transport samples are separated by years. Parking and hire-trip releases are [held back](packages/publication/withdrawals.json). Traffic links and routes are unavailable. Individual hire movements are excluded. See [source decisions](docs/transport/data.md), [ArcGIS observations](docs/datasets/arcgis.md) and [council evidence](docs/evidence/README.md).

## Verify and operate

Stop the development process before running the production browser suite on port 3000.

```sh
bun run ci
bunx playwright install chromium firefox webkit
bun run e2e
bun audit
bun audit --production
```

The CI command checks types, lint, formatting and release integrity, runs Vitest, and builds the apps. The separate `bun run release:production` gate requires one recorded approval per dataset and runs before every deployment. Merging to `main` deploys the site. Follow the [publication policy](docs/datasets/publication.md), [deployment runbook](docs/operations/deployment.md) and [rollback procedure](docs/operations/rollback.md). Scheduled refresh is paused. The one registered ingestion adapter covers cycling observations only.

## Where to look

| Area | Responsibility |
| --- | --- |
| [apps/web](apps/web) | TanStack Start, React, Effect UI, ECharts, MapLibre and the public Worker entry |
| [apps/api](apps/api) | Versioned API, Effect contracts and generated OpenAPI |
| [apps/mcp](apps/mcp), [apps/cli](apps/cli), [packages/sdk](packages/sdk) | HTTP and stdio clients, read tools and the typed SDK |
| [packages/core](packages/core), [packages/publication](packages/publication) | Catalogue, queries, disclosure gates, release selection and verification |
| [packages/transport](packages/transport), [packages/sources](packages/sources), [packages/evidence](packages/evidence) | Public source evidence, adapters and candidate releases |
| [packages/ingestion](packages/ingestion), [infra](infra) | Staging, checkpoints, publication, private workers and Alchemy |
| [scripts](scripts), [e2e](e2e) | Release builders, cost model and Playwright scenarios |

[Architecture](docs/architecture/overview.md) · [Register a source](docs/datasets/source-registry.md) · [Requirements and evidence](docs/engineering/requirements.md) · [Costs](docs/operations/costs.md) · [Contributing](CONTRIBUTING.md)

Software is licensed under [AGPL-3.0-or-later](LICENSE). Dataset terms, attribution and editorial decisions are [recorded separately](docs/datasets/licensing.md).
