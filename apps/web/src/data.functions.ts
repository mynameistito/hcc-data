import { createServerFn } from "@tanstack/react-start";
import { Predicate } from "effect";

import {
  currentDatasets,
  findDataset,
  findRelease,
} from "../../../packages/core/index.ts";
import type { Dataset, Release, Row } from "../../../packages/core/types.ts";
import { insightsFor } from "./insights.ts";
import type {
  Entry,
  Location,
  MapLayer,
  Point,
  Search,
  View,
} from "./model.ts";
import { parseSearch } from "./model.ts";
import { cityStories } from "./stories.ts";
import { slug, topicFor } from "./topics.ts";

const PREVIEW_LIMIT = 250;
const MAP_LIMIT = 1000;
const parkingId = "parking";

const nonAdditive = new Set([
  "traffic-counts",
  "dog-registrations",
  "census-population",
  "private-dwellings",
]);

const DAY = 86_400_000;

const publicRelease = (dataset: Dataset) =>
  dataset.permissions.web && dataset.privacy !== "restricted"
    ? findRelease(dataset.id)
    : undefined;

const entry = (dataset: Dataset): Entry => {
  const release = publicRelease(dataset);

  if (!release) {
    return { dataset, release: null };
  }

  const { version, updatedAt, startDate, endDate, completeness } = release;

  return {
    dataset,
    release: { version, updatedAt, startDate, endDate, completeness },
  };
};

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

const aucklandDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Pacific/Auckland",
});

const windowFor = (search: Search, release: Release) => {
  const today = aucklandDate.format(new Date());

  const now = Date.parse(today);
  const year = Number(today.slice(0, 4));
  const july = today < `${year}-07-01` ? year - 1 : year;

  switch (search.range) {
    case "today": {
      return [today, today] as const;
    }

    case "yesterday": {
      return [iso(now - DAY), iso(now - DAY)] as const;
    }

    case "7":
    case "30":
    case "90": {
      return [iso(now - (Number(search.range) - 1) * DAY), today] as const;
    }

    case "year": {
      return [`${year}-01-01`, today] as const;
    }

    case "previous": {
      return [`${year - 1}-01-01`, `${year - 1}-12-31`] as const;
    }

    case "financial": {
      return [`${july}-07-01`, today] as const;
    }

    case "custom": {
      return [search.start, search.end] as const;
    }

    default: {
      return [release.startDate ?? "", release.endDate ?? ""] as const;
    }
  }
};

const rowInWindow = (
  { date, periodEndExclusive }: Row,
  start: string,
  end: string
) => {
  if (start === "" && end === "") {
    return true;
  }

  if (!Predicate.isString(date)) {
    return false;
  }

  const last = Predicate.isString(periodEndExclusive)
    ? iso(Date.parse(periodEndExclusive) - DAY)
    : date;

  return (start === "" || date >= start) && (end === "" || last <= end);
};

