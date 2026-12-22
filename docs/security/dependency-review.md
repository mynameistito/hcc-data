# Dependency review

On 22 December 2026, Bun 1.5.0 `bun audit --production` reported two advisories and exited 1. The full `bun audit` also flagged `ws` after the lockfile changed during integration. `bun why unzipper` and `bun why uuid` both reported the root `exceljs@4.4.0` dependency as the path. The reviewed ingestion module imports ExcelJS directly for `workbook.xlsx.load(...)`. File extraction and affected UUID method reachability have yet to be verified for that route. The packages remain present in the production dependency graph.

| Finding | Locked version and fixed versions | Release action |
| --- | --- | --- |
| High, arbitrary file write in archive extraction | `exceljs@4.4.0 → unzipper@0.10.14`. Advisory fix `0.12.5` sits outside ExcelJS's `^0.10.11` range. [GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464) | Keep workbook decoding disabled in production until the dependency is replaced or patched and parsing and resource limits pass tests. Keep document workers isolated from release authority and deployment credentials. |
| Moderate, bounds validation in UUID v3, v5 and v6 with an output buffer | `exceljs@4.4.0 → uuid@8.3.2`. Fixed branches start at `11.1.1`, `12.0.1` and `13.0.1`. ExcelJS's `^8.3.0` excludes them. [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | Resolve with the workbook dependency. If workbook support is deferred, remove it from production dependency and build graphs. Check import compatibility and review remaining transitive packages. |
| High, WebSocket memory exhaustion | `ws@8.22.0` via `@cloudflare/vite-plugin@1.66.0` and an optional Alchemy peer, plus `ws@8.21.0` via the plugin's older Miniflare. `8.23.0` fixes the affected 8.x line. The separately locked `8.23.1` is outside the affected range. [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | Use a compatible plugin/Miniflare pair with patched `ws` across all resolved paths. Check Alchemy tooling and bundle output. Keep dev and preview listeners private pending remediation. The production-only scan omitted this finding, so use both scans in CI. |

The repository owner and ingestion owner should choose an updated compatible parser, remove the workbook path, or review and test a patched, pinned replacement. An override here crosses declared compatibility ranges. Verify clean frozen installation from the resulting lockfile, compatible workbook behaviour on licensed or synthetic samples, safe rejection of malformed input, bounded decompression before row iteration and absence of parser code from public bundles. Repeat both audits and record the outcome at the release revision.

Run these commands from the root. Use the text audit exit code as the gate and retained JSON as decision evidence. A JSON invocation during this review returned exit 0 with advisories listed.

```sh
bun audit
bun audit --production
bun why unzipper
bun why uuid
bun why ws
```

## Ongoing review

- Review each changed direct and transitive dependency for advisories, release provenance, publisher and maintainer changes, licences, install scripts, native modules and runtime exposure. Review the resolved lockfile diff with the manifest change.
- Prioritise document parsers, Effect and Zod at input boundaries, the MCP SDK in the request path, and Cloudflare/Alchemy tooling with infrastructure access. For maps and charts, check browser bundles for unintended code execution, payload sizes and external data origins. A registry advisory scan covers known matches for the resolved graph. Review reachability, build output and actual deployment separately.
- Run scheduled and lockfile-change audits and secrets scans in the integrated CI. Route findings to the repository or component owners with a dated decision and release evidence. Inspect dependencies from the final integrated revision because this checkout is changing in parallel.

## Remediation on 22 December 2026

The root lockfile now resolves unzipper 0.12.5, uuid 11.1.1 and ws 8.23.1 through explicit overrides. Both Bun audit commands returned no known vulnerabilities after the change. The workbook adapter tests passed. The ExcelJS overrides cross its dependency ranges, so retain the isolated local-only document workflow, review decompression limits and repeat compatibility tests on upgrade. This result covers known dependency advisories and does not certify that every input is safe.
