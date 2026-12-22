import { Context, Effect, Layer, Result, Schema, Semaphore } from "effect";

import { readBytes } from "../ingestion/upstream.ts";
import { isDate, shiftDate } from "./dates.ts";
import { WarehouseError } from "./warehouse-error.ts";

const pagingSchema = Schema.Struct({
  Current_Page: Schema.Natural,
  Dataset_Name: Schema.String,
  Page_Count: Schema.Natural,
  Page_Size: Schema.Natural,
});

const pageSchema = Schema.Struct({
  Data: Schema.optional(Schema.Array(Schema.Unknown)),
  Paging: Schema.Tuple([pagingSchema]),
  error: Schema.optional(Schema.Unknown),
});

type Page = typeof pageSchema.Type;

type Paging = typeof pagingSchema.Type;

const warehouseBase = "https://api.hcc.govt.nz/OpenData/";

export interface WarehouseSource {
  readonly operation: string;
  readonly publisherTable: string;
}

interface WarehouseWindow {
  readonly startDate: string;
  readonly endBefore: string;
}

interface WarehousePartition {
  readonly pages: number;
  readonly records: readonly unknown[];
}

type Fetch = (url: URL, init: RequestInit) => Promise<Response>;

export class Warehouse extends Context.Service<
  Warehouse,
  {
    readonly partition: (
      source: WarehouseSource,
      window: WarehouseWindow
    ) => Effect.Effect<WarehousePartition, WarehouseError>;
  }
>()("transport/Warehouse") {}

const retryBudgetMs = 30_000;

const retryAfter = (value: string | null, now: number): number | undefined => {
  if (value === null) {
    return undefined;
  }

  if (/^\d+$/u.test(value)) {
    return Number(value) * 1000;
  }

  const at = Date.parse(value);

  return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
};

const canRetry = ({ kind, status = 0 }: WarehouseError): boolean =>
  kind === "transport" || status === 429 || status >= 500;

const pageUrl = (
  source: WarehouseSource,
  window: WarehouseWindow,
  page: number
): URL => {
  const url = new URL(source.operation, warehouseBase);
  url.search = new URLSearchParams({
    End_Date: window.endBefore,
    Page: String(page),
    Start_Date: window.startDate,
  }).toString();

  return url;
};

const validatePaging = (
  paging: Paging,
  requested: number,
  publisherTable: string,
  first: Paging
): void => {
  if (
    paging.Current_Page !== requested ||
    paging.Dataset_Name !== publisherTable
  ) {
    throw new WarehouseError("pagination", "Warehouse page identity changed");
  }

  if (
    paging.Page_Count !== first.Page_Count ||
    paging.Page_Size !== first.Page_Size
  ) {
    throw new WarehouseError(
      "pagination",
      "Warehouse page metadata are inconsistent"
    );
  }

  if (
    paging.Page_Count > 6 ||
    paging.Page_Size === 0 ||
    paging.Page_Size > 200_000
  ) {
    throw new WarehouseError("pagination", "Warehouse paging budget exceeded");
  }
};

const validateExtent = ({ Data, Paging: [paging] }: Page): void => {
  const count = Data?.length ?? 0;
  const finalPage = paging.Current_Page >= paging.Page_Count;

  if (count > paging.Page_Size || (finalPage && count === paging.Page_Size)) {
    throw new WarehouseError(
      "pagination",
      "Warehouse final page is possibly truncated"
    );
  }

  if (!finalPage && count !== paging.Page_Size) {
    throw new WarehouseError(
      "pagination",
      "Warehouse intermediate page is incomplete"
    );
  }

  if (paging.Page_Count === 0 && count > 0) {
    throw new WarehouseError(
      "pagination",
      "Warehouse empty result contains records"
    );
  }

  if (
    (paging.Page_Count > 0 && Data === undefined) ||
    (paging.Page_Count > 1 && count === 0)
  ) {
    throw new WarehouseError(
      "pagination",
      "Warehouse page lacks expected records"
    );
  }
};

const readPage = Schema.decodeUnknownSync(Schema.fromJsonString(pageSchema));
const decoder = new TextDecoder();