const periodKey = (date: string, grain: string) => {
  switch (grain) {
    case "day": {
      return date;
    }

    case "week": {
      const day = new Date(date);

      return iso(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
    }

    case "year": {
      return date.slice(0, 4);
    }

    default: {
      return date.slice(0, 7);
    }
  }
};

const add = (collection: Map<string, number>, key: string, value: number) => {
  collection.set(key, (collection.get(key) ?? 0) + value);
};

const points = (items: Map<string, number>): Point[] =>
  Array.from(items, ([period, value]) => ({ period, value }));

const coverageTotal = (
  rows: Row[],
  start: string,
  end: string,
  release: Release,
  sumCounts: boolean
) => {
  if (
    release.startDate === null ||
    release.endDate === null ||
    start < release.startDate ||
    end > release.endDate
  ) {
    return null;
  }

  const selected = rows.filter((row) => rowInWindow(row, start, end));

  return selected.length
    ? selected.reduce(
        (sum, row) => sum + (sumCounts ? Number(row.count) : 1),
        0
      )
    : null;
};

const yearEarlier = (date: string) => {
  const year = Number(date.slice(0, 4)) - 1;
  const shifted = `${year}${date.slice(4)}`;

  return shifted.endsWith("-02-29") && new Date(shifted).getUTCMonth() !== 1
    ? `${year}-02-28`
    : shifted;
};

const relatedBaselines = (
  rows: Row[],
  start: string,
  end: string,
  release: Release,
  sumCounts: boolean
) => {
  if (!(start && end) || start > end) {
    return { prior: null, yearAgo: null };
  }

  const priorStart = iso(2 * Date.parse(start) - Date.parse(end) - DAY);

  return {
    prior: coverageTotal(
      rows,
      priorStart,
      iso(Date.parse(start) - DAY),
      release,
      sumCounts
    ),
    yearAgo: coverageTotal(
      rows,
      yearEarlier(start),
      yearEarlier(end),
      release,
      sumCounts
    ),
  };
};

const measureLabels = new Map([
  [parkingId, "notices issued"],
  ["hire-trips", "trips"],
]);

const measureLabel = ({ id, units }: Dataset) =>
  id.startsWith("parking-")
    ? "notices issued"
    : (measureLabels.get(id) ?? units);

const groupLabel = (row: Row, by: string) => {
  const group = row[by];

  return group === undefined || group === null ? "" : String(group);
};

const canSum = (id: string, rows: Row[]) =>
  !nonAdditive.has(id) &&
  rows.length > 0 &&
  rows.every((row) => Predicate.isNumber(row.count));

const datesOf = (rows: Row[]) =>
  new Set(rows.flatMap(({ date }) => (Predicate.isString(date) ? [date] : [])));

// One published figure per date, such as a census count. Adding dates together
// has no meaning, so the latest figure stands for the series.
const isSnapshotSeries = (id: string, rows: Row[]) =>
  nonAdditive.has(id) &&
  datesOf(rows).size === rows.length &&
  rows.every((row) => Predicate.isNumber(row.count));

const isAnnual = (rows: Row[]) => {
  const dates = datesOf(rows);
  const years = new Set([...dates].map((date) => date.slice(0, 4)));

  return dates.size > 2 && years.size === dates.size;
};

const summarise = (
  rows: Row[],
  {
    id,
    by,
    grain,
    measured,
    snapshots,
  }: {
    id: string;
    by: string;
    grain: string;
    measured: boolean;
    snapshots: boolean;
  }
) => {
  const trend = new Map<string, number>();
  const ranked = new Map<string, number>();
  let total = 0;
  let amount: number | null = null;

  for (const row of rows) {
    const value = measured ? Number(row.count) : 1;
    total = snapshots ? value : total + value;

    if (id.startsWith(parkingId) && Predicate.isNumber(row.amount)) {
      amount = (amount ?? 0) + row.amount;
    }

    if (Predicate.isString(row.date)) {
      add(trend, periodKey(row.date, grain), value);
    }

    const group = groupLabel(row, by);

    if (group !== "") {
      add(ranked, group, value);
    }
  }

  return {
    total,
    amount,
    observed: datesOf(rows).size,
    trend: points(trend).toSorted((a, b) => a.period.localeCompare(b.period)),
    breakdown: points(ranked)
      .toSorted((a, b) => b.value - a.value)
      .slice(0, 50),
  };
};

const view = (
  dataset: Dataset,
  search: Search,
  dimension = "",
  suburb = "",
  includePreview = false
): View => {
  const item = entry(dataset);
  const { id } = dataset;
  const release = publicRelease(dataset);
  const by = dataset.fields.includes(search.group) ? search.group : dimension;

  const empty = {
    by,
    count: 0,
    total: 0,
    amount: null,
    prior: null,
    yearAgo: null,
    unit: "records",
    start: "",
    end: "",
    trend: [],
    observed: 0,
    period: "dates",
    annual: false,
    breakdown: [],
    preview: [],
  };

  if (!release) {
    return { ...item, ...empty };
  }

  const [start, end] = windowFor(search, release);
  const locality = suburb || search.suburb;

  const localRows = locality
    ? release.rows.filter(
        (row) =>
          Predicate.isString(row.suburb) && slug(row.suburb) === slug(locality)
      )
    : release.rows;

  const scoped =
    search.range === "release"
      ? localRows
      : localRows.filter((row) => rowInWindow(row, start, end));

  const sumCounts = canSum(id, localRows);
  const snapshots = isSnapshotSeries(id, localRows);
  const annual = isAnnual(localRows);
  const grain = annual ? "year" : search.grain;
  const measured = sumCounts || snapshots;

  const baselines = snapshots
    ? { prior: null, yearAgo: null }
    : relatedBaselines(localRows, start, end, release, sumCounts);

  return {
    ...item,
    ...baselines,
    ...summarise(scoped, { id, by, grain, measured, snapshots }),
    annual,
    start,
    end,
    by,
    count: scoped.length,
    period: dataset.fields.includes("periodEndExclusive")
      ? "sample windows"
      : "observed dates",
    unit: measured ? measureLabel(dataset) : "records",
    preview: includePreview ? scoped.slice(0, PREVIEW_LIMIT) : [],
  };
};

const validCoordinate = (value: Row[string] | undefined, max: number) =>
  Predicate.isNumber(value) && Number.isFinite(value) && Math.abs(value) <= max;

const mapMetadata = ({ id, name, attribution }: Dataset) => ({
  id,
  name,
  attribution,
});

const mapLayer = (dataset: Dataset, search: Search): MapLayer | null => {
  if (!(
    dataset.fields.includes("latitude") && dataset.fields.includes("longitude")
  )) {
    return null;
  }

  const release = publicRelease(dataset);

  if (!release) {
    return null;
  }

  const [start, end] = windowFor(search, release);
  const locations: Location[] = [];
  let count = 0;

  for (const row of release.rows) {
    const { latitude, longitude } = row;

    const included = search.range === "release" || rowInWindow(row, start, end);

    if (!(
      included &&
      validCoordinate(latitude, 90) &&
      validCoordinate(longitude, 180)
    )) {
      continue;
    }

    count += 1;

    if (locations.length < MAP_LIMIT) {
      locations.push({
        latitude: Number(latitude),
        longitude: Number(longitude),
        layer: dataset.id,
        name: String(row.name ?? row.street ?? dataset.name),
        suburb: String(row.suburb ?? ""),
        value: Predicate.isNumber(row.count) ? row.count : 1,
        date: String(row.date ?? ""),
      });
    }
  }

  return {
    ...mapMetadata(dataset),
    count,
    locations,
    exportable: dataset.permissions.export,
  };
};

const catalogue = () => currentDatasets().map(entry);

export const getCatalogue = createServerFn({ method: "GET" }).handler(
  catalogue
);

const headline = (search: Search) => {
  const ids = [
    parkingId,
    "pedestrian-count",
    "cycling-count",
    "traffic-counts",
    "hire-trips",
    "dog-complaints",
    "food-verifications",
    "playgrounds",
    "council-spending",
    "tree-canopy",
  ];

  return ids.flatMap((id) => {
    const dataset = findDataset(id);

    return dataset
      ? [view(dataset, search, id === parkingId ? "suburb" : "")]
      : [];
  });
};

const shortcuts = (path: string) => {
  const [group] = path.split("/");
  const topic = topicFor(path);

  if (!topic) {
    return [];
  }

  const { ids } = topic;

  if (ids) {
    const selected = new Set(ids);

    return currentDatasets().filter((dataset) => selected.has(dataset.id));
  }

  return currentDatasets().filter(
    (dataset) => dataset.category === group || dataset.id === group
  );
};

const suburbNames = () => {
  const dataset = findDataset("suburbs");
  const release = dataset ? publicRelease(dataset) : undefined;
  const names = new Set<string>();

  for (const row of release?.rows ?? []) {
    const name = row.name ?? row.suburb;

    if (Predicate.isString(name) && name !== "") {
      names.add(name);
    }
  }

  return [...names].toSorted((a, b) => a.localeCompare(b, "en-NZ"));
};

const comparison = (id: string, locality: string, search: Search) => {
  const dataset = findDataset(id);

  return dataset ? view(dataset, search, "", locality) : null;
};

const suburbStatistics = (suburb: string | undefined, search: Search) => {
  const statistics: View[] = [];

  if (suburb === undefined) {
    return statistics;
  }

  for (const item of currentDatasets()) {
    if (item.fields.includes("suburb") && publicRelease(item) !== undefined) {
      const detail = view(item, search, "", suburb);

      if (detail.count > 0) {
        statistics.push(detail);
      }
    }
  }

  return statistics;
};

const pageData = (path: string, search: Search) => {
  const [base, segment] = path.split("/");

  const dataset =
    base === "datasets" && segment !== undefined
      ? findDataset(segment)
      : undefined;

  const city = base === "suburbs" || path === "compare" ? suburbNames() : [];

  const suburb =
    base === "suburbs" && segment !== undefined
      ? city.find((name) => slug(name) === segment)
      : undefined;

  const topic = topicFor(path);
  const records = shortcuts(path);

  const listed =
    path === ""
      ? headline(search)
      : records.map((item) => view(item, search, topic?.breakdown));

  const suburbViews = suburbStatistics(suburb, search);

  let mappable: Dataset[] = [];

  if (path === "map") {
    mappable = currentDatasets();
  } else if (topic?.map === true) {
    mappable = records;
  }

  return {
    listed,
    city,
    suburbViews,
    insights: insightsFor(path),
    stories: path === "" ? cityStories(aucklandDate.format(new Date())) : null,
    detail: dataset ? view(dataset, search, "", "", true) : null,
    suburb: suburb ?? null,
    comparisons:
      path === "compare"
        ? [
            comparison(search.left || parkingId, search.leftSuburb, search),
            comparison(
              search.right || "pedestrian-count",
              search.rightSuburb,
              search
            ),
          ]
        : [],
    layers: mappable.flatMap((item) => {
      const layer = mapLayer(item, search);

      return layer ? [layer] : [];
    }),
  };
};

export const getPage = createServerFn({ method: "GET" })
  .validator((input: { path: string; search: Search }) => ({
    path: input.path.slice(0, 160),
    search: parseSearch(input.search),
  }))
  .handler(({ data }) => pageData(data.path, data.search));

export type PageData = ReturnType<typeof pageData>;
