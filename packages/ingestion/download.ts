import { Effect, Schema } from "effect";
import Papa from "papaparse";

import type { JsonObject, Upstream } from "./upstream.ts";
import { decodeJson, invalid, record } from "./upstream.ts";

type RowInput = JsonObject;

export type DocumentDecoder = (
  bytes: Uint8Array<ArrayBuffer>,
  maxRows: number
) => Promise<readonly RowInput[]>;

type Format =
  | { format: "csv"; headers: readonly string[] }
  | { format: "json"; arrayKey?: string }
  | { format: "geojson" }
  | { format: "xlsx" | "pdf"; decode: DocumentDecoder };

export type Download = Format & { url: string; maxRows: number };

const parseCsv = (
  bytes: Uint8Array,
  headers: readonly string[],
  maxRows: number
) => {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);

  const table = Papa.parse<string[]>(text, {
    delimiter: ",",
    preview: maxRows + 2,
    skipEmptyLines: true,
  });

  const [observed, ...rows] = table.data;

  if (
    table.errors.length > 0 ||
    !observed ||
    observed.length !== headers.length ||
    headers.some((header, index) => header !== observed[index])
  ) {
    throw invalid("CSV header or structure changed", "quality");
  }

  if (new Set(headers).size !== headers.length) {
    throw invalid("CSV headers are duplicated", "quality");
  }

  return rows.map((row) => {
    if (row.length !== headers.length) {
      throw invalid("CSV field count changed", "quality");
    }

    return Object.fromEntries(
      headers.map((key, index) => [key, row[index] ?? ""])
    );
  });
};

const objectRows = Schema.is(Schema.Array(Schema.JsonObject));

const parseObjects = (
  bytes: Uint8Array,
  source: Extract<Format, { format: "json" | "geojson" }>
) => {
  const data = decodeJson(bytes);

  if (source.format === "geojson") {
    const featureCollection = Schema.is(
      Schema.Struct({
        type: Schema.Literal("FeatureCollection"),
        features: Schema.Array(
          Schema.Struct({
            type: Schema.Literal("Feature"),
            properties: Schema.JsonObject,
            geometry: Schema.NullOr(Schema.Struct({ type: Schema.String })),
          })
        ),
      })
    );

    if (!featureCollection(data)) {
      throw invalid("Expected a valid GeoJSON FeatureCollection");
    }

    return data.features;
  }

  const rows =
    source.arrayKey !== undefined && record(data)
      ? data[source.arrayKey]
      : data;

  if (!objectRows(rows)) {
    throw invalid("Expected JSON object rows");
  }

  return rows;
};

const decodeDownload = async (
  bytes: Uint8Array<ArrayBuffer>,
  source: Download
) => {
  if (source.format === "csv") {
    return parseCsv(bytes, source.headers, source.maxRows);
  }

  if (source.format === "json" || source.format === "geojson") {
    return parseObjects(bytes, source);
  }

  return await source.decode(bytes, source.maxRows);
};

export const readDownload = Effect.fn("Ingestion.readDownload")(
  function* readDownload(upstream: Upstream, source: Download) {
    const url = yield* Effect.try({
      try: () => new URL(source.url),
      catch: () => invalid("Invalid download URL"),
    });

    const bytes = yield* upstream.bytes(url);

    return yield* Effect.tryPromise({
      try: async () => {
        const rows = await decodeDownload(bytes, source);

        if (rows.length > source.maxRows) {
          throw invalid("Download exceeds row limit", "limit");
        }

        return rows;
      },
      catch: () =>
        invalid("Download format, schema or row limit failed", "quality"),
    });
  }
);
