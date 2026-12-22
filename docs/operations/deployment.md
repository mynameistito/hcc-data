# Platform deployment

Run the isolated storage and adapter tests with `bun run test packages/ingestion infra`. Vitest uses Miniflare and synthetic data. Run `bun run typecheck` and `bun run check` for integration.

Alchemy 2 reads the platform entrypoint at `infra/alchemy.run.ts`. For an authorised remote plan, use the installed CLI and an explicit stage.

```sh
node node_modules/alchemy/bin/cli.js plan --stage staging --config infra/alchemy.run.ts --env-file infra/.env.example
```

Supply stage-specific configuration through the approved runtime configuration. `infra/.env.example` lists admin settings and pauses refreshes. Set an authorised admin host and Access team, the operator's Access email policy, and their Access token subject allowlist before exposing the domain. Confirm subject and email policy membership through the account's approved configuration. The admin application audience comes from the Alchemy-managed Access application. Inspect the plan for database and bucket retention, expected resource names, consumers, stage-specific routes and the cron flag. Bind the independent TanStack Start Worker to the stage's published reader as `PUBLISHED_RELEASES`. See [Cloudflare service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/).

Before enabling the cron, run an isolated staging import, verify source approval and coverage, promote a candidate, check a public read through each enabled channel and exercise rollback. Alter DNS, Access or live resources only after authorisation. The repository includes local tests and infrastructure declarations. Remote validation needs the target account and plan review.

After the first candidate is active in the target stage, set `LIVE_DATASET=cycling-count` on the public Worker alongside `PUBLISHED_RELEASES`. The binding becomes authoritative for that dataset when the flag is set. If the reader has no permitted active version, the public service reports the dataset as unavailable.

## Website Worker

The website is configured in `apps/web/cloudflare.config.ts` and uses the `cf` CLI. It deploys the `hcc-data` Worker to `hcc-data.mynameistito.com`, the canonical address, and `hcc-data.honetito.com`. The `workers.dev` address and preview URLs are off. Deploying makes the site public. To validate a build without uploading it, run this from `apps/web`.

```sh
bun run cf deploy --dry-run
```

Every push to `main` runs the **Deploy** job in [CI](../../.github/workflows/ci.yml) after **Verify** passes. The job checks the release approvals, builds, deploys and then requests the health endpoint on `hcc-data.mynameistito.com`. It skips `hcc-data.honetito.com`, because Bot Fight Mode on that domain returns HTTP 403 to GitHub's runners. The same setting can block API and MCP clients hosted in data centres, so give them the canonical address. It uses the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets of the `production` environment, which only `main` can use.

To undo a bad release, revert the commit on `main`. If CI is unavailable, run `bun run release:production` and then `bun run cf deploy` from `apps/web`, with `CLOUDFLARE_ACCOUNT_ID` set to the account that holds both domains.

## Public reader pilot

Only after the first approved cycling release has been promoted, set the public Worker service binding `PUBLISHED_RELEASES` to the private reader in the same stage and set `LIVE_DATASET=cycling-count`. The default build omits both and uses local candidates. A configured reader failure disables that dataset, with no fallback to a bundled version. Run `bun run release:production` for the bundle and verify the private manifest separately. Check the status, records, export, web and MCP versions, then rehearse withdrawal and rollback. Removing the binding and variable re-enables bundle mode, so never use that change to bypass a withdrawal.
