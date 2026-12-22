# ArcGIS catalogue and releases

The catalogue records 31 layers and tables from the project brief and eight additional sources. The [catalogue definitions](../../packages/sources/arcgis-sources.json) preserve publisher item IDs and exact layer numbers. The [observations](../../packages/sources/arcgis-evidence.json) preserve query counts, inspection times, capabilities, source fields and types, data edit timestamps, coordinate systems and terms evidence. Source edit time can reflect a reload. Record coverage is tracked separately on each release.

Public records require an explicit CC BY 4.0 statement on the publisher item and a reviewed row allowlist. Each catalogue entry links to its publisher item, terms evidence and count query. Source field names describe the observed schema. The public field list is derived from approved release rows.

For each source, append `?f=json` to its layer URL for metadata. Append `/query?where=1%3D1&returnCountOnly=true&f=json` for the source count. The scripts use these documented operations and request only the necessary attributes. [ArcGIS Feature Service layer query documentation](https://developers.arcgis.com/rest/services-reference/online/query-feature-service-layer/)

## Refresh

```sh
bun scripts/sources/inspect.ts
bun scripts/sources/build-releases.ts
bun run test packages/sources scripts/sources
```

The inspection script uses one layer metadata, one publisher item and one count query per entry. It compares schema, terms and access to the prior evidence and checks the live service directory for entries outside the reviewed catalogue. Discovery does not enable public access. The release script processes sources sequentially and limits HTTP retries. It reconciles paginated rows to a count, checks unique source object IDs and checks the spatial reference. It fails on missing fields, conflicting reference IDs, malformed responses and incomplete grouped statistics. The release file is written after all builders succeed. Keep the prior release when a check fails, inspect any schema or licence change before rerunning and review coverage changes in the diff. New releases use a deterministic hash of their ordered public rows.

## Map data

The 2022 Council playground layer supplies 85 coordinates. The 2026 successor at layer **17** supplies 88 features on its publisher service and carries no explicit reuse terms. Confirm current playground access against the Council's directory. [2022 ArcGIS item](https://www.arcgis.com/home/item.html?id=f518a92384b1438eb848f839ca4262bd) · [2026 ArcGIS item](https://www.arcgis.com/home/item.html?id=b696355b71bb40dd984935fd1979f323) · [Council playground directory](https://hamilton.govt.nz/community-spaces/playgrounds)

Facility snapshots cover 42 community facilities from 2022 and 10 swimming facilities from 2023. The release excludes visitor numbers with undocumented periods. The parks snapshot contains 344 reserve parcels and uses representative points. It selects the 2022 reserve layer only, because the older `council_HCC_Reserves` has the same count and potentially overlapping coverage. Path and lane markers represent segments. Length metres come directly from the source fields. Report lane kilometres as lane distance. [Community facilities](https://www.arcgis.com/home/item.html?id=a29be568f5484f71af2b9389f5318281) · [Swimming facilities](https://www.arcgis.com/home/item.html?id=d4755612854748c3aff2ffc3fbe3a4a0) · [Reserves](https://www.arcgis.com/home/item.html?id=0d9e32f932b445adb28182343e17ca73)

Suburb labels use the primary LINZ layer clipped against the Stats NZ January 2026 Hamilton City territorial authority boundary. The public locality ID comes from LINZ. The generation script checks EPSG:4326 for map coordinates and EPSG:2193 for hectares. It clips and merges duplicate coverage before calculating reserve area within each locality. Forty-five localities intersect Hamilton City. Locality names cover addressing geographies. The release has no population denominator for the clipped extent. [LINZ dataset and attribution](https://data.linz.govt.nz/layer/113764-nz-suburbs-and-localities/) · [Stats NZ boundary item](https://www.arcgis.com/home/item.html?id=b7f8726da7f6467a9cb42221b0013938)

At this snapshot, one playground point, five reserve representative points, seven pedestrian counters, eight signal site records, 16 off-road path segments, seven cycle lane segments and 173 site-year traffic observations have blank suburb assignments. Five pedestrian counters and six signal sites also have blank coordinates. Unmatched, out-of-city and ambiguous points retain a blank suburb. The representative point for a parcel or segment may differ from the location indicated by its public name. Counter and signal references collapse identical records under the publisher's ID and stop on conflicting reviewed attributes.

Annual average daily traffic is available at published site and direction granularity. The 765 source features produce 6,262 positive observations from 2000 to 2023. The Council describes most counts as seven-day samples seasonally adjusted using continuous sites. Missing cells represent gaps. Observe the same site and direction across time. Opposite-direction and bidirectional counts can overlap. [Hamilton City Traffic Counts](https://www.arcgis.com/home/item.html?id=7998d0a7b88e4d8699beb231d1b7a79d)

The parking kiosk and tariff layers, streetlight, zoning, flood hazard, dog park, tree and 2026 playground layers remain in the catalogue with publisher links. Reuse terms still require review. The flood hazard layer represents modelled scenarios and Council emergency channels provide current warnings. The parking infringement ArcGIS layer contains 100 records. It remains a restricted catalogue reference and has no individual record release.

## Animal management and food safety

The queries request server-side statistics and distinct counts. Public results contain only aggregate counts, an annual date or a broad published label. They omit counts below 10, undated cells and incomplete calendar years. The pipeline requests no account, complaint, dog, premises or verification identifiers in returned records. Registration and account identifiers occur only in server-side count expressions. [Council animal education and control open data](https://hamilton.govt.nz/your-city/data-and-statistics/understanding-our-city/animal-education-and-control-open-data)

| Release | Counting rule |
| --- | --- |
| Dog complaints | Rows by `Dog_Complaint_Year`. This Council field differs from the year of `Reported_Date` for some records. |
| Dog registrations | Distinct `Dog_Number` with flag `Y` and a registration interval covering 30 June. The series begins in 2000. |
| Dog impoundings | Rows by year of `Impounded_Date`. |
| Dog infringements | Rows by year of `Date_Issued`. |
| Dog classifications | Classification events by year of `Lodged_Date`. |
| Food premises | Active-status accounts by `Premise_Type`. Source row counts match the distinct active account count. |
| Food registrations | Registration rows by year of `Registration_Date`. |
| Food verifications | Records with a completed date, grouped by completion year and published action description. Action descriptions include administration and audits. |

ArcGIS groups event dates using its UTC date field reference. Annual dates label buckets rather than precise occurrences. A count of complaints reflects alleged incidents reported to Council. A completion count measures tasks, including administration and follow-up. Public rows omit case identifiers, geographic breakdowns, management decisions, inspection outcomes and premises rankings. The verification source contains 26,936 actions with a non-null premises account value and 3,316 distinct account values. These counts show one account value can have several actions. Completeness of matches to premises, elapsed measures, compliance semantics and registration follow-ups need further publisher validation. The registration and verification releases provide independent citywide series. [Dog Complaint schema](https://www.arcgis.com/home/item.html?id=5556de7b1d6d43ac8222fd5ca2b16be3) · [Food Premise Verification schema](https://www.arcgis.com/home/item.html?id=a570cb2be81c4c3a9f058d14eb045b0e)

## Publisher attribution

Attribute individual exports using their dataset attribution. Hamilton City Council's warehouse item terms request this notice for derivative data.

> This work is derived entirely or in part from Hamilton City Council data; the provided information may be updated at any time, and may at times be out of date, inaccurate, and/or incomplete.

Hamilton locality joins and area summaries also use Land Information New Zealand and Stats NZ data under CC BY 4.0. [Licence text](https://creativecommons.org/licenses/by/4.0/)
