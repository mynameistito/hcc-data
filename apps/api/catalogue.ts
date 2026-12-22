import { Predicate } from "effect";

import {
  currentDatasets,
  findDataset,
  findRelease,
} from "../../packages/core/index.ts";
import { fieldsOf, ReadError } from "../../packages/core/query.ts";
import type { Dataset, Release, Row } from "../../packages/core/types.ts";

export const missing = (message = "Resource not found.") =>
  new ReadError({ code: "not_found", status: 404, message });

export const describe = (id: string) => {
  const source = findDataset(id);

  if (!source) {
    throw missing("Unknown dataset. Search /api/v1/datasets.");
  }

  return source;
};

export const inspect = (source: Dataset) =>
  source.permissions.api && source.privacy !== "restricted"
    ? findRelease(source.id)
    : undefined;

export const requireRelease = (source: Dataset) => {
  const release = inspect(source);

  if (!release) {
    throw new ReadError({
      status: 422,
      code: "no_public_release",
      message: `No approved records. Review /api/v1/datasets/${source.id} for coverage and limitations.`,
    });
  }

  return release;
};

export const metaFor = (source: Dataset, release = inspect(source)) => ({
  dataset: source.id,
  version: release?.version ?? null,
  source: source.publisher,
  sourceUrl: source.sourceUrl,
  attribution: source.attribution,
  licence: source.licence,
  licenceEvidence:
    source.licenceEvidence ?? source.licenceUrl ?? source.sourceUrl,
  editedAt: source.editTime ?? null,
  references: source.references ?? [],
  timezone: "Pacific/Auckland",
  units: source.units,
  caveats: source.caveats,
  geography: source.geography ?? "Hamilton City",
  updatedAt: release?.updatedAt ?? null,
  reportingPeriod: release
    ? { startDate: release.startDate, endDate: release.endDate }
    : null,
  completeness: release?.completeness ?? null,
  freshness: source.status,
  stale: ["historical", "degraded", "superseded", "unavailable"].includes(
    source.status
  )
    ? true
    : null,
});

export const catalogue = (params: URLSearchParams) => {
  const q = params.get("q")?.toLowerCase() ?? "";
  const exact = ["category", "publisher", "licence", "status"] as const;

  return currentDatasets().filter(
    (source) =>
      [
        source.id,
        source.name,
        source.description,
        source.publisher,
        source.category,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q) &&
      exact.every((key) => !params.has(key) || params.get(key) === source[key])
  );
};

export const listed = () =>
  currentDatasets().map((source) => ({
    ...metaFor(source),
    expectedInterval: source.expectedInterval ?? null,
    lastSuccess: source.lastSuccess ?? null,
    lastAttempt: source.lastAttempt ?? null,
    available: Boolean(inspect(source)),
  }));

export const layers = () =>
  currentDatasets().filter(
    (source) =>
      inspect(source)?.rows.some(
        (row) =>
          Predicate.isNumber(row.latitude) && Predicate.isNumber(row.longitude)
      ) ?? false
  );

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/\p{Mark}/gu, "")
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

export const locality = (id: string, stats: boolean) => {
  const source = describe("suburbs");

  const record = requireRelease(source).rows.find(
    (row) => slug(String(row.name ?? row.suburb)) === id
  );

  if (!record) {
    throw missing("Unknown suburb.");
  }

  if (!stats) {
    return { data: record, meta: metaFor(source) };
  }

  const name = record.name ?? record.suburb;

  const data = currentDatasets().flatMap((dataset) => {
    const rows = inspect(dataset)?.rows.filter((row) => row.suburb === name);

    if (!rows || rows.length === 0) {
      return [];
    }

    return [{ data: statistics(rows, dataset.id), meta: metaFor(dataset) }];
  });

  return { data, meta: metaFor(source) };
};

const stocks = new Set([
  "dog-registrations",
  "census-population",
  "population-estimates",
  "business-locations",
]);

export const statistics = (rows: Row[], id: string) => {
  if (stocks.has(id)) {
    const latest = rows
      .toSorted((a, b) => String(b.date).localeCompare(String(a.date)))
      .at(0);

    return { records: rows.length, latest: latest ?? null };
  }

  if (["traffic-counts", "private-dwellings"].includes(id)) {
    return {
      records: rows.length,
      aggregation:
        "Grouped observations only. Totals across categories, sites or periods would be misleading.",
    };
  }

  const totals = new Map<string, number>();

  for (const row of rows) {
    for (const key of ["count", "amount", "distanceKm"]) {
      const value = row[key];

      if (Predicate.isNumber(value)) {
        totals.set(key, (totals.get(key) ?? 0) + value);
      }
    }
  }

  return { records: rows.length, ...Object.fromEntries(totals) };
};

export const schemaFor = (release?: Release) =>
  release
    ? fieldsOf(release.rows).map((name) => ({
        name,
        exampleType: physicalType(
          release.rows.find(
            (row) => row[name] !== null && row[name] !== undefined
          )?.[name]
        ),
      }))
    : [];

const physicalType = (value: Row[string] | undefined) => {
  if (Predicate.isNumber(value)) {
    return "number";
  }

  if (Predicate.isBoolean(value)) {
    return "boolean";
  }

  return Predicate.isString(value) ? "string" : "null";
};
