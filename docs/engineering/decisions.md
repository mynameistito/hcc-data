# Decisions

Use reviewed static releases for reproducible offline reads with a separate private ingestion pipeline. Public adapters operate on disclosed rows only. A successful fetch grants no publication rights. Use half-open Auckland calendar ranges. Unknown observations remain absent. Licence code separately under AGPL-3.0-or-later.

See [ADR 0001](../decisions/0001-publication.md). The [storage model](../architecture/storage.md) uses D1 generation checks and queue leases. The [web package](../../apps/web/package.json) pins React 19.3.1, Start 1.170.1, MapLibre 6.23.1 and ECharts 6.1.0. The [root manifest](../../package.json) and lockfile select Bun 1.5.0, Effect 4.2.1, Vite 8.4.5 and the Cloudflare Vite plugin 1.66.0. The plugin and Worker compatibility date 2026-10-30 were selected after local preview compatibility checks. HTTP MCP uses the official 1.32.3 SDK and protocol 2025-11-25. See [client limitations](../mcp/integration.md).
