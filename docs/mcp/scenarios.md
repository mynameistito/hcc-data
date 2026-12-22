# MCP scenario checks

For each scenario, inspect the relevant dataset and its schema, then replay the matching calls against the public REST API. Compare the rows, source URL, release version, dates, units and caveats. When a requested date or locality falls outside the published coverage, describe the gap.

| Question | Tool path and evidence check |
| --- | --- |
| Compare playgrounds in Dinsdale and Frankton. | Read both with `get_suburb_profile`, then call `compare_suburbs` with both slugs and no dates. The playground list is undated, so cite the layer vintage. |
| How has recorded CBD foot traffic changed since 2022? | Query `pedestrian-count` over comparable dates and operating counters. Use recorded and expected intervals to check coverage. The default release has selected weeks with gaps, and observations count passages at counters. |
| What were Hamilton’s busiest measured intersections last Friday? | Query `traffic-detectors` from Friday through Saturday using Hamilton dates. Group counts by site and check detector coverage. Treat the results as measured detector activations. |
| How many dog complaints were recorded last financial year? | Query `dog-complaints` between successive 1 July dates and sum `count`. Check the published reporting period and qualify any uncovered dates. |
| Which datasets have stopped updating? | Use `get_data_freshness` or `hccdata://status`. Compare the registered status with the last successful refresh and documented cadence. Where cadence is unknown, give the last reported observation and state the evidence limit. |
| Give me an authorised CSV of monthly cycling counts. | Call `get_download_url` with `{"dataset":"cycling-count","format":"csv","grain":"month"}` and follow the link. The official client test downloads the real CSV from the local REST dispatcher and checks `observedDays`. Review contributing sites and month coverage before comparing counts. |
| How many playgrounds are recorded in Hamilton East? | Query `playgrounds` with `filters: {"suburb":"Hamilton East"}` and `aggregate: "count"`. Cite the layer vintage and geography. |
| Compare actual council expenditure with the published budget. | Search the council evidence catalogue for the financial statements and budget. A numeric comparison needs compatible extracted accounts, matched dates and an agreed accounting scope. |
| Compare three years of pedestrian and traffic trends. | Start with `get_city_overview` for the requested window. Use `compare_datasets` for matched source-specific queries, checking coverage and sensor changes separately. Present gaps alongside observed changes. |

Run the [integration checks](integration.md#verification) to reproduce protocol and REST results locally. The scenario table provides queries and interpretation checks for hosted clients.
