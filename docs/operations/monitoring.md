# Ingestion monitoring

The operator status endpoint reports the current release generation and the most recent job attempts, progress and failure category. The service-binding reader reports the latest attempt, last successful active snapshot, freshness against the source interval, and the most recent failure state. Show the observed dates separately from validation time on public screens.

Watch for persistent queue delivery retries, dead letters, stalled progress, missing expected successes and release checksum failures. Worker logs include event codes and opaque job IDs. Source rows, request bodies and authentication headers stay out of these logs. Configured log sampling is 10% with invocation logs disabled, so use the D1 job record to confirm an incident. Add alert routing and queue dashboards during authorised staging verification.

The initial ingestion budgets are an 8 MiB upstream response cap, a 15-second request timeout, three attempts per request, a 90-second partition deadline and queue concurrency of one. Tune source intervals only after measuring update frequency and publisher headroom. Benchmark published reads using the intended release sizes and derive large public views before exposing them to broad traffic. [Cloudflare Worker limits](https://developers.cloudflare.com/workers/platform/limits/)

A local Bun smoke benchmark validated and deduplicated 10,000 synthetic rows, constructed and serialised a snapshot, then computed its checksum in roughly 38 ms per run. The measurement uses six timed iterations after two warm-ups. It excludes network, storage, isolation and production query cost.
