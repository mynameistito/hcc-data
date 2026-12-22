# Transport data

Hamilton City Council publishes these datasets through Waikato Open Data. HCC-Data transforms the observations for local reporting and preserves source links on each registry entry. The release covers two deliberately selected windows. The gap between those windows is outside the import scope.

| Dataset | Historical request, end inclusive | Recent request, end inclusive | Observation unit |
| --- | --- | --- | --- |
| Parking | 1–7 April 2022 | 10–16 December 2026 | Parking notices per city day |
| Parking by street, suburb or offence | 1–7 April 2022 | 10–16 December 2026 | Notices per label per seven-day window |
| Pedestrian counts | 1–7 October 2020 | 10–16 December 2026 | Detections per counter day |
| Cycling counts | 1–7 October 2020 | 10–16 December 2026 | Detections per counter day |
| Traffic signal detectors | 1–7 October 2020 | 10–16 December 2026 | Selected detector activations per signal site day |
| Hire-device trips | 1–7 October 2020 | 10–16 December 2026 | Hire trips starting per city day |

Dates identify Auckland wall-clock calendar days. The warehouse checks confirmed exclusive `End_Date` for the five imported sources. The parking breakdown date identifies the start of the window and `periodEndExclusive` its exclusive end. The date filter on a ranking selects whole windows. Release start and end describe emitted row dates.

