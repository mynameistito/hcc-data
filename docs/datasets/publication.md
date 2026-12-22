# Bundled dataset publication

The bundled release manifest describes the catalogue and approved-row candidates used in local development. The repository's [approval record](../../packages/publication/approvals.json) starts empty. A successful build, a catalogue licence string and a verified candidate digest each leave the production decision pending.

## Inspect the candidate

Run these commands from the repository root.

```sh
bun packages/publication/preflight.ts write-manifest
bunx oxfmt packages/publication/release-manifest.json
bun packages/publication/preflight.ts verify
bun run test packages/publication
```

The [manifest](../../packages/publication/release-manifest.json) has one entry for every public catalogue item, including metadata-only entries. Each SHA-256 digest covers the UTF-8 JSON serialization of the exact shared catalogue object, the complete ordered release or null, and the disclosure policy version. Field and permission changes, attribution or caveat edits, release metadata, and row order and values produce a different digest. The code rejects undeclared fields, orphan and duplicate releases, and withdrawn entries present in the core exports. Regenerating the candidate does not write any approval.

## Record the decision

The source steward and a second reviewer independently check the candidate against the [dataset publication policy](../security/publication-policy.md). They record decisions against the exact dataset ID, digest and policy version. For aggregate release candidates, the disclosure assessment must cover contributor thresholds, overlapping windows and disclosures from related datasets. Count-based initial development checks do not provide that sign-off.

Each approval object records the following.

| Field | Meaning |
| --- | --- |
| `datasetId`, `digest`, `policyVersion` | Values from the verified candidate manifest |
| `outputFields`, `permissions` | Explicitly reviewed output fields and each of `web`, `api`, `mcp` and `export` |
| `basis` | `licence` for a dataset-specific reuse grant, `editorial` for an approved original document index or service notice, or `catalogue-only` for metadata and links |
| `rightsEvidence`, `disclosureEvidence` | References to the actual rights decision and disclosure assessment |
| `sourceSteward`, `independentReviewer` | Each object contains `name`, ISO `date` and an `evidence` reference to that person's recorded decision |

Use references appropriate to the repository audience. Keep sensitive review inputs in their existing access-controlled location. The gate checks that two named decisions and supporting references are recorded and match the candidate. The production workflow's protected review establishes the authority and identity of the people who made those decisions.

## Production gate and withdrawal

Run `bun packages/publication/preflight.ts production` on the exact revision and build inputs intended for an external environment, before creating or deploying artefacts that can be read externally. An omitted, duplicate, stale or mismatched approval fails the gate. Ordinary local development and tests use the candidate data. Published dynamic ingestion has its own promotion and withdrawal workflow.

Use [withdrawals.json](../../packages/publication/withdrawals.json) to record a local bundle withdrawal as an object with `datasetId`, `reason`, `recordedAt` and `evidence`. The deny list is dataset-wide. Core public catalogue and release resolution must omit the withdrawn ID. The preflight blocks a release whose public exports still include it. Regenerate the manifest and repeat the production gate before deploying the correction. For a previously deployed copy, follow the publication policy's cache and asset purge procedure. The checked-in list takes effect in an already running bundle after updating that environment. The production authorisation and actual cache and asset operations remain separate.
