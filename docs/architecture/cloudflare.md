# Cloudflare platform

The TanStack Start Worker in `apps/web` serves the site, REST and MCP using the Cloudflare Vite plugin. The Alchemy stack under `infra/` owns two other Workers. The ingestion Worker consumes refresh messages, stages candidates and handles operator actions. The published reader has a service-binding interface with the active release and provenance. Public handlers should use the reader with their own channel and apply the shared query and export budgets.

| Resource | Purpose |
| --- | --- |
| `hcc-data-<stage>-ingestion` | Cron, queue consumers and Access-protected administration |
| `hcc-data-<stage>-published` | Service-binding reads of the active, verified release |
| `hcc-data-<stage>-registry` | D1 jobs, checkpoints cursor, active pointers and release audit history |
| `hcc-data-<stage>-staging` | Private, normalised partition checkpoints and candidates |
| `hcc-data-<stage>-releases` | Verified versioned releases behind a private R2 binding |
| `hcc-data-<stage>-refresh` and `-dead-letter` | Refresh work, bounded delivery retries and terminal failure reporting |

Stages are `local`, `test`, `preview`, `staging` and `production`. Staging and production database and bucket removal policies retain data. The public Worker needs one service binding to the published reader. The ingestion and published Workers disable `workers.dev` and preview URLs. The stack creates an admin domain and Access application only when all admin configuration is supplied. The Worker independently verifies Access signature, issuer, audience, expiry and the authorised subject list. Mutations require a same-origin browser request or an explicit operator client and the `X-HCC-Admin: 1` header. [Cloudflare Access validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

Queue concurrency and per-dataset D1 leases bound parallel work. This workload uses conditional D1 updates and queue deliveries for per-dataset coordination. Each normal delivery processes one partition or assembles one candidate. The 15-minute cron checks configured intervals only when enabled, revisits eligible abandoned jobs and delays the next attempt after failure. An interval measures publisher checks, independently of public response caching. [Cloudflare Queues retries and dead letters](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)