The ArcGIS item metadata for all nine documented endpoints declared [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The publisher requests attribution and identification of derivative work. When distributing these aggregates, use the release source and licence links and credit Hamilton City Council. This work is derived entirely or in part from Hamilton City Council data. The information can be updated and can be out of date, inaccurate or incomplete. HCC-Data is an independent community project.

## Source decisions

| Registry ID | Publisher item | Decision |
| --- | --- | --- |
| `parking` and three breakdowns | [Infringement](https://www.arcgis.com/home/item.html?id=4600eb7ef8434183ab9020a2f487dd36) | The warehouse supplied 314 historical and 464 recent records including Traffic. Keep Parking by publisher category and validate locally. |
| `pedestrian-count` | [Pedestrian Count](https://www.arcgis.com/home/item.html?id=1ab4324a65bd41c2b037ddd625471d93) | 140,647 historical observations across two pages and 11,212 recent observations. Join the [counter reference](https://www.arcgis.com/home/item.html?id=2e3b118698404ae9a93562d716769760). |
| `cycling-count` | [Cycling Count](https://www.arcgis.com/home/item.html?id=9ff64b7dd9f2474684fc0bbf9cd42c13) | 13,104 historical and 20,740 recent observations. Join the [counter reference](https://www.arcgis.com/home/item.html?id=8b1e74221748441c81921821d19e27c7). |
| `traffic-detectors` | [Traffic Signal Detector Count](https://www.arcgis.com/home/item.html?id=363fa953fc014ea393b2d5b01ec1710f) | Join the [detector inventory](https://www.arcgis.com/home/item.html?id=043184ef18ec420eb7bfe4f42a23f1dc) and [signal site inventory](https://www.arcgis.com/home/item.html?id=f70d27d6c76f4182a9a2dd4bf4f9f0a3). |
| `traffic-links` | [Traffic Link Stats](https://www.arcgis.com/home/item.html?id=3898176194c643cbbc44df75cbe72fed) | Historical 2 June 2021 and recent 10 December 2026 warehouse requests each returned HTTP 401 `WorkflowNotFound`. |
| `traffic-routes` | [Traffic Route Stats](https://www.arcgis.com/home/item.html?id=bfb1096c9e274a90b4c7ac73a87537d5) | Same result for independent historical and recent requests. |
| `hire-trips` | [HireDevice Trip](https://www.arcgis.com/home/item.html?id=a89fa6e2b7304613a2599bf0671994c1) | 4,054 historical and 9,055 recent trip observations. Aggregate within the ingestion process. |
| `hire-routes` | [HireDevice Route](https://www.arcgis.com/home/item.html?id=6c183f7c9bb247f0804e69599d84021e) | Metadata reviewed. Ingestion and release withheld because these points reconstruct individual trajectories. |
| `hire-status` | [HireDevice Status Change](https://www.arcgis.com/home/item.html?id=31a78346add6458097dd0a78b55e4db2) | Metadata reviewed. Ingestion and release withheld because events include individual devices, precise locations and times. |

A successful response shows that a documented endpoint served records for its requested window. It does not establish publication cadence or an exhaustive source history. Travel time charts require a working route or link observation feed and stable join metadata. Link delay compares observed and free-flow travel time. Route excess delay also incorporates recurring peaks. Use the separate annual traffic dataset for the Council's seasonally adjusted survey estimates. [Traffic count methodology](https://hamilton.govt.nz/your-city/data-and-statistics/understanding-our-city/traffic-volumes/)

## Coverage and calculations

- Parking amounts sum the original infringement fee in integer cents. The overall mean divides total fees by total notices. Issuance depends on enforcement activity. The source reuses infringement type 14 for both Parking and Traffic. The release uses `Offence_Category` to classify notices and verified `P` and `Q` prefixes in the authority description for offence rankings.
- Parking geography uses street and suburb labels rather than ticket coordinates. Rankings accept simple broad location names and suppress groups of fewer than 10 notices per window. If a remaining group of one to nine notices could be inferred from the period total, withhold the smallest otherwise publishable group too. Daily city counts smaller than ten are omitted. Tow counts require at least ten notices in both the towed and untowed groups.
- Pedestrian and cycling rows count passages. Each counter can cover a different direction or part of the same location. `intervals` counts distinct recorded slots. `expectedIntervals` reflects known reference cadence and the local day's length. Ambiguous or absent reference IDs retain the detection counts and omit coordinates and cadence. Treat current reference names, cadence and coordinates as descriptive metadata for the historical period. [CBD pedestrian volumes](https://hamilton.govt.nz/your-city/data-and-statistics/understanding-our-city/cbd-pedestrian-volumes)
- Detector rows include the set labelled active and limit-line by the reference snapshot, joined by site and detector number. The denominator is the selected detector count multiplied by the possible number of 15-minute intervals. Missing measurements and negative sentinels reduce reported coverage. Sites with conflicting reference descriptions are omitted. Combined detector activations may count the same vehicle at several sites. These measurements cannot establish citywide traffic or congestion without independent travel-time data.
- Compare periods over the same counters or intersections and the same number of days. The package comparison uses only series with actual and expected interval counts matching on every requested date. Periods with different day-of-week compositions can still reflect calendar effects. Missing rows remain gaps. Separate hardware directions require reliable directional reference metadata.
- Hire trips are grouped by start date and deduplicated by trip ID in memory. `distanceKm` and `meanDistanceKm` convert metres, and `medianDurationMinutes` converts the median of source durations in seconds. A release row requires at least ten trips. Daily medians cannot recover an overall median. The inspected warehouse response omits vehicle-type and operator fields. The Council described its 2023 dashboard as Lime-only. [Cycling and micromobility volumes](https://hamilton.govt.nz/your-city/data-and-statistics/understanding-our-city/cycling-and-micromobility-volumes)

## Local rebuild

Run `bun scripts/transport/build.ts` from the repository root. Pass one or more reviewed IDs to rebuild just those snapshots. `--refresh` revisits both windows and `--refresh-recent` revisits the recent overlapping window. With neither flag, the builder resumes from validated aggregate partitions in the ignored `.cache/transport-v1/` directory. Use a new cache namespace when the aggregation or source contract changes.

The Effect service serialises warehouse requests with a pacing interval and enforces a maximum of six pages per partition. It validates the publisher table, page number, page size, page count and a partially filled final page. Timeouts, transient HTTP failures and throttling allow up to two retries. The delay honours `Retry-After` within the run's wait budget. The process cancels pending fetches when interrupted. A failed partition prevents replacement of that dataset file. Complete data files replace the prior output by rename. Restoring the previous bundled file restores the prior public snapshot. Checkpoints and committed release JSON contain aggregates only. The build does not schedule remote jobs.

The first default build uses official live upstream responses and cannot guarantee the same observations if the publisher corrects them. Cache-only rebuilds reproduce the recorded outputs. Before promotion compare observation counts, date coverage, field types and changes to cadence or reference joins. The checked-in dates describe the reviewed snapshot. Advance the dated windows and release date together when preparing a new release.

Unresolved items include licensed parking-zone and kiosk geometry, site metadata effective dates, comprehensive historical backfills, hourly profiles, observed holiday comparisons, geography for hire flows, vehicle make and type rankings, travel-time feeds and direction-specific volumes. Geographic releases for paths and annual count sites are covered by the separate source registry.

## Manual cycling refresh

The private ingestion worker registers `cycling-count` at revision `reviewed-2026-12-22`. The operator can stage it using the authenticated operations workflow. A full job fetches both reviewed windows. A refresh job reuses a verified historical checkpoint from an earlier promoted release when available and refetches the recent window for publisher corrections. The queue stages aggregates only. Review a ready candidate before using the explicit promotion action. No polling interval or automatic promotion is configured. [Operations workflow](../operations/backfill.md)

The live adapter reads the publisher's original interval fields and retains only the existing daily public schema. It uses the bundled, reviewed counter names, cadence and coordinates. The adapter bounds each HTTP response to 8 MiB and quarantines a new counter or any window with fewer than 80% of the baseline counter rows or observation intervals on a day. Temporary outages can reduce interval coverage without implying zero activity. Every candidate must preserve the two reviewed date windows and pass the private ingestion release checks. On 22 December 2026 both live windows passed locally with 420 rows and 15,242 detections. Update the source revision, window definitions and reference review together before extending coverage.
