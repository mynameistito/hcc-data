# Architecture

A public Worker serves server-rendered routes and assets, the REST dispatcher, discovery files and Streamable HTTP MCP. It reads the local catalogue without contacting publishers. The browser can fetch third-party basemap tiles. CLI, SDK and local stdio use the same v1 HTTP service. Public handlers have no staging, queue or administrative binding.

```mermaid
flowchart LR
  Browser --> Site[Start and React]
  Site --> Core[Catalogue and release resolver]
  CLI --> SDK
  Stdio --> SDK
  SDK --> REST
  HTTP[MCP over HTTP] --> REST
  REST --> Core
  Core --> Bundle[Bundled candidates]
  Core -. configured cycling only .-> Reader[Private published reader]
  Reader --> R2[Release bucket]
  Reader --> DB[D1 active pointer]
```

The static build is reproducible while approval is pending. The optional reader resolves one authoritative dataset at request entry. A missing or withdrawn snapshot disables its records. An invalid binding configuration returns 503. Other sources continue to use the bundle. See [data flow](data-flow.md), [Effect boundaries](effect-services.md), [storage](storage.md) and [Cloudflare](cloudflare.md).

The [parking audit](../transport/parking-audit.md) and [Bin Day audit](../evidence/bin-day.md) document existing contracts and compatibility. Both remain separate services. This project has no cutover dependency on either site's DNS or storage.
