import { z } from "zod";

import type {
  Dataset,
  HccClient,
  HccResult,
  Query,
  Row,
} from "../../packages/sdk/index.ts";
import { HccError } from "../../packages/sdk/index.ts";
import { datasetSchema, metaSchema } from "../../packages/sdk/schema.ts";
import { publicCatalogue, publicDataset } from "./access.ts";
import { datasetId } from "./query.ts";

const dateFields = {
  endDate: z.iso.date().optional().describe("Exclusive end date in Hamilton."),
  startDate: z.iso.date().optional().describe("First date in Hamilton."),
};

const validWindow = ({
  startDate,
  endDate,
}: z.infer<z.ZodObject<typeof dateFields>>) =>
  startDate === undefined || endDate === undefined
    ? startDate === endDate
    : startDate < endDate;

const windowError =
  "Supply both dates with the start before the exclusive end.";

export const overviewInput = z
  .strictObject(dateFields)
  .refine(validWindow, windowError);

export const compareSuburbInput = z
  .strictObject({
    ...dateFields,
    dataset: datasetId.default("parking-suburbs"),
    measure: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe(
        "Additive numeric field to sum. Defaults to count for parking-suburbs, otherwise counts records."
      ),
    suburbs: z
      .array(datasetId)
      .min(2)
      .max(5)
      .refine(
        (suburbs) => new Set(suburbs).size === suburbs.length,
        "Use distinct suburb IDs."
      ),
  })
  .refine(validWindow, windowError);

const nullableTime = z.string().nullable();

export const freshnessEntry = z.strictObject({
  id: datasetId,
  caveats: z.array(z.string()),
  expectedInterval: nullableTime,
  lastSuccess: nullableTime,
  sourceUrl: z.url(),
  status: datasetSchema.shape.status,
});

const numericValue = z.number().nullable();

export const overviewRow = z.strictObject({
  dataset: datasetId,
  label: z.string(),
  meta: metaSchema,
  units: z.string(),
  value: numericValue,
});

export const comparisonRow = z.strictObject({
  label: z.string(),
  meta: metaSchema,
  suburb: datasetId,
  value: numericValue,
});

const datasetFreshness = (source: Dataset) => ({
  id: source.id,
  caveats: source.caveats,
  expectedInterval: source.expectedInterval ?? null,
  lastSuccess: source.lastSuccess ?? null,
  sourceUrl: source.sourceUrl,
  status: source.status,
});

export const dataFreshness = async (
  client: HccClient,
  signal: AbortSignal,
  id?: string
) => {
  if (id !== undefined) {
    const { data, meta } = await publicDataset(client, id, signal);

    return { data: [datasetFreshness(data)], meta };
  }

  const { data, meta } = await publicCatalogue(client, signal);

  return { data: data.map(datasetFreshness), meta };
};

export const suburbProfile = async (
  client: HccClient,
  id: string,
  signal: AbortSignal
) => {
  await publicDataset(client, "suburbs", signal);

  return await client.getSuburb(id, { signal });
};

const measures = [
  {
    dataset: "parking",
    label: "Parking infringement notices",
    measure: "count",
    units: "notices",
  },
  {
    dataset: "parking",
    label: "Parking infringement amounts issued",
    measure: "amount",
    units: "NZD issued",
  },
  {
    dataset: "pedestrian-count",
    label: "Pedestrian counter detections",
    measure: "count",
    units: "detections",
  },
  {
    dataset: "cycling-count",
    label: "Cycling counter detections",
    measure: "count",
    units: "detections",
  },
  {
    dataset: "traffic-detectors",
    label: "Traffic signal detector activations",
    measure: "count",
    units: "detector activations",
  },
];

const selections = async (
  client: HccClient,
  queries: Query[],
  signal: AbortSignal
): Promise<HccResult<HccResult<Row[]>[]>> => {
  if (queries.length === 0) {
    return { data: [], meta: {} };
  }

  if (queries.length === 1 && queries[0] !== undefined) {
    return { data: [await client.query(queries[0], { signal })], meta: {} };
  }

  return await client.compare(queries, { signal });
};

const sumValue = (rows: Row[]) => numericValue.parse(rows[0]?.value ?? null);

