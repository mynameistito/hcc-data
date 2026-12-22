import { Effect, Schema } from "effect";

import type { Json, JsonObject, Upstream } from "./upstream.ts";
import { decodeJson, invalid, record } from "./upstream.ts";

const metadataSchema = Schema.Struct({
  fields: Schema.Array(
    Schema.Struct({ name: Schema.String, type: Schema.String })
  ),
  maxRecordCount: Schema.optional(Schema.Number),
  objectIdField: Schema.optional(Schema.String),
  editingInfo: Schema.optional(
    Schema.Struct({ lastEditDate: Schema.optional(Schema.Number) })
  ),
});

export interface ArcGisLayer {
  url: string;
  fields: Readonly<Record<string, string>>;
  geometry?: boolean;
  pageSize?: number;
  maxRows: number;
  expectedEditTime?: number;
}

export interface ArcGisPartition {
  /** Reviewed source-code filter. Never take SQL clauses from a request. */
  where: string;
}

const json = (upstream: Upstream, url: URL, params: Record<string, string>) => {
  url.search = new URLSearchParams({ f: "json", ...params }).toString();

  return upstream.bytes(url).pipe(
    Effect.flatMap((bytes) =>
      Effect.try({
        try: () => {
          const value = decodeJson(bytes);

          if (!record(value) || "error" in value) {
            throw invalid(
              "ArcGIS returned an invalid envelope or service error"
            );
          }

          return value;
        },
        catch: (error) =>
          error instanceof Error && error.name === "IngestionError"
            ? invalid(error.message)
            : invalid("Invalid ArcGIS JSON"),
      })
    )
  );
};

