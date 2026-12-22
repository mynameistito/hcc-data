# From source to reader

```mermaid
flowchart TD
  S[Publisher metadata] --> R{Rights and disclosure}
  R -->|unresolved| C[Catalogue only]
  R -->|reviewed| A[Bounded partition read]
  A --> V{Validate schema, bounds and counts}
  V -->|failure| Q[Reject import and retain current release]
  V -->|pass| N[Allowlist, aggregate, suppress and deduplicate]
  N --> P[Private checkpoints]
  P --> M[Candidate and manifest]
  M --> H{Review digest and channels}
  H -->|production approval| F[Promote D1 pointer]
  H -->|pending| W[Hold candidate]
  F --> L[Published reader]
  F --> B[Keep previous version for rollback]
```

The private path currently registers two cycling partitions. Refresh can reuse verified historical checkpoints. A worker validates a candidate before promotion. The service binding reads the active version and integrity metadata. Replaying a job uses its existing ID. See [backfill](../operations/backfill.md) and [recovery](../operations/recovery.md).

The bundled path uses reviewed source scripts and editorial entries. A build-time manifest covers all catalogue entries and their ordered content. Local verification checks that the manifest matches the code. External release also requires approvals for the reviewed digests. A bundle withdrawal requires rebuilding, releasing and purging caches. An active binding never silently falls back to a revoked bundle.

Within a request, apply source permissions, then filters, aggregation, projection and pagination to the disclosed rows. Do not cache one channel's answer for a different channel. The live configuration disables HTTP caching. Restart a multi-page read on a version change.
