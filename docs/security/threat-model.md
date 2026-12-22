# HCC-Data threat model

This model covers the planned Cloudflare deployment and bundled releases. The controls and evidence below are release criteria. Deployment-specific configuration and end-to-end evidence remain to be verified by the respective owners.

## Trust boundaries and assets

```mermaid
flowchart LR
    Source[External publishers] --> Ingest[Private ingestion]
    Ingest --> Stage[Quarantine and staging]
    Stage --> Review[Validation and human approval]
    Review --> Release[Approved release and manifest]
    Release --> Read[Public read service and cache]
    Read --> Public[Web, REST, MCP and downloads]
    Admin[Staff identity through Access] --> Ops[Authorised operations service]
    Ops --> Ingest
    Build[Reviewed source and CI] --> Runtime[Environment-specific deployment]
    Ingest --> Metrics[Redacted telemetry]
    Read --> Metrics
```

Public requesters and automated agents are untrusted. Publisher feeds may be incorrect, compromised, or expose fields accidentally. Review operators, environment bindings, release manifests and build infrastructure form privileged boundaries. Protect restricted staging inputs, operator identities, resource bindings, approved data and provenance, availability, spend headroom and the existing Parking and Bin Day services.

## Risks, controls and release evidence

| Risk and impact | Required control | Evidence and owner |
| --- | --- | --- |
| A public release reveals a person or household, or permits inference from adjacent cells and snapshots. | Default-deny source and per-channel review. Materialise only approved fields and disclosure-reviewed cells. Review linkage against cached, downloadable and prior versions. | Assurance and registry owners review licence evidence and synthetic sparse and overlapping tables across interfaces. Test global withdrawal and last-safe recovery. |
| Upstream content is malformed, poisoned or oversized, or points ingestion at an unintended host. | Use registered HTTPS hosts and expected paths. Validate redirects before following, cap bytes and decoded size before expensive parsing, validate schema and content type, quarantine partial results and keep the last good release. Isolate PDF and workbook processing from deployment credentials and public runtime. | Ingestion tests synthetic redirect, oversize, malformed and changed-schema inputs with resource bounds and a preserved valid release. Resolve the [dependency findings](dependency-review.md) before enabling affected parsers. |
| A request triggers unintended database work, injection, or cross-interface exposure. | Use typed allowlisted filters and mapped SQL expressions with bound values. Apply per-source date, group, cursor, page, compare, byte and cost limits before storage access. Return stable redacted errors. Route MCP through the same read policy and count its fan-out toward quota. Expose read-only tools and treat source text as untrusted data. | API, MCP and QA owners verify field rejection, deterministic paging, precision and quotas, recovery under abusive volume, and policy parity for approved and disallowed shapes. |
| A privileged operation runs without valid authorisation or across environments. | Restrict an admin-only hostname with Access and application role checks per action. Validate application identity, issuer and audience or use Cloudflare's trusted Access context on protected routes. Block alternate ingress, separate service identities, deny by default and enforce CSRF protection for browser mutations. Keep public bindings off raw buckets, queue producers, admin data and promotion state. | Platform verifies missing/invalid identity, incorrect role and alternate host denial. Test that a preview can never mutate production. Review origin exposure and production resource inventory before allowing deployment. |
| A wrong cache key, damaged release or failed promotion serves incorrect or withdrawn data. | Canonicalise approved inputs and include release ID, policy version, representation and access scope. Cache only approved public responses. Validate manifests before atomic promotion. Make jobs idempotent with bounded retries and preserve a checked rollback release. | Platform and API owners test cache separation, purge propagation, failed promotion, concurrent retries, stale data and atomic recovery. |
| Upstream labels, files or export data become active content in a browser or spreadsheet. | Render labels as text. Validate outbound links and tile/sprite hosts, apply CSP, frame and MIME protections, and use allowlisted origins as needed. Enforce consistent CSV escaping and neutralisation of formula-like untrusted strings. Serve approved export media types and safe attachment names. | Web and QA owners verify browser response headers, attachment behaviour, safe rendering and spreadsheet test fixtures. |
| Automated callers exhaust requests, CPU, storage, queues or external provider quotas. | Bound per-client request rates, per-invocation CPU and per-query work, response bytes and retry budgets. Share cost controls for REST, MCP and exports. Use cached summaries and release artefacts, cap worker concurrency and maintain independent spend alerts. | Platform captures warm/cold load measurements, queue age, query rows, p95 response size and CPU. Run an authorised local/staging load drill and rehearse pausing jobs. |
| Dependencies, CI or telemetry expose credentials or personal data. | Use pinned actions with minimal permissions, frozen dependency installs, reviewed lockfile changes, dependency and secret scans, and separate unprivileged PR workloads. Keep secrets in approved storage and use scoped bindings and revocable identities. Permit redacted telemetry fields only, including on error paths. | CI and platform owners verify workflow identities, secret-scanning coverage, scoped permissions, and emitted logs. Any credential work follows repository instructions. |

[Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Cloudflare Access token validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [Cloudflare Cache API behaviour](https://developers.cloudflare.com/workers/reference/how-the-cache-works/)

## Release decision

Release approval requires named owners, current privacy and licence evidence, successful checks of the public and administrative boundaries, validated withdrawal and recovery, and reviewed production dependency findings. Forward findings involving personal data to the privacy officer. Track accepted residual risks with an owner and review date. Public artefacts can be copied, shared account limits can affect existing services, and summaries can become identifying when outside data changes. Re-review these risks after incidents or material changes to upstream sources, workloads or providers.
