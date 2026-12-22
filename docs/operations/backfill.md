# Historical backfills and refreshes

Register a source in `infra/worker/sources.ts` only after recording redistribution terms, attribution, the privacy review, allowed columns, stable deduplication keys and source-specific completeness checks. Configure fixed partition IDs, Auckland local dates and exclusive end dates, and set request and row limits. Increase the source revision after a schema, partition or disclosure policy change. Transport owns the warehouse adapter. Supply it through the `Source.read` Effect boundary and use Transport's approved aggregations before staging.

On the Access-protected admin host, send JSON with `X-HCC-Admin: 1`. The following paths are relative to that host.

| Operation | Path | Body |
| --- | --- | --- |
| Inspect attempts and current release | `GET /v1/sources/<dataset>/status` |  |
| Run a full backfill | `POST /v1/sources/<dataset>/start` | `{"id":"reviewed-backfill-01","mode":"full"}` |
| Recheck mutable partitions | `POST /v1/sources/<dataset>/start` | `{"id":"reviewed-refresh-01","mode":"refresh"}` |
| Replay a failed or stranded job | `POST /v1/sources/<dataset>/replay` | `{"id":"reviewed-backfill-01"}` |
| Obtain the production review manifest | `POST /v1/sources/<dataset>/review` | `{"id":"reviewed-backfill-01"}` |
| Activate a ready candidate | `POST /v1/sources/<dataset>/promote` | `{"id":"reviewed-backfill-01"}` |

Use a unique ID per intended run and repeat the same ID if a request was interrupted. The queue body carries only the job ID. A `ready` state indicates completed validation and staging. Inspect counts and bounds before promotion. The initial cycling registration covers the two approved warehouse observation windows and uses manual refresh and promotion. Review changes to windows, counter metadata or aggregation before widening the registration.

Production promotion and rollback require the exact manifest digest and two recorded decisions in the shared publication approvals. A production candidate can remain staged while its reviewers check it and the operator applies the approved configuration. A new run produces a new manifest, so use the reviewed job ID for promotion. The reader hides datasets on the shared withdrawal list.

CSV, JSON and GeoJSON can use the generic download adapter. For Excel and extractable PDFs run `packages/ingestion/documents.ts` inside a memory-bounded local process with reviewed source files. Set explicit worksheet/header or page selection and validate published table totals. PDF adapters expose page positions to the source parser. Keep uncertain extraction and scanned pages out of release candidates.