export const cityOverview = async (
  client: HccClient,
  window: z.infer<typeof overviewInput>,
  signal: AbortSignal
) => {
  const result = await publicCatalogue(client, signal);

  const available = new Map(
    result.data.map((source) => [source.id, source.fields])
  );

  const approved = measures.filter(
    ({ dataset, measure }) => available.get(dataset)?.includes(measure) === true
  );

  const selection = approved.map(({ dataset, measure }): Query => ({
    ...window,
    aggregate: "sum",
    dataset,
    limit: 1,
    measure,
  }));

  const { data, meta } = await selections(client, selection, signal);

  return {
    data: {
      coverageNote:
        "Each measure covers published observations only. A null value means the query found no usable observations. Refer to the reporting period and caveats for that measure.",
      measures: data.map(({ data: rows, meta: provenance }, index) => {
        const descriptor = approved[index];

        return overviewRow.parse({
          dataset: descriptor?.dataset,
          label: descriptor?.label,
          meta: provenance,
          units: descriptor?.units,
          value: sumValue(rows),
        });
      }),
    },
    meta,
  };
};

const suburbLabelSchema = z.string().trim().min(1);

const suburbLabel = (row: Row) =>
  suburbLabelSchema.parse(row.name ?? row.suburb);

export const compareSuburbs = async (
  client: HccClient,
  { dataset, measure, suburbs, ...window }: z.infer<typeof compareSuburbInput>,
  signal: AbortSignal
) => {
  const [approved] = await Promise.all([
    publicDataset(client, dataset, signal),
    publicDataset(client, "suburbs", signal),
  ]);

  const parkingGroups = dataset === "parking-suburbs";
  const localityField = parkingGroups ? "name" : "suburb";

  if (!approved.data.fields.includes(localityField)) {
    throw new HccError("Choose a dataset with published suburb labels.", {
      code: "SUBURBS_UNAVAILABLE",
      status: 422,
    });
  }

  const metrics = measure ?? (parkingGroups ? "count" : undefined);

  const labels = await Promise.all(
    suburbs.map(async (id) => {
      const result = await client.getSuburb(id, { signal });

      return suburbLabel(result.data);
    })
  );

  const queries = labels.map((label): Query => ({
    ...window,
    aggregate: metrics === undefined ? "count" : "sum",
    dataset,
    filters: {
      [localityField]: parkingGroups ? label.toLocaleUpperCase("en-NZ") : label,
    },
    limit: 1,
    measure: metrics,
  }));

  const { data, meta } = await client.compare(queries, { signal });

  return {
    data: data.map(({ data: rows, meta: provenance }, index) =>
      comparisonRow.parse({
        label: labels[index],
        meta: provenance,
        suburb: suburbs[index],
        value: sumValue(rows),
      })
    ),
    meta,
  };
};

export const formatInput = z.enum(["csv", "json"]);
export const grainInput = z.literal("month");

const cyclingCoverage =
  "Calendar-month groups contain only published cycling observations. Check observedDays and sites before comparing.";

export const downloadInfo = z.strictObject({
  coverageNote: z.string().optional(),
  format: formatInput,
  grain: grainInput.optional(),
  url: z.url(),
});

export const publicDownload = async (
  client: HccClient,
  dataset: string,
  format: z.infer<typeof formatInput>,
  signal: AbortSignal,
  grain?: z.infer<typeof grainInput>
) => {
  if (
    grain !== undefined &&
    (dataset !== "cycling-count" || format !== "csv")
  ) {
    throw new HccError(
      "Monthly downloads are available as CSV for cycling-count.",
      { code: "UNSUPPORTED_EXPORT", status: 422 }
    );
  }

  const result = await publicDataset(client, dataset, signal);

  if (!result.data.permissions.export) {
    throw new HccError("This dataset does not permit exports.", {
      code: "EXPORT_UNAVAILABLE",
      status: 403,
    });
  }

  if (result.meta.version === null || result.meta.version === undefined) {
    throw new HccError("This dataset has no published release to download.", {
      code: "EXPORT_UNAVAILABLE",
      status: 422,
    });
  }

  const url = client.downloadUrl(dataset, format);

  if (grain !== undefined) {
    url.searchParams.set("grain", grain);

    return {
      data: { coverageNote: cyclingCoverage, url: url.href, format, grain },
      meta: result.meta,
    };
  }

  return { data: { url: url.href, format }, meta: result.meta };
};
