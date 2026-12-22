import type { Row } from "../core/types.ts";
import { hamilton, reviewedOn, snapshot } from "./snapshot.ts";

const statsSource =
  "https://tools.summaries.stats.govt.nz/places/ta/hamilton-city";

const censusRelease =
  "https://www.stats.govt.nz/information-releases/2023-census-population-counts-by-ethnic-group-age-and-maori-descent-and-dwelling-counts/";

const censusWorkbook =
  "https://www.stats.govt.nz/assets/Uploads/2023-Census-population-counts-by-ethnic-group-age-and-Maori-descent-and-dwelling-counts/Downloads/2023-Census-national-and-subnational-usually-resident-population-counts-and-dwelling-counts.xlsx";

const statsAttribution =
  "This work is based on/includes Stats NZ’s data which are licensed by Stats NZ for reuse under the Creative Commons Attribution 4.0 International licence.";

const statsMetadata = {
  publisher: "Stats NZ",
  sourceUrl: statsSource,
  endpoint: statsSource,
  type: "statistical-snapshot",
  licence: "CC BY 4.0",
  licenceUrl: "https://www.stats.govt.nz/about-us/copyright/",
  licenceEvidence:
    "Stats NZ copyright statement permits reuse of publisher data with attribution.",
  attribution: statsAttribution,
  geography: hamilton,
  privacy: "aggregate",
  permissions: { web: true, api: true, mcp: true, export: true },
} as const;

const provenance = {
  geography: hamilton,
  geographyCode: "016",
  sourceUrl: statsSource,
  extractionMethod: "Manual transcription of Stats NZ table or quick statistic",
  verificationState: "verified",
  reviewedOn,
};

interface CountRow extends Row {
  date: string;
  name: string;
  count: number;
  unit: string;
  period: string;
  sourceTable: string;
  status: string;
}

const population: CountRow[] = [
  {
    ...provenance,
    date: "2026-06-30",
    name: "Estimated resident population",
    count: 193_000,
    unit: "people",
    period: "At 30 June 2026",
    sourceTable: "Quick stats",
    publishedOn: "2026-12-10",
    status: "provisional",
  },
];

const censusPopulation: CountRow[] = [
  { date: "2013-03-05", count: 141_612, period: "2013 Census" },
  { date: "2018-03-06", count: 160_911, period: "2018 Census" },
  { date: "2023-03-07", count: 174_741, period: "2023 Census" },
].map((observation) => ({
  ...provenance,
  ...observation,
  name: "Census usually resident population count",
  unit: "people",
  sourceUrl: censusWorkbook,
  sourceTable: "Table 2, Hamilton city",
  extractionMethod: "Checked against the Stats NZ workbook, Table 2 row 36",
  publishedOn: "2024-05-29",
  status: "reported",
}));

const businesses: CountRow[] = [
  {
    ...provenance,
    date: "2026-02-01",
    name: "Business locations",
    count: 17_868,
    unit: "business locations",
    period: "February 2026",
    sourceTable: "Quick stats",
    publishedOn: "2026-12-10",
    status: "provisional",
  },
];

const dwellingCensuses = [
  {
    date: "2018-03-06",
    period: "2018 Census",
    counts: {
      "Total private dwellings": 58_449,
      "Occupied private dwellings": 55_068,
      "Unoccupied private dwellings": 3096,
      "Private dwellings under construction": 285,
    },
  },
  {
    date: "2023-03-07",
    period: "2023 Census",
    counts: {
      "Total private dwellings": 65_403,
      "Occupied private dwellings": 60_639,
      "Unoccupied private dwellings": 4251,
      "Private dwellings under construction": 510,
    },
  },
] as const;

const dwellings: CountRow[] = dwellingCensuses.flatMap(
  ({ date, period, counts }) =>
    Object.entries(counts).map(([name, count]) => ({
      count,
      date,
      name,
      period,
      ...provenance,
      unit: "private dwellings",
      sourceTable:
        "Number of private dwellings by dwelling occupancy status, Hamilton City and New Zealand, 2018–2023 Censuses",
      publishedOn: null,
      status: "reported",
    }))
);

export const statisticalSnapshots = [
  snapshot(
    {
      ...statsMetadata,
      id: "population-estimates",
      category: "population",
      name: "Hamilton City estimated resident population",
      description:
        "Selected Stats NZ June population estimate for the Hamilton City territorial authority.",
      units: "people",
      keys: ["date"],
      caveats: [
        "The June 2026 estimate is provisional and subject to revision.",
        "The territorial authority and Hamilton urban area use different boundaries.",
      ],
    },
    population,
    "Selected territorial-authority estimate"
  ),
  snapshot(
    {
      ...statsMetadata,
      id: "census-population",
      category: "population",
      name: "Hamilton City Census population",
      description:
        "Usually resident population counts for the Hamilton City territorial authority on Census night.",
      sourceUrl: censusRelease,
      endpoint: censusWorkbook,
      units: "people",
      keys: ["date"],
      caveats: [
        "The 2023 Census release reports all three counts on 2023 geographic boundaries.",
        "Census counts and June estimated resident populations use different definitions.",
      ],
    },
    censusPopulation,
    "Hamilton city totals from Table 2 of the 2023 Census release",
    "historical"
  ),
  snapshot(
    {
      ...statsMetadata,
      id: "business-locations",
      category: "economy",
      name: "Hamilton City business locations",
      description:
        "Geographic units belonging to economically significant enterprises.",
      units: "business locations",
      keys: ["date"],
      caveats: [
        "February is the reference month. The first of the month is a date key.",
        "The February 2026 count is provisional and uses confidentiality rounding.",
      ],
    },
    businesses,
    "Selected Stats NZ business demography observation"
  ),
  snapshot(
    {
      ...statsMetadata,
      id: "private-dwellings",
      category: "housing",
      name: "Hamilton City private dwellings",
      description: "Census counts by dwelling occupancy status.",
      units: "private dwellings",
      keys: ["date", "name"],
      caveats: [
        "Stats NZ uses fixed random rounding for confidentiality. Components can differ from the published total.",
        "Use the published total or filter to a single occupancy status before aggregating.",
      ],
    },
    dwellings,
    "Selected dwelling occupancy table for the 2018 and 2023 Censuses",
    "historical"
  ),
];
