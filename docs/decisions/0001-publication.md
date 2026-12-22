# ADR 0001 · Separate public reads from ingestion

Accepted for local evaluation on 22 December 2026.

The publishers have different terms, expiry risks and formats. Some source rows can identify people or devices. Replaying a raw response on the public request path would expose fields and couple site availability to upstream availability.

Materialise an allowlisted release once. Keep private checkpoints separate. Bind production decisions to the catalogue, disclosure rules and exact candidate. Serve immutable bundled candidates locally. Pilot private active-version reads with cycling, with no fallback on withdrawal. Use conditional D1 updates and queue leases for coordination. A Durable Object or Workflow can be reconsidered if measured contention or delivery complexity warrants it.

This permits offline tests and predictable public query costs. Bundled corrections need a new build and cache purge. The pilot adds a service read to each configured request. Load, cache policy, multi-source cutover and rollback across releases need validation before expanding it.
