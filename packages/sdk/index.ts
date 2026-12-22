import { z } from "zod";

import type { Dataset, Query } from "../core/types.ts";
import {
  datasetSchema,
  envelope,
  errorSchema,
  fieldSchema,
  metaSchema,
  recordsSchema,
  rowSchema,
} from "./schema.ts";

export type { Cell, Dataset, Query, Row } from "../core/types.ts";

export const DEFAULT_ORIGIN = "http://localhost:3000";
const DEFAULT_TIMEOUT_MS = 10_000;

export interface HccClientOptions {
  origin?: string | URL;
  timeoutMs?: number;
  fetch?: (request: Request) => Promise<Response>;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface RecordsOptions extends RequestOptions {
  cursor?: string;
  limit?: number;
}

export type DownloadFormat = "csv" | "json";

export type Metadata = z.infer<typeof metaSchema>;

export interface HccResult<T> {
  data: T;
  meta: Metadata;
}

interface ErrorDetails {
  code: string;
  status?: number;
  requestId?: string;
  retryAfter?: string;
  cause?: unknown;
}

export class HccError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly requestId?: string;
  readonly retryAfter?: string;

  constructor(message: string, details: ErrorDetails) {
    super(message, { cause: details.cause });
    this.name = "HccError";
    this.code = details.code;
    this.status = details.status;
    this.requestId = details.requestId;
    this.retryAfter = details.retryAfter;
  }
}

export const datasetIdSchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

const validatedId = (id: string) => {
  if (!datasetIdSchema.safeParse(id).success) {
    throw new HccError("Use an ID from the catalogue.", {
      code: "INVALID_DATASET_ID",
    });
  }

  return id;
};

const responseError = async (response: Response) => {
  const body = errorSchema.safeParse(await response.json().catch(() => null));

  return new HccError(
    body.data?.error.message ?? `HTTP ${response.status} from HCC-Data.`,
    {
      code: body.data?.error.code ?? "HTTP_ERROR",
      status: response.status,
      requestId:
        body.data?.requestId ??
        response.headers.get("x-request-id") ??
        undefined,
      retryAfter: response.headers.get("retry-after") ?? undefined,
    }
  );
};

const requestFailure = (
  cause: unknown,
  timeout: AbortSignal,
  signal?: AbortSignal
) => {
  if (signal?.aborted === true) {
    return new HccError("The HCC-Data request was cancelled.", {
      code: "CANCELLED",
      cause,
    });
  }

  if (timeout.aborted) {
    return new HccError("The HCC-Data request timed out.", {
      code: "TIMEOUT",
      cause,
    });
  }

  if (cause instanceof HccError) {
    return cause;
  }

  return new HccError("HCC-Data could not complete the HTTP request.", {
    code: "NETWORK_ERROR",
    cause,
  });
};

export const filterDatasets = (datasets: Dataset[], term: string) => {
  const search = term.trim().toLowerCase();

  return datasets.filter((dataset) =>
    [
      dataset.id,
      dataset.name,
      dataset.description,
      dataset.category,
      dataset.publisher,
    ].some((value) => value.toLowerCase().includes(search))
  );
};

type ApiBody = Query | { queries: Query[] };

type RecordsPage = z.infer<typeof recordsSchema>;

