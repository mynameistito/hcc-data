import { setTimeout as wait } from "node:timers/promises";

import { z } from "zod";

import type { ArcGisSource } from "../../packages/sources/arcgis.ts";
import {
  countUrl,
  endpoint,
  itemMetadataUrl,
  queryUrl,
} from "../../packages/sources/arcgis.ts";

const coordinateSystem = z.object({
  wkid: z.number().optional(),
  latestWkid: z.number().optional(),
});

const arcGisLayer = z.object({
  fields: z.array(
    z.object({ name: z.string(), type: z.string(), alias: z.string() })
  ),
  objectIdField: z.string().min(1),
  serviceItemId: z.string().optional(),
  maxRecordCount: z.number().int().positive().optional(),
  geometryType: z.string().optional(),
  capabilities: z.string().optional(),
  editingInfo: z
    .object({
      lastEditDate: z.number().optional(),
      dataLastEditDate: z.number().optional(),
    })
    .optional(),
  dateFieldsTimeReference: z
    .object({ timeZone: z.string().optional() })
    .nullish(),
  extent: z.object({ spatialReference: coordinateSystem.optional() }).nullish(),
  advancedQueryCapabilities: z
    .object({
      supportsPagination: z.boolean().optional(),
      supportsOrderBy: z.boolean().optional(),
      supportsStatistics: z.boolean().optional(),
    })
    .optional(),
});

const arcGisItem = z.object({
  id: z.string(),
  owner: z.string(),
  access: z.string(),
  url: z.string(),
  licenseInfo: z.string().nullish(),
  accessInformation: z.string().nullish(),
});

const arcGisError = z.object({ error: z.unknown() }).required();

export const countResponse = z.object({
  count: z.number().int().nonnegative(),
});

const cell = z.union([z.number(), z.string(), z.boolean(), z.null()]);
const point = z.tuple([z.number(), z.number()]);
export const attributes = z.record(z.string(), cell);

const arcGisFeature = z.object({
  attributes,
  geometry: z
    .object({
      x: z.number().optional(),
      y: z.number().optional(),
      paths: z.array(z.array(point)).optional(),
      rings: z.array(z.array(point)).optional(),
    })
    .nullish(),
});

export const featureResponse = z.object({
  features: z.array(arcGisFeature),
  exceededTransferLimit: z.boolean().optional(),
  spatialReference: coordinateSystem.optional(),
});

export type Feature = z.output<typeof arcGisFeature>;

export type ArcGisLayer = z.output<typeof arcGisLayer>;

export type ArcGisItem = z.output<typeof arcGisItem>;

class RetryableStatusError extends Error {
  readonly retryAfter: number;
  constructor(status: number, retryAfter: number) {
    super(`HTTP ${status}`);
    this.name = "RetryableStatusError";
    this.retryAfter = retryAfter;
  }
}

const retryDelay = (header: string | null): number => {
  if (header === null) {
    return 0;
  }

  const seconds = Number(header);

  const milliseconds = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(header) - Date.now();

  return Number.isFinite(milliseconds)
    ? Math.max(0, Math.min(30_000, milliseconds))
    : 0;
};

const getResponse = async (url: string): Promise<Response> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });

  if (response.status === 429 || response.status >= 500) {
    throw new RetryableStatusError(
      response.status,
      retryDelay(response.headers.get("retry-after"))
    );
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response;
};

export const request = async <T>(
  url: string,
  schema: z.ZodType<T>,
  attempt = 1
): Promise<T> => {
  try {
    const response = await getResponse(url);
    const payload: unknown = await response.json();
    const failure = arcGisError.safeParse(payload);

    if (failure.success && Object.hasOwn(failure.data, "error")) {
      throw new Error(`ArcGIS error ${JSON.stringify(failure.data.error)}`);
    }

    return schema.parse(payload);
  } catch (error) {
    const timedOut =
      error instanceof DOMException && error.name === "TimeoutError";

    const retryable =
      error instanceof RetryableStatusError ||
      error instanceof TypeError ||
      timedOut;

    if (attempt >= 3 || !retryable) {
      throw error;
    }

    const retryAfter =
      error instanceof RetryableStatusError ? error.retryAfter : 0;

    await wait(Math.max(750 * attempt, retryAfter));

    return await request(url, schema, attempt + 1);
  }
};

export const getLayer = async (source: ArcGisSource): Promise<ArcGisLayer> =>
  await request(`${endpoint(source)}?f=json`, arcGisLayer);

export const getItem = async (source: ArcGisSource): Promise<ArcGisItem> =>
  await request(itemMetadataUrl(source), arcGisItem);

export const getCount = async (
  source: ArcGisSource,
  where?: string
): Promise<number> => {
  const url =
    where === undefined
      ? countUrl(source)
      : queryUrl(source, { where, returnCountOnly: "true" });

  const result = await request(url, countResponse);

  return result.count;
};

export const sequence = async <Input, Output>(
  entries: Input[],
  run: (entry: Input) => Promise<Output>
): Promise<Output[]> => {
  const iterator = entries.values();
  const output: Output[] = [];

  const advance = async (): Promise<Output[]> => {
    const entry = iterator.next();

    if (entry.done === true) {
      return output;
    }

    output.push(await run(entry.value));

    return await advance();
  };

  return await advance();
};
