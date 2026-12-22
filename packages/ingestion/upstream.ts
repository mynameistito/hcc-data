import { Data, Effect, Schema } from "effect";

const errorCode = Schema.Literals([
  "http",
  "limit",
  "shape",
  "quality",
  "storage",
  "conflict",
]);

export type FetchRequest = (
  input: URL | string,
  init?: RequestInit
) => Promise<Response>;

export class IngestionError extends Data.TaggedError("IngestionError")<{
  code: typeof errorCode.Type;
  reason: string;
  retryable?: boolean;
  retryAfterMs?: number;
}> {}

export const invalid = (
  reason: string,
  code: IngestionError["code"] = "shape"
) => new IngestionError({ code, reason });

export interface Upstream {
  bytes: (
    url: URL,
    init?: RequestInit
  ) => Effect.Effect<Uint8Array<ArrayBuffer>, IngestionError>;
}

const maximumBytes = 8 * 1024 * 1024;
const maxWaitMs = 10_000;

export const readBytes = async (response: Response, limit: number) => {
  if (!response.body) {
    throw invalid("Missing response body");
  }

  let size = 0;

  const bounded = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;

      if (size > limit) {
        throw invalid("Response exceeds byte limit", "limit");
      }

      controller.enqueue(chunk);
    },
  });

  const streamed = new Response(response.body.pipeThrough(bounded));

  return new Uint8Array(await streamed.arrayBuffer());
};

const retryDelay = (header: string | null): number | null => {
  if (header === null) {
    return null;
  }

  const seconds = Number(header);

  const delay = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(header) - Date.now();

  return Number.isFinite(delay) ? Math.max(0, delay) : null;
};

export const serial = async <Item>(
  items: readonly Item[],
  run: (item: Item) => Promise<void>
) => {
  const remaining = items.values();

  const advance = async (): Promise<void> => {
    const item = remaining.next();

    if (item.done !== true) {
      await run(item.value);
      await advance();
    }
  };

  await advance();
};

export const createUpstream = (
  allowedOrigin: string,
  options: { fetch?: FetchRequest; spacingMs?: number; attempts?: number } = {}
): Upstream => {
  const request = options.fetch ?? fetch;
  let nextRequestAt = 0;

  const bytes = Effect.fn("Ingestion.upstream")(function* bytes(
    url: URL,
    init?: RequestInit
  ) {
    if (
      url.protocol !== "https:" ||
      url.origin !== allowedOrigin ||
      url.username !== "" ||
      url.password !== ""
    ) {
      return yield* invalid("Unapproved upstream URL", "http");
    }

    const attempt = Effect.tryPromise({
      try: async (signal) => {
        const response = await request(url, {
          ...init,
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        });

        if (!response.ok) {
          await response.body?.cancel();
          throw new IngestionError({
            code: "http",
            reason: `Upstream status ${response.status}`,
            retryable: response.status === 429 || response.status >= 500,
            retryAfterMs:
              retryDelay(response.headers.get("retry-after")) ?? undefined,
          });
        }

        return await readBytes(response, maximumBytes);
      },
      catch: (error) =>
        error instanceof IngestionError
          ? error
          : new IngestionError({
              code: "http",
              reason: "Upstream request failed",
              retryable: true,
            }),
    });

    const maxAttempts = options.attempts ?? 3;

    for (let index = 0; index < maxAttempts; index += 1) {
      const now = Date.now();
      const start = Math.max(now, nextRequestAt);
      nextRequestAt = start + (options.spacingMs ?? 200);

      if (start > now) {
        yield* Effect.sleep(start - now);
      }

      const result = yield* Effect.result(attempt);

      if (result._tag === "Success") {
        return result.success;
      }

      const error = result.failure;

      const delay =
        error.retryAfterMs ?? (250 + Math.random() * 250) * 2 ** index;

      if (
        error.retryable !== true ||
        index + 1 === maxAttempts ||
        delay > maxWaitMs
      ) {
        return yield* error;
      }

      nextRequestAt = Math.max(nextRequestAt, Date.now() + delay);
    }

    return yield* invalid("No upstream attempts configured", "limit");
  });

  return { bytes };
};

export type Json = Schema.Json;

export type JsonObject = Schema.JsonObject;

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

export const decodeJson = (bytes: Uint8Array) =>
  decode(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

export const record = Schema.is(Schema.JsonObject);
