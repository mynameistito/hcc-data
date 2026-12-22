import { Schema } from "effect";

import type {
  CounterReference,
  DetectorReference,
} from "../../packages/transport/aggregate.ts";

const directory =
  "https://services1.arcgis.com/R6s0QqCMQdwKY6yp/arcgis/rest/services/";

const layerCount = Schema.Struct({ count: Schema.Natural });

const layerRows = Schema.Struct({
  exceededTransferLimit: Schema.optional(Schema.Boolean),
  features: Schema.Array(Schema.Struct({ attributes: Schema.Unknown })),
});

const layer = async (
  title: string,
  fields: readonly string[],
  signal: AbortSignal
): Promise<readonly unknown[]> => {
  const endpoint = `${directory}${title}/FeatureServer/0/query`;

  const query = async <S extends Schema.ConstraintDecoder<unknown>>(
    parameters: Record<string, string>,
    schema: S
  ): Promise<S["Type"]> => {
    const url = `${endpoint}?${new URLSearchParams({ f: "json", where: "1=1", ...parameters })}`;

    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });

    if (!response.ok) {
      throw new Error(
        `Reference layer ${title} returned HTTP ${response.status}`
      );
    }

    return Schema.decodeUnknownSync(schema)(await response.json());
  };

  const { count } = await query({ returnCountOnly: "true" }, layerCount);

  const { exceededTransferLimit, features } = await query(
    {
      outFields: fields.join(","),
      returnGeometry: "false",
    },
    layerRows
  );

  if (
    exceededTransferLimit === true ||
    count === 0 ||
    features.length !== count
  ) {
    throw new Error(`Incomplete reference layer ${title}`);
  }

  return features.map(({ attributes }) => attributes);
};

const coordinates = {
  Latitude: Schema.NullOr(Schema.Finite),
  Longitude: Schema.NullOr(Schema.Finite),
};

const counterFields = {
  ...coordinates,
  Counter_Id: Schema.Int,
  Interval: Schema.Natural,
  Name: Schema.NullOr(Schema.String),
};

const location = ({
  Latitude,
  Longitude,
}: {
  Latitude: number | null;
  Longitude: number | null;
}) => {
  const validLatitude = Latitude !== null && Latitude > -38 && Latitude < -37.6;

  const validLongitude =
    Longitude !== null && Longitude > 175 && Longitude < 175.5;

  const withinHamilton = validLatitude && validLongitude;

  return {
    latitude: withinHamilton ? Latitude : null,
    longitude: withinHamilton ? Longitude : null,
  };
};

export const counterReferences = async (
  mode: "Pedestrian" | "Cycling",
  signal: AbortSignal
): Promise<Map<number, CounterReference>> => {
  const read = Schema.decodeUnknownSync(Schema.Struct(counterFields));

  const records = await layer(
    `${mode}_Counter_Information`,
    Object.keys(counterFields),
    signal
  );

  const references = new Map<number, CounterReference>();
  const ambiguous = new Set<number>();

  for (const record of records) {
    const row = read(record);
    const label = row.Name?.trim() ?? "";
    const name = label === "" ? `Counter ${row.Counter_Id}` : label;
    const next = { ...location(row), intervalMinutes: row.Interval, name };
    const previous = references.get(row.Counter_Id);

    if (previous && JSON.stringify(previous) !== JSON.stringify(next)) {
      ambiguous.add(row.Counter_Id);
    }

    references.set(row.Counter_Id, next);
  }

  for (const id of ambiguous) {
    references.delete(id);
  }

  return references;
};

const detectorFields = {
  Detector_Number: Schema.Int,
  Is_Active: Schema.Int,
  Is_Limit_Line_Detector: Schema.Int,
  Site_Number: Schema.Int,
};

const siteFields = {
  ...coordinates,
  Is_CBD: Schema.Int,
  Road_1: Schema.NullOr(Schema.String),
  Road_2: Schema.NullOr(Schema.String),
  Road_3: Schema.NullOr(Schema.String),
  Site_Number: Schema.Int,
};

const siteIdentity = ({
  name,
  latitude,
  longitude,
  isCbd,
}: Omit<DetectorReference, "detectors">) =>
  JSON.stringify([name, latitude, longitude, isCbd]);

export const detectorReferences = async (
  signal: AbortSignal
): Promise<Map<number, DetectorReference>> => {
  const readSite = Schema.decodeUnknownSync(Schema.Struct(siteFields));
  const readDetector = Schema.decodeUnknownSync(Schema.Struct(detectorFields));

  const sites = await layer(
    "Traffic_Signal_Site_Location",
    Object.keys(siteFields),
    signal
  );

  const detectors = await layer(
    "Traffic_Signal_Detector",
    Object.keys(detectorFields),
    signal
  );

  const references = new Map<number, DetectorReference>();
  const ambiguous = new Set<number>();

  for (const record of sites) {
    const row = readSite(record);

    const name = [row.Road_1, row.Road_2, row.Road_3]
      .values()
      .map((road) => road?.trim())
      .filter(Boolean)
      .toArray()
      .join(" / ");

    const next = {
      ...location(row),
      isCbd: row.Is_CBD === 1,
      name: name === "" ? `SCATS site ${row.Site_Number}` : name,
    };

    const previous = references.get(row.Site_Number);

    if (previous && siteIdentity(previous) !== siteIdentity(next)) {
      ambiguous.add(row.Site_Number);
    }

    references.set(row.Site_Number, {
      ...next,
      detectors: new Set(),
    });
  }

  for (const id of ambiguous) {
    references.delete(id);
  }

  for (const record of detectors) {
    const detector = readDetector(record);

    if (detector.Is_Active === 1 && detector.Is_Limit_Line_Detector === 1) {
      references
        .get(detector.Site_Number)
        ?.detectors.add(detector.Detector_Number);
    }
  }

  return references;
};
