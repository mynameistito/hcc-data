# CI and release preflight

## Checks

Require the **Verify** job from the **CI** workflow on `main`. It runs on pull requests, pushes to `main` and merge-queue revisions. A pull request limited to `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, this runbook or Markdown under `docs/engineering/` runs the repository lint and format check. The other runs use `bun run ci` for strict types, lint and formatting, Vitest and the Turbo build. Turbo reuses unchanged task outputs across runs with the same lockfile.

The workflow also runs every Monday morning in Auckland. Scheduled runs exercise the same Vitest contract fixtures as merge checks. Routine upstream polling and ingestion belong in Cloudflare. Schedule timing can vary on GitHub-hosted runners.

Bun comes from `packageManager` in the root manifest, currently `bun@1.5.0`. One frozen install serves all checks in the job. Successful pushes to `main` save the Bun package cache and Turbo task cache. Pull request jobs use the restore action on GitHub-hosted runners with read-only repository access, no persisted checkout credential and no access to operational environments. Restrict cache contents to public dependencies and task outputs suitable for contributor access. [GitHub cache scoping](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache).

All upstream action references use full commit SHAs. Verify the upstream tag and review the release notes when a pin changes. The initial pins were checked against the upstream Git refs. [Checkout v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1), [Cache v6.1.0](https://github.com/actions/cache/releases/tag/v6.1.0), [Setup Bun v2.2.0](https://github.com/oven-sh/setup-bun/releases/tag/v2.2.0).

## Manual operations

Under **Actions → CI → Run workflow**, choose `main`, select the operation and enter the full SHA at the tip of `main`. Review the verification output and the operation summary for that SHA.

| Operation | Preflight checks |
| --- | --- |
| Preview | Run CI, install the Playwright browsers and run the suite against the local app. |
| Production | Run CI for the exact revision being reviewed for production. |
| Release | Run CI and list pending Changesets version bumps. The check fails when there are no bumps to review. |
| Backfill | Run CI and verify a catalogue dataset ID with current licence and publication approval, plus valid, ordered inclusive dates in `Pacific/Auckland`. The summary records the requested scope. |

These are read-only preflights. A push to `main` also runs the **Deploy** job, described in the [deployment runbook](deployment.md#website-worker). Package publication and backfill execution each require separate authorisation and a trusted execution path. Before a live backfill, review source-specific request limits, partition sizing, checkpoint and replay handling, and release validation against the operational runbook.

### Repository setup

Configure branch protection for `main` and require **Verify**. Keep fork pull requests on read-only tokens with repository secrets withheld. Use code-owner review for CI and dependency configuration when a separate maintainer can review changes.

Create `ci-preview`, `ci-production`, `ci-release` and `ci-backfill` as GitHub environments restricted to the `main` branch. Set required reviewers, prevent self-review and disable administrator bypass where supported. Set `HCC_DATA_PREFLIGHT_REVIEW_READY=true` as an environment variable only after enabling required reviews for that environment. The review jobs use built-in protection rules with GitHub deployment tracking disabled. [GitHub environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments), [reviews without deployment records](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments).

## Dependency updates

Once the repository owner enables Renovate, it proposes Bun dependency and lockfile updates and GitHub Actions pin updates on Monday mornings in Auckland. Routine dependency versions have a three-day minimum age. Security alerts can open pull requests outside the routine schedule when the repository dependency graph and Dependabot alerts are enabled and Renovate can read them. The same CI check applies to dependency pull requests. Maintainers review every merge and coordinate Bun runtime upgrades with the root manifest. [Renovate Bun manager](https://docs.renovatebot.com/modules/manager/bun/), [vulnerability alert configuration](https://docs.renovatebot.com/configuration-options/#vulnerabilityalerts).

## Runner minutes

Planning estimate in GitHub-hosted Linux runner minutes per month. Counts include Renovate PRs and reruns. The durations are assumptions to replace after collecting Actions run history.

| Run | Monthly runs | Minutes each | Monthly minutes |
| --- | --: | --: | --: |
| Full pull request check | 40 | 8 | 320 |
| Documentation-only pull request | 10 | 2 | 20 |
| Main branch | 20 | 8 | 160 |
| Weekly checks | 5 | 8 | 40 |
| Production, release or backfill preflight with review | 4 | 9 | 36 |
| Preview with Playwright and review | 2 | 15 | 30 |
| **Total** |  |  | **606** |

A merge queue processing 20 revisions at eight minutes each adds about 160 minutes, for 766 total. A full CI job has a 25-minute timeout and the review job has a two-minute timeout. The estimate excludes queue time and time waiting for manual reviewers.