const readResponse = async (
  response: Response,
  maxBytes: number
): Promise<Page> => {
  if (!response.ok) {
    throw new WarehouseError(
      "http",
      "Warehouse returned an HTTP error",
      response.status,
      retryAfter(response.headers.get("Retry-After"), Date.now())
    );
  }

  try {
    const page = readPage(decoder.decode(await readBytes(response, maxBytes)));

    if (page.error !== undefined) {
      throw new WarehouseError(
        "schema",
        "Warehouse returned an error envelope"
      );
    }

    return page;
  } catch (error) {
    if (error instanceof DOMException) {
      throw error;
    }

    throw new WarehouseError("schema", "Warehouse response schema changed");
  }
};

const fetchPage = Effect.fn("Warehouse.fetchPage")(function* fetchPage(
  url: URL,
  fetcher: Fetch,
  requests: Semaphore.Semaphore,
  maxBytes: number
) {
  return yield* requests.withPermit(
    Effect.gen(function* request() {
      yield* Effect.sleep("100 millis");

      return yield* Effect.tryPromise({
        catch: (error) =>
          error instanceof WarehouseError
            ? error
            : new WarehouseError(
                "transport",
                "Warehouse request or response read failed"
              ),
        try: async (signal) =>
          await readResponse(
            await fetcher(url, {
              headers: { Accept: "application/json" },
              redirect: "error",
              signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
            }),
            maxBytes
          ),
      });
    })
  );
});

const retryPage = Effect.fn("Warehouse.retryPage")(function* retryPage(
  url: URL,
  fetcher: Fetch,
  requests: Semaphore.Semaphore,
  maxBytes: number
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = yield* Effect.result(
      fetchPage(url, fetcher, requests, maxBytes)
    );

    if (Result.isSuccess(result)) {
      return result.success;
    }

    const error = result.failure;
    const wait = error.retryAfterMs ?? 250 * 2 ** attempt + Math.random() * 250;

    if (attempt === 2 || wait > retryBudgetMs || !canRetry(error)) {
      return yield* Effect.fail(error);
    }

    yield* Effect.sleep(wait);
  }

  return yield* Effect.fail(
    new WarehouseError("transport", "Warehouse retry budget exhausted")
  );
});

const checkPage = (
  page: Page,
  source: WarehouseSource,
  number: number,
  first: Paging = page.Paging[0]
) =>
  Effect.try({
    catch: (error) =>
      error instanceof WarehouseError
        ? error
        : new WarehouseError("pagination", "Warehouse page failed validation"),
    try: () => {
      validatePaging(page.Paging[0], number, source.publisherTable, first);
      validateExtent(page);
    },
  });

const validWindow = ({ startDate, endBefore }: WarehouseWindow) => {
  if (!isDate(startDate) || !isDate(endBefore)) {
    return false;
  }

  return endBefore > startDate && endBefore <= shiftDate(startDate, 7);
};

const makeWarehouse = (fetcher: Fetch, maxBytes: number) =>
  Effect.gen(function* createWarehouseService() {
    const requests = yield* Semaphore.make(1);

    const partition = Effect.fn("Warehouse.partition")(function* partition(
      source: WarehouseSource,
      window: WarehouseWindow
    ) {
      if (!validWindow(window) || !/^get_[a-z_]+$/iu.test(source.operation)) {
        return yield* Effect.fail(
          new WarehouseError(
            "window",
            "Invalid operation or exclusive date window"
          )
        );
      }

      const first = yield* retryPage(
        pageUrl(source, window, 1),
        fetcher,
        requests,
        maxBytes
      );

      yield* checkPage(first, source, 1);

      const [paging] = first.Paging;
      const records = [...(first.Data ?? [])];

      for (let number = 2; number <= paging.Page_Count; number += 1) {
        const page = yield* retryPage(
          pageUrl(source, window, number),
          fetcher,
          requests,
          maxBytes
        );

        yield* checkPage(page, source, number, paging);

        for (const record of page.Data ?? []) {
          records.push(record);
        }
      }

      return { pages: Math.max(1, paging.Page_Count), records };
    });

    return Warehouse.of({ partition });
  });

export const warehouseLayer = (
  fetcher: Fetch = fetch,
  maxBytes = 32 * 1024 * 1024
) => Layer.effect(Warehouse, makeWarehouse(fetcher, maxBytes));