const layerUrl = (layer: ArcGisLayer) => {
  const url = new URL(layer.url);

  if (
    !/\/(?:FeatureServer|MapServer)\/\d+\/?$/iu.test(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw invalid("Expected an ArcGIS layer URL");
  }

  url.pathname = url.pathname.replace(/\/$/u, "");

  return url;
};

const describeArcGis = Effect.fn("Ingestion.describeArcGis")(
  function* describeArcGis(upstream: Upstream, layer: ArcGisLayer) {
    const endpoint = yield* Effect.try({
      try: () => layerUrl(layer),
      catch: () => invalid("Expected an ArcGIS layer URL"),
    });

    const metadata = yield* json(upstream, endpoint, {});

    const decoded = yield* Schema.decodeUnknownEffect(metadataSchema)(
      metadata
    ).pipe(Effect.mapError(() => invalid("Malformed ArcGIS layer metadata")));

    const idField =
      decoded.objectIdField ??
      decoded.fields.find((field) => field.type === "esriFieldTypeOID")?.name;

    const types = new Map(
      decoded.fields.map((field) => [field.name, field.type])
    );

    if (
      layer.expectedEditTime !== undefined &&
      decoded.editingInfo?.lastEditDate !== layer.expectedEditTime
    ) {
      return yield* invalid(
        "ArcGIS edit time differs from the approved edition",
        "quality"
      );
    }

    if (idField === undefined || types.get(idField) !== "esriFieldTypeOID") {
      return yield* invalid("ArcGIS layer has no supported object ID field");
    }

    for (const [field, type] of Object.entries(layer.fields)) {
      if (types.get(field) !== type) {
        return yield* invalid("ArcGIS field schema changed", "quality");
      }
    }

    return {
      endpoint,
      idField,
      editTime: decoded.editingInfo?.lastEditDate,
      maximum: decoded.maxRecordCount,
    };
  }
);

const safeId = Schema.is(Schema.Int);

const jsonList = Schema.is(Schema.Array(Schema.Json));

const verifyIds = (value: JsonObject, count: number) => {
  const ids = value.objectIds;

  if (
    value.exceededTransferLimit === true ||
    !jsonList(ids) ||
    !ids.every(safeId)
  ) {
    throw invalid("ArcGIS ID list is invalid or truncated", "quality");
  }

  if (ids.length !== count || new Set(ids).size !== count) {
    throw invalid("ArcGIS IDs differ from the reported count", "quality");
  }

  return ids.toSorted((a, b) => a - b);
};

const verifyFeatures = (
  payload: JsonObject,
  ids: number[],
  idField: string
) => {
  const features: Json | undefined = payload.features;

  if (
    payload.exceededTransferLimit === true ||
    !jsonList(features) ||
    features.length !== ids.length
  ) {
    throw invalid("ArcGIS feature page is incomplete", "quality");
  }

  const expected = new Set(ids);
  const result = new Map<number, JsonObject>();

  for (const feature of features) {
    if (!record(feature) || !record(feature.attributes)) {
      throw invalid("ArcGIS feature attributes are invalid");
    }

    const id = feature.attributes[idField];

    if (!safeId(id) || !expected.delete(id)) {
      throw invalid("Unexpected or duplicate ArcGIS feature ID", "quality");
    }

    result.set(id, feature);
  }

  return result;
};

export const readArcGis = Effect.fn("Ingestion.readArcGis")(
  function* readArcGis(
    upstream: Upstream,
    layer: ArcGisLayer,
    partition: ArcGisPartition
  ) {
    const { endpoint, idField, editTime, maximum } = yield* describeArcGis(
      upstream,
      layer
    );

    const query = () => new URL(`${endpoint.href}/query`);
    const { where } = partition;

    const { count } = yield* json(upstream, query(), {
      where,
      returnCountOnly: "true",
    });

    if (!safeId(count) || count < 0 || count > layer.maxRows) {
      return yield* invalid(
        "ArcGIS count outside the partition budget",
        "limit"
      );
    }

    const listed = yield* json(upstream, query(), {
      where,
      returnIdsOnly: "true",
    });

    const ids = yield* Effect.try({
      try: () => verifyIds(listed, count),
      catch: (error) =>
        error instanceof Error
          ? invalid(error.message, "quality")
          : invalid("Invalid ID list"),
    });

    const fields = [...new Set([idField, ...Object.keys(layer.fields)])].join(
      ","
    );

    // Use small ID batches so legacy MapServer layers can use GET.
    const size = Math.min(maximum ?? 100, layer.pageSize ?? 100, 100);

    if (!Number.isSafeInteger(size) || size < 1) {
      return yield* invalid("Invalid ArcGIS page size", "limit");
    }

    const rows: JsonObject[] = [];

    for (let offset = 0; offset < ids.length; offset += size) {
      const pageIds = ids.slice(offset, offset + size);

      const params = {
        where,
        objectIds: pageIds.join(","),
        outFields: fields,
        returnGeometry: String(layer.geometry === true),
      };

      const page = yield* json(
        upstream,
        query(),
        layer.geometry === true ? { ...params, outSR: "4326" } : params
      );

      if (
        layer.geometry === true &&
        (!record(page.spatialReference) || page.spatialReference.wkid !== 4326)
      ) {
        return yield* invalid(
          "ArcGIS did not return the requested geometry CRS",
          "quality"
        );
      }

      const ordered = yield* Effect.try({
        try: () => verifyFeatures(page, pageIds, idField),
        catch: () =>
          invalid("ArcGIS feature page failed reconciliation", "quality"),
      });

      for (const feature of ordered.values()) {
        rows.push(feature);
      }
    }

    const finalIds = yield* json(upstream, query(), {
      where,
      returnIdsOnly: "true",
    });

    const verified = yield* Effect.try({
      try: () => verifyIds(finalIds, count),
      catch: () => invalid("ArcGIS ID set changed during import", "quality"),
    });

    if (ids.some((id, index) => id !== verified[index])) {
      return yield* invalid("ArcGIS ID set changed during import", "quality");
    }

    if (
      editTime !== undefined &&
      (yield* describeArcGis(upstream, layer)).editTime !== editTime
    ) {
      return yield* invalid(
        "ArcGIS edit time changed during import",
        "quality"
      );
    }

    return rows;
  }
);
