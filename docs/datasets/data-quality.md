# Coverage and quality review

22 December 2026 NZDT. The [catalogue](catalogue.md) lists the release size and outer row dates. These bounds can include periods with no observations. The website and API can still serve a historical release during a publisher outage.

| Evidence | Result | Interpretation |
| --- | --- | --- |
| [Warehouse](../transport/data.md) | Five working feeds sampled over two windows. Parking starts 1 April 2022, the others 1 October 2020. The recent window starts 10 December 2026. Each request covers seven days. | No continuous backfill. Only 12 parking days meet the release threshold. The 100-row ArcGIS infringement sample is unsuitable as a replacement. |
| Link and route statistics | HTTP 401 WorkflowNotFound on both historical and recent probes | No travel-time or excess-delay series. Review a documented replacement with the publisher. |
| Hire status and routes | Individual device and trajectory data excluded | Only suppressed city-day trip summaries qualify. |
| [ArcGIS](arcgis.md) | 39 layer or table reviews, including eight beyond the initial 31. Historic tables, duplicated references, limited permissions and unmatched features are identified per source. | The 85 playground points are historical. The newer 88-feature layer lacks confirmed permission. Use the publisher directory to confirm access. |
| [Animal and food](arcgis.md#animal-management-and-food-safety) | Grouped source counts and selected categories | No household geography, individual case histories or business safety rankings. |
| [Documents and official statistics](../evidence/README.md) | Original index entries, selected Stats NZ values and holiday notices | Report links do not establish budget variance. Boundaries and rounding matter. |

Run the relevant adapter tests and compare release digests, unique keys, observed intervals, missing geography and source totals after a refresh. Quarantine unexplained drops, schema changes, new enumeration values or permission changes. Retain the previous reviewed release when a refresh fails. If the previous release itself is unsafe, [withdraw it](publication.md).
