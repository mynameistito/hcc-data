# Getting started with HCC-Data

Install the workspace dependencies with Bun 1.5 and start the development server from the checkout.

```sh
bun install --frozen-lockfile
bun run dev
```

The default HTTP origin is `http://localhost:3000`. The REST API is under `/api/v1` and the MCP endpoint is `/mcp`. When testing a deployed instance, replace the origin with the operator-provided HTTPS origin.

## Check the connection

From a second PowerShell window, check REST health and initialise an MCP connection.

```powershell
Invoke-RestMethod 'http://localhost:3000/api/v1/health'

$body = @{
  jsonrpc = '2.0'
  id = 1
  method = 'initialize'
  params = @{
    protocolVersion = '2025-11-25'
    capabilities = @{}
    clientInfo = @{ name = 'hcc-data-check'; version = '1.0.0' }
  }
} | ConvertTo-Json -Depth 6 -Compress
Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/mcp' `
  -Headers @{ Accept = 'application/json, text/event-stream' } `
  -ContentType 'application/json' -Body $body
```

The initialisation response includes the negotiated protocol version and the server name `hcc-data`. Use [client configuration](client-configuration.md) to connect a client, then invoke `get_dataset` with `{"dataset":"cycling-count"}` to inspect the source, licence and available observation windows. [Tool reference](tools.md)

## Try the CLI

```sh
bun run cli datasets list --format json
bun run cli datasets inspect cycling-count
bun run cli parking summary --period 30d
bun run cli suburbs show hamilton-east
bun run cli compare dinsdale frankton --period 90d
bun run cli export cycling-count --format csv > cycling-count.csv
bun run cli status
```

The CLI's cycling export writes the published daily rows. Use the monthly link above for monthly groups. Set `HCC_DATA_ORIGIN` or pass `--origin` to change the server. A period of `30d` covers the previous 30 complete Hamilton days. Parking suburb comparisons select complete published seven-day buckets contained in the requested date range.

Tables go to standard output and provenance goes to standard error. Use `--format json` to retain the response metadata. The CLI exits with 0 for success, 1 for a service or transport error, 2 for invalid arguments and 3 for a missing resource. Run `bun run cli --help` for the full command list.

## Call the TypeScript SDK

Use `@hcc-data/sdk` from a workspace package that depends on it. This example adds published cycling detections from one available week.

```ts
import { createHccClient, HccError } from "@hcc-data/sdk";

const client = createHccClient({ origin: "http://localhost:3000" });

try {
  const result = await client.query(
    {
      dataset: "cycling-count",
      startDate: "2026-12-10",
      endDate: "2026-12-17",
      aggregate: "sum",
      measure: "count",
    },
    { signal: AbortSignal.timeout(5000) }
  );
  console.log(result.data, result.meta);
} catch (error) {
  if (!(error instanceof HccError)) {
    throw error;
  }

  console.error(error.code, error.status, error.requestId, error.retryAfter);
}
```

Pass both dates or omit both. Dates are inclusive at the start and exclusive at the end in `Pacific/Auckland`. Use `aggregate: "count"` to count rows and sum the published `count` measure to total detections. An empty query can indicate a gap in published observations. Inspect the release metadata before interpreting totals. Use `recordPages` for cursor-based record reads and `download` for the bytes of an authorised row export.
