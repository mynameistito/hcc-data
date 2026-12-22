# Contributing to HCC-Data

HCC-Data is an independent civic data project for Hamilton, New Zealand. Use New Zealand English, ISO dates, Auckland local time for civic reporting and NZD for currency. Read the [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Set up the checkout

Install Git and Bun 1.5.0, then run these commands from the repository root. A frozen install uses the committed dependency versions and installs the repository hooks.

```sh
bun install --frozen-lockfile
bun run dev
```

The local site runs on port 3000. Before opening a pull request, run the same checks used for code changes in CI.

```sh
bun run ci
```

If a change affects browser behaviour, install the browsers and run the Playwright suite.

```sh
bun x --no-install playwright install
bun run e2e
```

## Open a pull request

- Use Conventional Commit messages, such as `fix: reject invalid observation dates`.
- Describe the change, its effect on users and the checks you ran. Include screenshots for visible UI changes and document changes to public interfaces.
- Fix lint findings in the code and use the existing Ultracite configuration for formatting.
- For versioned workspace changes, use `bun run changeset` to add a release note and the appropriate patch, minor or major bump. Use `bun run changeset status --verbose` to see pending bumps on main. Review the package plan through the [CI runbook](docs/operations/ci.md) when preparing a release.

## Propose a dataset

Record the publisher, authoritative source, licence and attribution, upstream schema, geography, earliest and latest verified dates, units, refresh cadence and data gaps. Explain who can access each field through the website, API, MCP or downloads. Include permitted fixtures or synthetic test cases for invalid, missing and partial responses. Keep credentials, personal or household records and restricted upstream payloads out of commits, PRs, fixtures and Actions logs.
