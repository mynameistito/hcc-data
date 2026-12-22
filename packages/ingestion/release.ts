import { Schema } from "effect";

import type { Release, Row } from "../core/types.ts";
import { validDate } from "./source.ts";
import type { Source } from "./source.ts";
import { getObject, hashPattern } from "./store.ts";
import type { Store } from "./store.ts";
import { invalid } from "./upstream.ts";

const snapshotSchema = Schema.Struct({
  id: Schema.String,
  updatedAt: Schema.String,
  startDate: Schema.NullOr(Schema.String),
  endDate: Schema.NullOr(Schema.String),
  completeness: Schema.String,
  rows: Schema.Array(
    Schema.Record(
      Schema.String,
      Schema.Union([Schema.String, Schema.Finite, Schema.Boolean, Schema.Null])
    )
  ),
  provenance: Schema.Struct({
    revision: Schema.String,
    publisher: Schema.String,
    sourceUrl: Schema.String,
    licence: Schema.String,
    attribution: Schema.String,
    units: Schema.String,
    caveats: Schema.Array(Schema.String),
    permissions: Schema.Struct({
      web: Schema.Boolean,
      api: Schema.Boolean,
      mcp: Schema.Boolean,
      export: Schema.Boolean,
    }),
    expectedInterval: Schema.NullOr(Schema.Number),
    rowCount: Schema.Number,
    timezone: Schema.Literal("Pacific/Auckland"),
  }),
});

type Snapshot = typeof snapshotSchema.Type;

export const makeSnapshot = (
  source: Source,
  rows: Row[],
  updatedAt: string
): Snapshot => {
  const dates = rows
    .flatMap(({ date }) => (validDate(date) ? [date] : []))
    .toSorted();

  const { dataset } = source;

  return {
    id: dataset.id,
    startDate: dates[0] ?? null,
    endDate: dates.at(-1) ?? null,
    completeness: source.completeness,
    provenance: {
      revision: source.revision,
      publisher: dataset.publisher,
      sourceUrl: dataset.sourceUrl,
      licence: dataset.licence ?? "",
      attribution: dataset.attribution,
      units: dataset.units,
      caveats: dataset.caveats,
      permissions: dataset.permissions,
      expectedInterval: source.refreshMinutes ?? null,
      rowCount: rows.length,
      timezone: "Pacific/Auckland",
    },
    updatedAt,
    rows,
  };
};

export const releaseKey = (dataset: string, version: string) =>
  `releases/${dataset}/${version}.json`;

export const verifiedSnapshot = async (
  bucket: Store["releases"],
  dataset: string,
  version: string,
  key = releaseKey(dataset, version)
) => {
  if (!hashPattern.test(version)) {
    throw invalid("Invalid release version", "storage");
  }

  const { value, bytes } = await getObject(bucket, key, version);
  const result = Schema.decodeUnknownSync(snapshotSchema)(value);

  if (
    result.id !== dataset ||
    result.provenance.rowCount !== result.rows.length
  ) {
    throw invalid("Release metadata does not match the snapshot", "storage");
  }

  return { snapshot: result, bytes };
};

export const toRelease = (snapshot: Snapshot, version: string) => {
  const { provenance, rows, ...details } = snapshot;
  const release = { ...details, rows: [...rows], version } satisfies Release;

  return { release, provenance };
};
