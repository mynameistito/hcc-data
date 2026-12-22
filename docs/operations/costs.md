# Cloudflare usage and cost forecast

Pricing and limits checked on 22 December 2026. The calculator uses public Workers Paid Standard rates for one 30-day cycle. The scenario inputs are planning assumptions. Replace them with measured billable usage before approving recurring spend or a historical backfill.

## Run the calculator

```sh
bun scripts/costs/index.ts
bun scripts/costs/index.ts --visitors 1000000 --mcp high --json
bun scripts/costs/index.ts --visitors 1000000 --mcp high --cache-hit 0 --rows-per-miss 10000
bun scripts/costs/index.ts --visitors 1000000 --mcp high --r2-rate 2027-new-rate --gst 0.15
bun run test scripts/costs/pricing.test.ts
```

The JSON output shows the per-meter project and account usage, allowance, billable units, rate, overage and remaining headroom. Use `--shared` with a JSON file of other projects' usage, such as `{"workerRequests":9000000,"workerCpuMs":29000000,"r2StandardGbMonths":8}`. Omitted shared meters default to zero. Use `--project` to replace individual steady-state meters with measurements for HCC-Data, and use `--backfill` to supply the additional usage expected from the proposed job. That file replaces the default backfill profile in full. Supply `{}` to model steady state only. Pick the relevant tier when overriding project usage because the same replacement values apply to every selected row. Per-scenario activity counts still describe the workload assumptions. Meter names are listed in the JSON output.

