# Council evidence and Hamilton statistics

Reviewed 22 December 2026 NZDT. The [evidence package](../../packages/evidence/index.ts) exports typed datasets and one bundled release per dataset. Its release identifies the day the selection was reviewed. The observation date, reporting period and publication date have separate meanings.

| Dataset | Included evidence | Scope |
| --- | --- | --- |
| `council-evidence` | Annual reports and financial statements, annual and long-term plans, procurement and a GETS award example, attendance, remuneration, minutes and agendas, released resolutions, official information, consultation and projects | Reviewed document links |
| `economy-evidence` | Council economic reports and dashboards | Reviewed links with mixed upstream publishers |
| `housing-evidence` | Housing and Business Assessment and national housing dashboard guidance | Reviewed links covering development and affordability |
| `environment-evidence` | Climate statement, air quality baseline study and regional monitoring | Council operations, citywide inventories, selected sites and Waikato regional monitoring |
| `waste-evidence` | Official lookup and sorting guidance, waste plan, service performance and 2026/27 festive notice | Reviewed links |
| `population-estimates` | Estimated resident population of 193,000 at 30 June 2026 | Hamilton City TA 016, provisional |
| `census-population` | Usually resident counts for the 2013, 2018 and 2023 Censuses | TA 016 on 2023 boundaries |
| `business-locations` | 17,868 in February 2026 | TA 016, economically significant enterprises' locations, provisional |
| `private-dwellings` | Occupied, unoccupied, under construction and all private dwellings at the 2018 and 2023 Censuses | TA 016, publisher-rounded counts |
| `waste-holiday-changes` | Two confirmed changes for the 2026/27 festive period | Eligible Hamilton collection service |

`searchEvidence(query, category?)` matches all query terms as case- and macron-insensitive word prefixes across the indexed metadata. An empty query lists links, optionally within one category. Each entry includes its publisher, source URL, geography, topic and review day, with null dates where a link leads to a changing index or a publication date could not be confirmed. Document release date bounds are null. For council subroutes, use a search term such as `attendance`, `spending`, `procurement`, `remuneration`, `decisions` or `official information`.

The document rows contain original catalogue descriptions, simple reference metadata and links. Council PDFs, dashboards and original text stay with their publishers. The holiday release records the dates and set-out time from the notice. Follow the source terms when reusing a linked work. The Waikato Regional Council environmental terms generally require prior written consent for republishing environmental data. [HCC site terms](https://hamilton.govt.nz/terms-of-use/) · [Waikato Regional Council environmental data terms](https://subsite.waikatoregion.govt.nz/services/maps/terms-of-use/)

Stats NZ observations were manually transcribed from the Hamilton City quick statistics and dwelling occupancy table. We used the updated place summary for the 2026 quick statistics. Hamilton urban area is a different geography. Stats NZ's October population release discusses both areas, and its urban-area population of 193,300 uses different boundaries. February observations use the first day of the month as an ISO date key for the reference month. The dwelling rows use census night and preserve the publisher's aggregate and component counts even when rounding makes them differ. Compare the same occupancy class across years or use the published total when reporting all dwelling stock. [Hamilton City place summary](https://tools.summaries.stats.govt.nz/places/ta/hamilton-city) · [Summary update notes](https://www.stats.govt.nz/tools/place-and-ethnic-group-summaries/) · [Subnational population release](https://www.stats.govt.nz/information-releases/subnational-population-estimates-at-30-june-2026/) · [Business demography release](https://www.stats.govt.nz/information-releases/new-zealand-business-demography-statistics-at-february-2026/) · [Census dates](https://www.stats.govt.nz/topics/census/)

The Census population series comes directly from Table 2, row 36 of the 2023 Census counts workbook. This series supports comparing Census counts across the three Census years. Use a separate series for estimated resident population. [2023 Census counts release](https://www.stats.govt.nz/information-releases/2023-census-population-counts-by-ethnic-group-age-and-maori-descent-and-dwelling-counts/)

This work is based on/includes Stats NZ’s data which are licensed by Stats NZ for reuse under the Creative Commons Attribution 4.0 International licence. [Stats NZ copyright](https://www.stats.govt.nz/about-us/copyright/)

## Integration

Core imports `datasets` and `releases` from the package entry. The council, economy, housing, environment and waste evidence datasets use the shared explorer's ordinary row contract. The web council subroutes can use `searchEvidence` with the `council` category and the relevant topic, and keep document links distinct from numeric measures. The [waste audit](bin-day.md) documents the collection lookup links and calendar helpers for the waste routes.

## Review queue

| Source | Evidence required before adding rows |
| --- | --- |
| Council financial statements and plans | Confirm numeric redistribution rights. Extract actual, restated, budget and forecast columns independently. Record financial year, publication date, PDF page, source units and method. Reconcile totals to the matching statement and preserve audit qualifications and Council entity scope. |
| GETS and Council procurement | Confirm award notice coverage and reuse. A GETS award is evidence of an awarded tender. Payment records and contract amendments require separate coverage. |
| Attendance, meetings and official information | Verify meeting identifiers, corrected minutes, membership dates, eligibility, release dates and redactions. Check lawful reuse and avoid collecting unnecessary personal information. |
| Housing, employment, transport and population | Verify matching geographic definitions, vintage and table identifiers for Stats NZ building consents, employment, main means of travel and population series. Confirm the source and licence for LINZ housing-sales inputs and any HCC or Infometrics-derived numbers. Use the ministry dashboard and Council monitoring links for discovery. |
| Air, water and climate | Confirm item-specific permissions and compare only consistent methods, site coverage and emissions scopes. Verify the effect of the July 2026 water services transfer on operational emissions comparability. |
| Council waste performance | Confirm rights and qualify the population and activity covered by each measure. Annual report kerbside and Council-run facility numbers cover different streams. Use the notice date and Council lookup to verify holiday changes before a release update. |

To refresh, revisit each original link and its reuse terms, record what changed, verify values and their dimensions, then rebuild the relevant immutable release and run the evidence tests. Dashboard-derived and PDF figures in the review queue are currently represented by links.