/** Create a client for the public REST API. Dates use the Hamilton calendar. */
export const createHccClient = (configuration: HccClientOptions = {}) => {
  const origin = new URL(configuration.origin ?? DEFAULT_ORIGIN);

  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.href !== `${origin.origin}/`
  ) {
    throw new TypeError(
      "Set origin to an HTTP(S) origin, for example http://localhost:3000."
    );
  }

  const timeoutMs = configuration.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new RangeError(
      "timeoutMs must be a positive integer of at most 2147483647 milliseconds."
    );
  }

  const send =
    configuration.fetch ?? (async (outgoing: Request) => await fetch(outgoing));

  const url = (path: string) => new URL(`/api/v1${path}`, origin);

  const datasetUrl = (id: string, path = "") =>
    url(`/datasets/${validatedId(id)}${path}`);

  const request = async <T>(
    target: URL,
    options: RequestOptions,
    read: (response: Response) => Promise<T>,
    body?: ApiBody
  ) => {
    const timeout = AbortSignal.timeout(timeoutMs);

    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout;

    try {
      signal.throwIfAborted();

      const response = await send(
        new Request(target, {
          body: body && JSON.stringify(body),
          headers: body && { "content-type": "application/json" },
          method: body ? "POST" : "GET",
          redirect: "manual",
          signal,
        })
      );

      signal.throwIfAborted();

      if (!response.ok) {
        throw await responseError(response);
      }

      const result = await read(response);
      signal.throwIfAborted();

      return result;
    } catch (error) {
      throw requestFailure(error, timeout, options.signal);
    }
  };

  const json = async <T extends z.ZodType>(
    target: URL,
    schema: T,
    options: RequestOptions,
    body?: ApiBody
  ) =>
    await request(
      target,
      options,
      async (response) => {
        const result = schema.safeParse(
          await response.json().catch(() => null)
        );

        if (!result.success) {
          throw new HccError("HCC-Data returned an invalid API response.", {
            code: "INVALID_RESPONSE",
            status: response.status,
            requestId: response.headers.get("x-request-id") ?? undefined,
          });
        }

        return result.data;
      },
      body
    );

  const listDatasets = async (
    options: RequestOptions = {}
  ): Promise<HccResult<Dataset[]>> =>
    await json(url("/datasets"), envelope(z.array(datasetSchema)), options);

  const records = async (id: string, options: RecordsOptions = {}) => {
    const target = datasetUrl(id, "/records");

    if (options.cursor !== undefined) {
      target.searchParams.set("cursor", options.cursor);
    }

    if (options.limit !== undefined) {
      target.searchParams.set("limit", String(options.limit));
    }

    return await json(target, recordsSchema, options);
  };

  const recordPages = (
    id: string,
    options: RecordsOptions = {}
  ): AsyncIterable<RecordsPage> => ({
    [Symbol.asyncIterator]() {
      const seen = new Set<string>();
      let cursor = options.cursor ?? null;
      let hasNext = true;

      return {
        async next() {
          if (!hasNext) {
            return { done: true, value: null };
          }

          if (cursor !== null) {
            if (seen.has(cursor)) {
              throw new HccError(
                "HCC-Data returned a repeated pagination cursor.",
                { code: "INVALID_RESPONSE" }
              );
            }

            seen.add(cursor);
          }

          const value = await records(id, {
            ...options,
            cursor: cursor ?? undefined,
          });

          cursor = value.meta.nextCursor;
          hasNext = cursor !== null;

          return { done: false, value };
        },
      };
    },
  });

  const downloadUrl = (id: string, format: DownloadFormat) => {
    const target = datasetUrl(id, "/downloads");
    target.searchParams.set("format", format);

    return target;
  };

  const rowList = envelope(z.array(rowSchema));

  const query = async (selection: Query, options: RequestOptions = {}) =>
    await json(url("/query"), rowList, options, selection);

  return {
    listDatasets,
    records,
    recordPages,
    query,
    downloadUrl,
    async searchDatasets(term: string, options?: RequestOptions) {
      const result = await listDatasets(options);

      return { ...result, data: filterDatasets(result.data, term) };
    },
    getDataset: async (
      id: string,
      options: RequestOptions = {}
    ): Promise<HccResult<Dataset>> =>
      await json(datasetUrl(id), envelope(datasetSchema), options),
    schema: async (id: string, options: RequestOptions = {}) =>
      await json(
        datasetUrl(id, "/schema"),
        envelope(
          z.object({
            fields: z.array(fieldSchema),
            schemaVersion: z.string(),
          })
        ),
        options
      ),
    versions: async (id: string, options: RequestOptions = {}) =>
      await json(
        datasetUrl(id, "/versions"),
        envelope(z.array(metaSchema)),
        options
      ),
    getSuburb: async (id: string, options: RequestOptions = {}) =>
      await json(
        url(`/suburbs/${validatedId(id)}`),
        envelope(rowSchema),
        options
      ),
    trafficIntersections: async (options: RequestOptions = {}) =>
      await json(
        url("/traffic/intersections?limit=25"),
        recordsSchema,
        options
      ),
    compare: async (queries: Query[], options: RequestOptions = {}) =>
      await json(url("/compare"), envelope(z.array(rowList)), options, {
        queries,
      }),
    cycling: {
      summary: async (
        range: Pick<Query, "startDate" | "endDate">,
        options?: RequestOptions
      ) =>
        await query(
          {
            ...range,
            dataset: "cycling-count",
            aggregate: "sum",
            measure: "count",
          },
          options
        ),
    },
    download: async (
      id: string,
      format: DownloadFormat,
      options: RequestOptions = {}
    ) =>
      await request(
        downloadUrl(id, format),
        options,
        async (response) => await response.arrayBuffer()
      ),
  };
};

export type HccClient = ReturnType<typeof createHccClient>;
