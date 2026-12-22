# MCP tools

Use `search_datasets` or `list_datasets` to identify authorised data, then `get_dataset`, `get_dataset_schema` and `get_dataset_versions` to inspect fields, provenance and coverage. `get_dataset_records` returns one page and a continuation cursor. `query_dataset` returns selected or aggregated rows. `compare_datasets` preserves the result and metadata for each of two to five queries.

| Tool | Inputs and result |
| --- | --- |
| `get_city_overview` | Optional Hamilton `startDate` and exclusive `endDate`. Returns a compact set of published cycling and pedestrian detections and traffic detector activations. Each measure carries its own release and coverage metadata. |
| `get_data_freshness` | Optional dataset ID in `dataset`. Returns authorised source status, last successful refresh, cadence when known, source URL and caveats. One dataset also returns its release metadata. |
| `get_suburb_profile` | A Hamilton locality slug in `suburb`, such as `hamilton-east`. Returns the published locality row and source metadata. |
| `compare_suburbs` | Two to five distinct locality slugs in `suburbs`. Supply both dates or omit both. Defaults to the number of playgrounds in each suburb, which is undated, so omit dates for that default. Specify an approved `dataset` with a suburb field and optionally an additive `measure` to compare another dataset. With no measure it returns a record count. |
| `get_download_url` | Provide `dataset` and optionally `format`. For monthly cycling use `{"dataset":"cycling-count","format":"csv","grain":"month"}`. The CSV groups the released detection records by calendar month and includes observed days and site coverage. |

Dates use the local calendar in `Pacific/Auckland`. For example, read the overview for an available window with `{"startDate":"2026-12-10","endDate":"2026-12-17"}`. Suppressed groups and periods outside the release can leave a null value. Treat null as missing data. Traffic and active-mode totals count detections, and one person or vehicle can contribute more than one detection.

Cite each result's source URL, licence, version, units, observation period and limitations. The monthly CSV covers selected observations in October 2020 and December 2026 in the bundled release. Use `observedDays` and site coverage before comparing those months. A dataset's unknown cadence does not establish that it stopped updating.
