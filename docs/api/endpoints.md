# Public v1 contract

The [Effect HTTP API declarations](../../apps/api/spec.ts) generate `/openapi.json`. All routes are anonymous reads. GET catalogue, search, status and source routes include sources without public readings. Publication checks precede records, statistics and downloads. GET map layers lists approved coordinate data. A suburb slug is derived from the locality name and should be paired with its stable source identifier.

POST query accepts a single dataset, equality filters, selected fields or up to three grouping columns, an aggregation, sort order and a page limit from 1 to 500. Count counts matching rows. Sum a count field for detections or notices. Only aggregate compatible measures and periods. POST compare accepts two to five independent queries and returns each envelope separately. There are no joins or arbitrary expressions. The API rejects unknown fields, invalid dates and intervals longer than 3,660 days. Body limit is 16 KiB and response limit 4 MiB.

Expect 400 for invalid input, 403 for denied exports, 404 for unknown sources, 405 for unsupported methods, 413 for size, 422 for unavailable data and 429 for quota. Quote the X-Request-ID when reporting failures. The isolate-local REST budget is 180 requests per minute per connecting IP. MCP has a separate 60-request ceiling and its internal reads also consume REST capacity. This is best-effort admission control. Configure edge limits before opening the service to public traffic.

Use If-None-Match with GET. Validators describe the response representation. Cache only public successful GETs, keyed on the complete URL including the query. POST and errors use no-store. The release may change without an API version change. Breaking field or range changes require a new API major and a documented migration period before retiring v1.

For cycling detections use `/api/v1/datasets/cycling-count/downloads?format=csv&grain=month`. Each month reports the sum on released dates, the number of distinct observed days and counters, the release and attribution. Other CSV and JSON exports retain the original release grain. Restart pagination if the release version changes.
