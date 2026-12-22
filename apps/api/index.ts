import { Context, Effect, Layer } from "effect";

import { ReadError } from "../../packages/core/query.ts";
import { get, post } from "./read.ts";
import { openApi } from "./spec.ts";

export const createQuota = (capacity: number) => {
  const buckets = new Map<string, { minute: number; used: number }>();

  return (key: string, now = Date.now()) => {
    const minute = Math.floor(now / 60_000);
    const bucket = buckets.get(key);

    if (bucket?.minute === minute) {
      bucket.used += 1;

      return bucket.used <= capacity;
    }

    if (buckets.size >= 4096) {
      for (const [id, value] of buckets) {
        if (value.minute !== minute) {
          buckets.delete(id);
        }
      }

      if (buckets.size >= 4096) {
        return false;
      }
    }

    buckets.set(key, { minute, used: 1 });

    return true;
  };
};

const admit = createQuota(180);

const dispatch = async (request: Request) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/v1\/?/u, "");
  const method = path === "query" || path === "compare" ? "POST" : "GET";

  if (request.url.length > 4096) {
    throw new ReadError({
      code: "too_large",
      status: 413,
      message: "URL exceeds 4,096 characters.",
    });
  }

  if (request.method !== method) {
    throw new ReadError({
      code: "method",
      status: 405,
      message: `Use ${method}.`,
    });
  }

  if (url.pathname === "/openapi.json") {
    return Response.json(openApi());
  }

  if (method === "POST") {
    return await post(request, path);
  }

  return get(path, url.searchParams);
};

const deliver = async (request: Request) => {
  const response = await dispatch(request);
  const bytes = await response.arrayBuffer();

  if (bytes.byteLength > 4_194_304) {
    throw new ReadError({
      status: 413,
      code: "too_large",
      message: "Response exceeds 4 MiB. Request fewer records.",
    });
  }

  const headers = new Headers(response.headers);

  if (request.method === "GET") {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const tag = `"${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}"`;
    headers.set("etag", tag);
    headers.set(
      "cache-control",
      "public, max-age=60, stale-while-revalidate=300"
    );

    if (request.headers.get("if-none-match") === tag) {
      return new Response(null, { status: 304, headers });
    }
  } else {
    headers.set("cache-control", "no-store");
  }

  return new Response(bytes, { headers });
};

class PublicReader extends Context.Service<
  PublicReader,
  { read: (request: Request) => Effect.Effect<Response, ReadError> }
>()("hcc/PublicReader") {}

const reader = Layer.succeed(PublicReader)({
  read: (request) =>
    Effect.tryPromise({
      try: async () => await deliver(request),
      catch: (cause) =>
        cause instanceof ReadError
          ? cause
          : new ReadError({
              status: 500,
              code: "internal",
              message: "Unable to read this release.",
            }),
    }),
});

const failure = (problem: ReadError, requestId: string) =>
  Response.json(
    { error: { code: problem.code, message: problem.message }, requestId },
    { status: problem.status, headers: { "cache-control": "no-store" } }
  );

export const handleApi = async (request: Request) => {
  const requestId = crypto.randomUUID();
  const allowed = admit(request.headers.get("cf-connecting-ip") ?? "local");

  const result = await Effect.runPromise(
    Effect.gen(function* result() {
      if (!allowed) {
        return yield* Effect.fail(
          new ReadError({
            code: "quota",
            status: 429,
            message: "Retry next minute.",
          })
        );
      }

      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204 });
      }

      const service = yield* PublicReader;

      return yield* service.read(request);
    }).pipe(
      Effect.provide(reader),
      Effect.catch((error) => Effect.succeed(failure(error, requestId)))
    ),
    { signal: request.signal }
  );

  result.headers.set("x-request-id", requestId);
  result.headers.set("x-content-type-options", "nosniff");
  result.headers.set("access-control-allow-origin", "*");
  result.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  result.headers.set(
    "access-control-allow-headers",
    "content-type, if-none-match"
  );
  result.headers.set(
    "access-control-expose-headers",
    "etag, x-request-id, retry-after, link"
  );

  if (result.status === 429) {
    result.headers.set("retry-after", "60");
  }

  return result;
};
