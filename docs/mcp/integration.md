# Client integration

## Transport and access

Route the exact `/mcp` pathname to `handleMcp(request, dispatch)` from `apps/mcp/index.ts` before the web fallback. The HTTP handler uses the official TypeScript SDK's stateless Web Standard Streamable HTTP transport and dispatches fixed same-origin requests under `/api/v1`. HTTP requests use POST with `Content-Type: application/json` and an `Accept` header containing `application/json` and `text/event-stream`. The handler returns 405 for GET. [MCP transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

Both HTTP and stdio use the catalogue's MCP and API permissions and rely on REST release and disclosure controls. The web integration accounts for internal REST calls under the requesting IP's quota. The optional third argument to `handleMcp` is an exact browser origin allowlist. Matching local loopback origins are accepted by default. Native clients can connect without an Origin header. Deployment configuration controls host validation and optional browser CORS.

HTTP caps messages at 64 KiB and REST responses at 256 KiB. The SDK applies a 10-second REST deadline. Record tools default to 25 rows and accept up to 100. Continue from `meta.nextCursor` until it is null. Aborting the active HTTP request cancels its REST calls. A separate cancellation notification cannot reach a previous POST in the stateless transport. The stdio process handles cancellation through the connected SDK session.

## SDK and REST

The private workspace package `@hcc-data/sdk` exports `./index.ts` and declares `zod` 4.6.7 as a dependency. Packaging it independently would also require publishing or including its shared core types. The MCP server uses `@modelcontextprotocol/sdk` 1.32.3 and has tested negotiation on protocol `2025-11-25`. [TypeScript MCP SDK v1](https://ts.sdk.modelcontextprotocol.io/)

The 13 tools share the public REST catalogue, dataset metadata, schema, versions, records, query, compare, suburb profile and downloads routes. Overview, suburb comparison and freshness tools group those operations and preserve source metadata. Comparisons preserve input order and per-query provenance. The monthly cycling link addresses the REST CSV export at `/api/v1/datasets/cycling-count/downloads?format=csv&grain=month`. [Tool reference](tools.md)

## Verification

The official MCP client tests exercise HTTP negotiation, tools, resources, source permissions, pagination, quotas, cancellation and stdio. A local Miniflare 5.20261217.1 Worker with `nodejs_compat` ran the REST dispatcher and official client discovery. The civic tests connect the official client to the local REST dispatcher and check city overview parity, freshness, suburb profiles, missing-versus-published suburb comparisons and the monthly cycling CSV. The stdio test starts the CLI as a subprocess.

Run `bun run test apps/mcp apps/cli packages/sdk` for the local suite. The [vendor setup examples](client-configuration.md) follow vendor documentation. Hosted or desktop vendor clients and a deployed hostname still need interoperability checks.
