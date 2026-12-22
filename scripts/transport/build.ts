import { mkdir, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { Effect, Schema } from "effect";

import type { Release, Row } from "../../packages/core/types.ts";
import {
  aggregateCounters,
  aggregateDetectors,
  aggregateParking,
  aggregateTrips,
} from "../../packages/transport/aggregate.ts";
import { isDate, shiftDate } from "../../packages/transport/dates.ts";
import {
  reviewedSources,
  sources,
  transportWindows,
} from "../../packages/transport/sources.ts";
import type { ReviewedSource } from "../../packages/transport/sources.ts";
import {
  Warehouse,
  warehouseLayer,
} from "../../packages/transport/warehouse.ts";
import { counterReferences, detectorReferences } from "./references.ts";

const args = new Set(process.argv.slice(2));
const refresh = args.delete("--refresh");
const refreshRecent = args.delete("--refresh-recent");
const releaseDate = "2026-12-22";
const checkpointDir = new URL("../../.cache/transport-v1/", import.meta.url);
const dataDir = new URL("../../packages/transport/data/", import.meta.url);

interface Summary {
  rows: Row[];
  breakdowns?: Record<string, Row[]>;
}

interface Checkpoint extends Summary {
  pages: number;
  records: number;
}

interface Window {
  startDate: string;
  endBefore: string;
}

const checkpointRow = Schema.Record(
  Schema.String,
  Schema.Union([Schema.String, Schema.Finite, Schema.Boolean, Schema.Null])
);

const checkpointSchema = Schema.Struct({
  breakdowns: Schema.optional(
    Schema.Record(Schema.String, Schema.Array(checkpointRow))
  ),
  pages: Schema.Natural,
  records: Schema.Natural,
  rows: Schema.Array(checkpointRow),
});

const readCheckpoint = Schema.decodeUnknownSync(checkpointSchema);

const readCheckpointFields = Schema.decodeUnknownSync(
  Schema.Struct({ count: Schema.Natural, date: Schema.String })
);

const readDate = Schema.decodeUnknownSync(Schema.String);

const publicFields = new Set([
  "amount",
  "count",
  "counterId",
  "date",
  "distanceKm",
  "expectedIntervals",
  "intervalMinutes",
  "intervals",
  "isCbd",
  "latitude",
  "longitude",
  "meanAmount",
  "meanDistanceKm",
  "medianDurationMinutes",
  "name",
  "periodEndExclusive",
  "siteNumber",
  "towedCount",
]);

const breakdownKeys = new Set(["offences", "streets", "suburbs"]);

const validateCheckpoint = (
  checkpoint: typeof checkpointSchema.Type,
  bounds: Window,
  id: ReviewedSource
) => {
  const breakdowns = Object.entries(checkpoint.breakdowns ?? {});

  if (
    checkpoint.rows.length === 0 ||
    checkpoint.pages === 0 ||
    checkpoint.records < checkpoint.rows.length ||
    breakdowns.some(([key]) => id !== "parking" || !breakdownKeys.has(key))
  ) {
    throw new Error("Invalid aggregate checkpoint structure");
  }

  const rows = [
    ...checkpoint.rows,
    ...breakdowns.flatMap(([, values]) => values),
  ];

  for (const row of rows) {
    const { date } = readCheckpointFields(row);

    if (
      Object.keys(row).some((key) => !publicFields.has(key)) ||
      !isDate(date) ||
      date < bounds.startDate ||
      date >= bounds.endBefore
    ) {
      throw new Error("Invalid aggregate checkpoint row");
    }
  }

  return checkpoint;
};

const { historicalParking, historicalTravel, recent } = transportWindows;

const partitions = (id: ReviewedSource): Window[] => {
  const historical = id === "parking" ? historicalParking : historicalTravel;

  if (id === "traffic-detectors") {
    return [historical, recent].flatMap((window) =>
      Array.from({ length: 7 }, (_, index) => ({
        endBefore: shiftDate(window.startDate, index + 1),
        startDate: shiftDate(window.startDate, index),
      }))
    );
  }

  return [historical, recent];
};

const loadReference = <T>(
  fetchReference: (signal: AbortSignal) => Promise<T>
) =>
  Effect.tryPromise({
    catch: () => new Error("Reference layer fetch or validation failed"),
    try: fetchReference,
  });

const fetchReferences = Effect.fn("transport.fetchReferences")(
  function* fetchReferences(id: ReviewedSource) {
    switch (id) {
      case "cycling-count": {
        const references = yield* loadReference(
          async (signal) => await counterReferences("Cycling", signal)
        );

        return (records: readonly unknown[], bounds: Window): Summary => ({
          rows: aggregateCounters(records, bounds, references),
        });
      }

      case "pedestrian-count": {
        const references = yield* loadReference(
          async (signal) => await counterReferences("Pedestrian", signal)
        );

        return (records: readonly unknown[], bounds: Window): Summary => ({
          rows: aggregateCounters(records, bounds, references),
        });
      }

      case "traffic-detectors": {
        const references = yield* loadReference(detectorReferences);

        return (records: readonly unknown[], bounds: Window): Summary => ({
          rows: aggregateDetectors(records, bounds, references),
        });
      }

      case "parking": {
        return aggregateParking;
      }

      case "hire-trips": {
        return (records: readonly unknown[], bounds: Window): Summary => ({
          rows: aggregateTrips(records, bounds),
        });
      }

      default: {
        throw new Error("Unsupported transport source");
      }
    }
  }
);

const saveJson = async (
  target: URL,
  data: typeof checkpointSchema.Type | Release[]
): Promise<void> => {
  const temporary = new URL(`${target.href}.${process.pid}.tmp`);
  const content = `${JSON.stringify(data, null, 2)}\n`;
  await writeFile(temporary, content, { flag: "wx" });
  await rename(temporary, target);
};

const release = (id: string, rows: Row[]): Release => {
  const sortedRows = rows.toSorted(
    (left, right) =>
      String(left.date).localeCompare(String(right.date)) ||
      String(left.name).localeCompare(String(right.name), "en-NZ") ||
      String(left.counterId ?? left.siteNumber ?? "").localeCompare(
        String(right.counterId ?? right.siteNumber ?? "")
      )
  );

  const first = readDate(sortedRows[0]?.date);
  const last = readDate(sortedRows.at(-1)?.date);

  return {
    completeness:
      "Selected historical and recent observation windows. Gaps and suppressed groups are omitted.",
    endDate: last,
    rows: sortedRows,
    startDate: first,
    updatedAt: releaseDate,
    version: `${releaseDate}.1`,
    id,
  };
};

const build = Effect.fn("transport.build")(function* build(id: ReviewedSource) {
  const warehouse = yield* Warehouse;
  let summarise: Effect.Success<ReturnType<typeof fetchReferences>> | undefined;
  const rows: Row[] = [];
  const breakdowns = new Map<string, Row[]>();

  for (const window of partitions(id)) {
    const target = new URL(
      `${id}-${window.startDate}-${window.endBefore}.json`,
      checkpointDir
    );

    const existing = Bun.file(target);
    let checkpoint: ReturnType<typeof validateCheckpoint>;

    if (
      !(refresh || (refreshRecent && window.startDate >= recent.startDate)) &&
      (yield* Effect.promise(async () => await existing.exists()))
    ) {
      checkpoint = yield* Effect.tryPromise({
        catch: () =>
          new Error(
            `Invalid ${id} aggregate checkpoint for ${window.startDate}`
          ),
        try: async () =>
          validateCheckpoint(readCheckpoint(await existing.json()), window, id),
      });
    } else {
      summarise ??= yield* fetchReferences(id);
      const summarisePartition = summarise;
      const page = yield* warehouse.partition(sources[id], window);

      const summary = yield* Effect.try({
        catch: () => new Error(`Invalid ${id} rows for ${window.startDate}`),
        try: () => summarisePartition(page.records, window),
      });

      if (summary.rows.length === 0) {
        return yield* Effect.fail(
          new Error(`Empty ${id} aggregate on ${window.startDate}`)
        );
      }

      const candidate: Checkpoint = {
        ...summary,
        pages: page.pages,
        records: page.records.length,
      };

      checkpoint = yield* Effect.try({
        catch: () =>
          new Error(
            `Invalid ${id} publication candidate for ${window.startDate}`
          ),
        try: () => validateCheckpoint(candidate, window, id),
      });
      yield* Effect.promise(async () => {
        await saveJson(target, checkpoint);
      });
    }

    console.log(
      `${id} ${window.startDate}–${window.endBefore} (exclusive): ${checkpoint.records} observations in ${checkpoint.pages} page(s), ${checkpoint.rows.length} public rows`
    );
    rows.push(...checkpoint.rows);

    for (const [key, values] of Object.entries(checkpoint.breakdowns ?? {})) {
      breakdowns.set(key, [...(breakdowns.get(key) ?? []), ...values]);
    }
  }

  const output = yield* Effect.try({
    catch: () => new Error(`Empty ${id} release was quarantined`),
    try: () => [
      release(id, rows),
      ...Array.from(breakdowns, ([key, values]) =>
        release(`${id}-${key}`, values)
      ),
    ],
  });

  return yield* Effect.promise(async () => {
    await saveJson(new URL(`${id}.json`, dataDir), output);
  });
});

if ([...args].some((id) => !reviewedSources.some((source) => source === id))) {
  throw new Error("Choose a reviewed transport dataset ID");
}

await mkdir(fileURLToPath(checkpointDir), { recursive: true });

await mkdir(fileURLToPath(dataDir), { recursive: true });

const selected = reviewedSources.filter(
  (id) => args.size === 0 || args.has(id)
);

const failures = await Effect.runPromise(
  Effect.gen(function* prepareReleases() {
    const failed: ReviewedSource[] = [];

    for (const id of selected) {
      const succeeded = yield* build(id).pipe(
        Effect.match({
          onFailure: (error) => {
            console.error(`${id}: ${error.message}`);

            return false;
          },
          onSuccess: () => true,
        })
      );

      if (!succeeded) {
        failed.push(id);
      }
    }

    return failed;
  }).pipe(Effect.provide(warehouseLayer()))
);

if (failures.length > 0) {
  process.exitCode = 1;
}
