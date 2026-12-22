# Existing parking application audit

Reviewed local repository `../hcc-parking` at `b94d04635622c7ac738cf7622720ada094943bcc` with a clean worktree on 22 December 2026. HCC Parking remains available at its existing hostnames and retains its existing API, storage and sync operation. [Pinned source](https://github.com/mynameistito/hcc-parking/tree/b94d04635622c7ac738cf7622720ada094943bcc)

| Area | Existing implementation |
| --- | --- |
| Data and history | `src/server/hcc-client.ts` reads the warehouse. `hcc-pagination.ts` exposes paging results including possible truncation. `sync-window.ts` has a seven-day overlapping sync and inclusive local backfill windows. The ArcGIS sample item supplies a reference and the warehouse supplies history. Existing history and the new bounded release cover different windows. |
| Normalisation | `src/server/clean-schema.ts`, `clean-normalize.ts` and `src/lib/auckland-time.ts` validate and normalise notices, date and time, offence codes and vehicle fields. The application presents cached street-level geocoding. |
| Effect and UI | Manifest and lockfile pin Effect 4.2.1. `src/server/hcc-transport.ts` and `hcc-pagination.ts` use Effect Context services and layers. `src/client/main.ts` and components import `BrowserHost` and `Html` from `effect/ui/html`. The dashboard mounts the Effect UI HTML renderer. |
| APIs | Hono serves `/api/v1/dashboard`, legacy `/api/public/stats/*`, location endpoints, health and a live WebSocket. Administration, import, geocoding and backfill have key-gated routes. `src/server/parking-reader/` provides seed and Durable Object readers. |
| Infrastructure | Vite and the Cloudflare plugin build the Worker and static assets. The default read source is a prebuilt R2 seed, while the alternative reads the SQLite Durable Object. Queue and coordinator work backfills and refreshes. The repository documents a 17:00 UTC seed refresh schedule, a 60-second object cache and eventual visibility across locations. |
| Verification | Vitest coverage includes upstream paging, record cleaning, seed and Durable Object reader behaviour, cache publication, replication, live refresh and dashboard rendering. This was a source audit. Live resources were not accessed. |
| Licence | The repository code is AGPL-3.0-or-later, copyright 2026 mynameistito. The publisher's data item separately declares CC BY 4.0. The new warehouse adapter was written for the shared contracts and does not contain copied parking application source. [Code licence](https://github.com/mynameistito/hcc-parking/blob/b94d04635622c7ac738cf7622720ada094943bcc/LICENSE) · [Data licence evidence](https://www.arcgis.com/sharing/rest/content/items/4600eb7ef8434183ab9020a2f487dd36?f=json) |

## Compatibility and rollback

Use the same publisher and local dates, and document discrepancy by offence scope, suppression, requested range and version before comparing counts. Independently check that daily totals equal aggregated notice counts and that a failed refresh leaves the last verified bundle available. HCC-Data adds independent catalogue and aggregate APIs. Keep references to the original dashboard for features outside the first HCC-Data release. The two systems require no shared credentials or storage, and no redirect, schema migration or production change occurred.

For a later authorised migration, validate equivalent date windows against the existing aggregate endpoints, compare stable offence scopes, inspect recent gaps, and preserve the existing application as a fallback. Roll back the HCC-Data release by restoring its previous snapshots. Existing parking Workers, queues, cron, DNS and data are outside that rollback.
