import { Effect, Option, Schema } from "effect";

import type { Row } from "../core/types.ts";
import type { Partition, Source } from "../ingestion/source.ts";
import { IngestionError, invalid } from "../ingestion/upstream.ts";
import { aggregateCounters } from "./aggregate.ts";
import type { CounterReference } from "./aggregate.ts";
import { dayDurationMinutes } from "./dates.ts";
import { datasets, releases } from "./index.ts";
import { sources, transportWindows } from "./sources.ts";
import type { WarehouseError } from "./warehouse-error.ts";
import { Warehouse, warehouseLayer } from "./warehouse.ts";

const cyclingId = "cycling-count";
const source = sources[cyclingId];

const cyclingRow = Schema.Struct({
  count: Schema.Natural,
  counterId: Schema.Int,
  date: Schema.String,
  expectedIntervals: Schema.NullOr(Schema.Finite),
  intervalMinutes: Schema.NullOr(Schema.Natural),
  intervals: Schema.Natural,
  latitude: Schema.NullOr(Schema.Finite),
  longitude: Schema.NullOr(Schema.Finite),
  name: Schema.String,
});

const readCyclingRow = Schema.decodeUnknownSync(cyclingRow);
const cyclingRows = Schema.Array(cyclingRow);
const readCyclingRows = Schema.decodeUnknownOption(cyclingRows);

const partitions = [
  {
    end: transportWindows.historicalTravel.endBefore,
    historical: true,
    id: "historical-2020-10-01",
    start: transportWindows.historicalTravel.startDate,
  },
  {
    end: transportWindows.recent.endBefore,
    id: "recent-2026-12-10",
    start: transportWindows.recent.startDate,
  },
] satisfies Partition[];

const upstreamFailure = (error: WarehouseError) => {
  if (error.kind === "http" || error.kind === "transport") {
    const status = error.status ?? 0;

    return new IngestionError({
      code: "http",
      reason: error.message,
      retryAfterMs: error.retryAfterMs,
      retryable: status === 0 || status === 429 || status >= 500,
    });
  }

  return invalid(error.message, "quality");
};

interface DailyCoverage {
  readonly sites: number;
  readonly intervals: number;
}

const coverage = (rows: typeof cyclingRows.Type) => {
  const counts = new Map<string, DailyCoverage>();

  for (const { date, intervals } of rows) {
    const previous = counts.get(date) ?? { intervals: 0, sites: 0 };
    counts.set(date, {
      intervals: previous.intervals + intervals,
      sites: previous.sites + 1,
    });
  }

  return counts;
};

const siteMatches = (
  row: typeof cyclingRow.Type,
  reference: CounterReference
) => {
  const cadence = reference.intervalMinutes || null;

  return (
    row.name === reference.name &&
    row.latitude === reference.latitude &&
    row.longitude === reference.longitude &&
    row.intervalMinutes === cadence
  );
};

const verifyRows = (
  rows: readonly Row[],
  references: ReadonlyMap<number, CounterReference>,
  baseline: ReadonlyMap<string, DailyCoverage>
) => {
  const validated = readCyclingRows(rows);

  if (Option.isNone(validated)) {
    return false;
  }

  const counts = coverage(validated.value);

  for (const [date, expected] of baseline) {
    const actual = counts.get(date);

    if (
      actual === undefined ||
      actual.sites < Math.ceil(expected.sites * 0.8) ||
      actual.intervals < Math.ceil(expected.intervals * 0.8)
    ) {
      return false;
    }
  }

  for (const parsed of validated.value) {
    const site = references.get(parsed.counterId);

    if (
      site === undefined ||
      !baseline.has(parsed.date) ||
      !siteMatches(parsed, site)
    ) {
      return false;
    }

    const minutes = dayDurationMinutes(parsed.date);

    const expected =
      site.intervalMinutes > 0 ? minutes / site.intervalMinutes : null;

    if (
      parsed.expectedIntervals !== expected ||
      parsed.intervals === 0 ||
      parsed.intervals > minutes / 5
    ) {
      return false;
    }
  }

  return true;
};

export const makeCyclingSource = (
  fetcher: (url: URL, init: RequestInit) => Promise<Response> = fetch
): Source => {
  const dataset = datasets.find(({ id }) => id === cyclingId);
  const bundled = releases.find(({ id }) => id === cyclingId);

  if (dataset === undefined || bundled === undefined) {
    throw new Error(
      "Published cycling metadata and reference observations are required"
    );
  }

  const references = new Map<number, CounterReference>();

  const baselineRows = Schema.decodeUnknownSync(cyclingRows)(bundled.rows);

  for (const {
    counterId,
    intervalMinutes,
    latitude,
    longitude,
    name,
  } of baselineRows) {
    references.set(counterId, {
      intervalMinutes: intervalMinutes ?? 0,
      latitude,
      longitude,
      name,
    });
  }

  const baseline = coverage(baselineRows);
  const layer = warehouseLayer(fetcher, 8 * 1024 * 1024);

  const read = Effect.fn("Transport.cyclingLiveRead")(function* read(
    partition: Partition
  ) {
    const window = partitions.find(
      ({ id, start, end }) =>
        id === partition.id &&
        start === partition.start &&
        end === partition.end
    );

    if (window === undefined) {
      return yield* Effect.fail(
        invalid("Unreviewed cycling observation window", "quality")
      );
    }

    const client = yield* Warehouse;

    const data = yield* client
      .partition(source, {
        endBefore: window.end,
        startDate: window.start,
      })
      .pipe(Effect.mapError(upstreamFailure));

    const rows = yield* Effect.try({
      catch: () =>
        invalid("Cycling observations failed local validation", "quality"),
      try: () =>
        aggregateCounters(
          data.records,
          {
            endBefore: window.end,
            startDate: window.start,
          },
          references
        ),
    });

    const partitionBaseline = new Map(
      [...baseline].filter(
        ([date]) => date >= window.start && date < window.end
      )
    );

    if (!verifyRows(rows, references, partitionBaseline)) {
      return yield* Effect.fail(
        invalid(
          "Cycling partition failed coverage or reference checks",
          "quality"
        )
      );
    }

    return rows;
  });

  return {
    approval: {
      licenceEvidence: `https://www.arcgis.com/sharing/rest/content/items/${source.itemId}?f=json`,
      privacyEvidence: "docs/transport/data.md#manual-cycling-refresh",
      redistribution: true,
    },
    autoPromote: false,
    completeness:
      "Daily cycling counts in two reviewed observation windows using the bundled counter reference snapshot.",
    keys: ["date", "counterId"],
    maxRows: 1500,
    minRows: Math.ceil(bundled.rows.length * 0.8),
    normalise: readCyclingRow,
    read: (partition) => read(partition).pipe(Effect.provide(layer)),
    revision: "reviewed-2026-12-22",
    verify: (rows) => verifyRows(rows, references, baseline),
    dataset,
    partitions,
  };
};

export const liveCyclingSource = makeCyclingSource();