USD is the billing currency. `--usd-to-nzd` defaults to an illustrative 1.75 NZD per USD. The calculator displays NZD at that rate and applies `--gst` as a fraction if applicable. The default output excludes GST. Inland Revenue lists 15% as the standard GST rate. Confirm invoice tax, actual FX and account terms before using the estimate for a commitment. [Inland Revenue GST guidance](https://www.ird.govt.nz/gst/what-gst-is)

## Steady-state model

| Driver | Per-cycle assumptions |
| --- | --- |
| Web traffic | 6 Worker requests and 12 direct Static Assets requests per visitor. For eligible dynamic responses use the in-Worker Cache API at 90% hits. Both hits and misses invoke the Worker. Model 0.5 ms CPU per hit and 5 ms per miss. Model 120 D1 rows scanned and 2 R2 Class B operations per miss. |
| MCP | Low, moderate and high use 0.1, 2 and 20 tool calls per visitor respectively. Each represents one uncached billable request with 12 ms CPU, 300 D1 rows scanned and 1 R2 Class B operation. The traffic ratio expresses demand independently of whether callers visited the site. CPU includes internal read dispatch. |
| Routine sync | 72 counted schedules a day at 15 ms each, 10 queue messages per schedule. Each 2,048-byte message has a write, read and delete plus 2% retry reads. Effective consumer batches of 20 cost 30 ms each. Each message causes 200 D1 reads, 150 D1 writes, two R2 Class A and one Class B operation. |
| Coordination | 2 Durable Object calls and 20 ms billable wall time per call per scheduled run, at 0.128 GB of billed allocation. Each run has 5 SQLite rows read and 2 written. No open socket workload. |
| Workflows | One invocation a day at 30 ms CPU and 12 billable steps. Requests and CPU use the Workers meters. The baseline models a small amount of persisted Workflow state. |
| Telemetry | Average 2,100 bytes of combined persisted events per sampled request equivalent, 5% sampling, 7-day default retention. Ingested GB = requests × sample rate × bytes per sample / 1 billion. Estimated GB-month = ingested GB × 7 / 30. Replace with measured ingestion and storage for bursts, error-event sampling or carried-over logs. |
| Storage and resources | D1 3 GB-month in one database, R2 Standard 25 GB-month across 2 buckets, 2 queues, Durable Objects 0.05 SQLite GB-month, Workflows 0.02 GB-month. Stage and previous release storage must be counted when retained. Default Access assumes Free with at most 50 users across the account. |

Static asset requests that bypass Worker execution are unmetered. For Workers Caching, hits can skip CPU and all requests to the configured Worker can become billable, including static assets and service bindings. Change the Worker meters with `--project` when using different routing. Cache API entries are local to a data centre. Test different regions before extrapolating the hit rate. Requests served by public CDN rules outside a Worker may have different invocation behaviour. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Workers Caching pricing](https://developers.cloudflare.com/workers/cache/) · [Cache API behaviour](https://developers.cloudflare.com/workers/reference/how-the-cache-works/)

## Meters and rate cards

The marginal project overage is the account bill with project usage less the account bill for the supplied shared baseline. For a linear meter the account overage is `max(0, usage − allowance) / unit × price`. For R2 storage, retrieval and operation units, and Durable Object compute units, round account billable units up before multiplying by price. Budget availability also depends on hard and daily quotas. In the default, HCC-Data pays the US$5 Workers subscription. `--shared-workers-plan` assigns the base fee to the already-funded account. Account totals include that subscription in either case and include the project-only `--other-usd` amount. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [R2 unit rounding](https://developers.cloudflare.com/r2/pricing/) · [Durable Objects compute billing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

| Product | Included and overage on public PAYG |
| --- | --- |
| Workers and Workflows compute | 10 million requests and 30 million CPU-ms. Overage US$0.30 per million requests and US$0.02 per million CPU-ms. Scheduled runs and queue-consumer invocations use these meters. [Workers](https://developers.cloudflare.com/workers/platform/pricing/) · [Queue consumers](https://developers.cloudflare.com/queues/configuration/consumer-concurrency/) · [Workflows](https://developers.cloudflare.com/workflows/reference/pricing/) |
| D1 | 25 billion rows read, 50 million rows written, 5 GB-month and 100,000 databases. Overage US$0.001 per million reads, US$1 per million writes, US$0.75 per GB-month and US$0.10 per additional database. Count scanned rows and index writes. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| R2 Standard | 10 GB-month, 1 million Class A and 10 million Class B included. Overage US$0.015 per GB-month under the December rate, US$4.50 per million Class A and US$0.36 per million Class B. Select `2027-new-rate` for the US$0.0185 rate on new or resumed PAYG subscriptions from 1 January 2027 and on existing PAYG subscriptions from 15 March 2027. Use actual invoicing data for a cycle straddling the rate transition. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| R2 Infrequent Access and resource count | US$0.01 per GB-month, US$9 per million Class A, US$0.90 per million Class B and US$0.01 per GB retrieved, with no included IA usage. Include 30-day minimum retention charges in the input storage figure. R2 Internet egress is free. The shared 100,000-bucket allowance has US$0.10 monthly overage per bucket. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Queues | 1 million operations and 10,000 queues included. Overage US$0.40 per million operations and US$0.10 per extra queue per month. An action takes `ceil((payload bytes + metadata bytes) / 64,000)` operations. Include consumer retries, failures, DLQ writes and replays using their observed actions. [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) |
| SQLite Durable Objects | Compute includes 1 million requests and 400,000 GB-seconds. Extra whole millions cost US$0.15 and US$12.50 respectively. SQLite has its own allowance of 25 billion rows read, 50 million rows written and 5 GB-month. Extra units cost US$0.001 per million rows read, US$1 per million rows written and US$0.20 per GB-month. Use billable active wall time, including non-hibernatable idle time. [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Workflows state and steps | 1 GB-month and 500,000 steps included. Overage US$0.20 per GB-month and US$0.80 per 100,000 steps. Use billing step totals that exclude retries and rollback handlers. [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/) |
| Observability | Standard logs and traces share 50 GB ingestion and 10 GB-month storage. Overage US$0.25 per GB and US$0.10 per GB-month. This pricing took effect from 1 December 2026 for non-contract plans. Queries on these datasets carry no separate modelled cost. [Observability pricing](https://developers.cloudflare.com/observability/pricing/) |
| Additional services | Model all seats in `paidAccessSeats` when using the US$7 per user PAYG Access plan. Use `--other-usd` for explicitly priced extras such as domain renewals, basemap services, WAF, Logpush or other vendor fees. These are zero by default as usage or invoices have yet to be established. Track GitHub Actions separately at 606 estimated Linux runner minutes per month, or 766 with an active merge queue. [Cloudflare Zero Trust plans](https://www.cloudflare.com/plans/zero-trust-services/) · [CI runner estimate](ci.md#runner-minutes) |

## Reproduced scenarios

The following are monthly estimates before GST using the default R2 rate, illustrative FX and no shared-account consumption. Each cell gives steady spend followed by total spend in a month with the representative one-off backfill.

| Monthly visitors | Low MCP, NZD | Moderate MCP, NZD |  High MCP, NZD |
| ---------------: | -----------: | ----------------: | -------------: |
|            1,000 | 9.14 / 82.75 |      9.14 / 82.75 |   9.14 / 82.75 |
|           10,000 | 9.14 / 82.75 |      9.14 / 82.75 |   9.14 / 82.75 |
|          100,000 | 9.14 / 82.75 |      9.14 / 82.75 |   9.14 / 82.84 |
|        1,000,000 | 9.14 / 82.75 |      9.14 / 83.02 | 32.66 / 107.20 |

The backfill scenario adds 800,000 4,096-byte messages with 80,000 retry reads, 44,000 consumer invocations and 500 Workflow invocations. The month includes 8 million additional CPU-ms, 600 million D1 reads, 85 million D1 writes, 160 additional R2 Standard GB-month, 2 additional D1 GB-month, 600,000 additional steps, plus the other quantities in `historicalBackfill`. Backfill uses the same account allowances as steady usage. D1 writes dominate the extra cost. Keep retained data in the next cycle's steady-state inputs and enter the imported storage's actual prorated GB-month. Queue retries, R2 usage, regional cache hit rate and index maintenance can move costs appreciably.

At 1 million visitors and high MCP demand the estimate includes about 26 million billed Worker requests, 246 million CPU-ms, 6.08 billion D1 rows read and 21.22 million R2 Class B operations. The cold-cache stress case with 10,000 scanned rows per dynamic request raises steady-state spend to NZ$112.20 and the backfill month to NZ$187.79. The high-demand case at the future R2 rate and 15% GST estimates NZ$37.66 steady and NZ$124.51 in the backfill month. Shared baseline utilisation makes the high-case allowance smaller. Record measured usage from existing projects before provisioning any shared resources.

## Capacity, budgets and verification

| Product | Verified capacity relevant to launch |
| --- | --- |
| Workers and assets | Free has 100,000 requests per UTC day and 10 ms CPU per HTTP invocation. Paid HTTP defaults to 30 seconds CPU, configurable up to 5 minutes. The runtime has 128 MB per isolate and allows six simultaneous outgoing connections waiting for headers per invocation. Assets have a 25 MiB per-file ceiling and a 100,000-file Paid ceiling per version. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) |
| D1 | Paid 10 GB per database, 30 s max query duration and 100 bound parameters per statement. Free has 500 MB per database, 5 million reads and 100,000 writes per UTC day. Size queries to the expected results, account for single-database contention and verify indexed plans. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| R2 and Queues | R2 has a 5 TiB object ceiling and default account transfer limits of 100 Gbps in each direction. Queue messages are limited to 128 KB, batches to 100 messages with a 256 KB `sendBatch` limit, and paid retention defaults to 4 days and can reach 14. Use small pointers and separate durable payloads. [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) · [Queues limits](https://developers.cloudflare.com/queues/platform/limits/) · [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) |
| Durable Objects and Workflows | SQLite storage has a 10 GB Paid ceiling per object, and a single object has a soft 1,000 requests/s ceiling. Workflows default to 10,000 steps per Paid instance, 1 MiB per incoming payload and non-stream step result, and 1 GB total persisted state per Paid instance. [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Workflow limits](https://developers.cloudflare.com/workflows/reference/limits/) |

Use smaller application budgets than service ceilings. Agree with the platform owner on per-route CPU, body and response size, result rows, date windows, compare count, concurrency and quotas. Centralise REST and MCP limits so one request cannot fan out over several unconstrained reads. Use precomputed indexed summaries, partitioned downloads and lazy maps and charts. Use conditional requests and versioned assets. Reserve public Worker routes for reads of approved data and keep upstream calls in bounded periodic jobs.

Use the illustrative NZ$50 project budget as a planning input pending approval. Configure notifications at 50%, 80% and 100% of the agreed forecast, review every backfill before launch, and pause new work when the budget, row-scan rate, retries or queue age exceeds the authorised envelope. Configure separate product alerts when the account supports them. Account-wide Workers and Durable Objects spending limits affect other services on that account, have metering delays and cover only some charges. Obtain an explicit decision before enabling any account-wide stop and verify alerts with an authorised test. [Cloudflare spending controls](https://developers.cloudflare.com/billing/manage/spend-management/)

## Local API baseline

Measured on 22 December 2026 using Bun 1.5.0 on Windows. Each case used 10 warm-up requests and 30 consecutive timed calls to the in-process `handleApi` entry over the bundled parking release. Timings cover request handling through consumption of the whole response body. Percentiles use the nearest ranked sample. These timings cover the in-process application path. Edge cache behaviour, network latency and D1 scans require separate measurements.

| Request | Status | Body bytes | p50 ms | p95 ms |
| --- | --: | --: | --: | --: |
| `/api/v1/datasets/parking/records?limit=50` | 200 | 2,382 | 0.40 | 3.23 |
| Same request with matching `If-None-Match` | 304 | 0 | 0.45 | 1.25 |
| `/api/v1/parking/summary?startDate=2022-04-01&endDate=2022-04-30` | 200 | 1,118 | 0.52 | 1.77 |

To repeat, import `handleApi` from `apps/api/index.ts` in Bun and construct fresh local `Request` objects with these paths in the listed order. Fetch the first path once for its ETag before the warm-up. Time `await handleApi(request)` and `await response.arrayBuffer()` together using `performance.now()`, confirm the statuses, discard the first ten samples of each case and sort the remaining 30. Read one-based samples 15 and 29 for p50 and p95. The current conditional path recomputes the ETag before returning so the 304 primarily saves transfer bytes.

Reconcile the first full billing cycle with dashboard usage and the invoice. Collect cache outcome counters by route and area, Worker CPU p50/p95, D1 `meta.rows_read` and `meta.rows_written`, R2 Class A/B, queue operations and latency, Durable Object wall time, Workflow steps and telemetry GB. Benchmark an indexed representative dataset query, cache hit/miss, MCP dispatch and bounded export against the same approved release in local or authorised staging. Record release size, workload mix, request rate, cache state, response bytes, error and throttling rates and p50/p95 latency. Repeat with a cold cache and a simulated upstream outage. Pause and resume a synthetic backfill, verify idempotent writes and restore the prior approved release. Deployment measurements, live budget settings and recovery exercises are pending integration.
