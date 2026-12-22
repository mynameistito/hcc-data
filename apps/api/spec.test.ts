import { Exit, Schema, SchemaRepresentation } from "effect";
import type { OpenApi } from "effect/http-api";
import { describe, expect, test, vi } from "vitest";

import { handleApi } from "./index.ts";
import { openApi } from "./spec.ts";

const origin = "http://localhost:3000";
const document = openApi();
const downloads = "/api/v1/datasets/{id}/downloads";
const cyclingDownload = "/api/v1/datasets/cycling-count/downloads";
const records = "/api/v1/datasets/{id}/records";
const cyclingRecords = "/api/v1/datasets/cycling-count/records";
const query = "/api/v1/query";
const compare = "/api/v1/compare";

type OpenApiSchema = OpenApi.OpenAPISpecParameter["schema"];

type Json = typeof Schema.Json.Type;

const operation = (path: string, method: "get" | "post" = "get") => {
  const entry = document.paths[path]?.[method];

  if (!entry) {
    throw new Error(`Missing OpenAPI operation ${method} ${path}`);
  }

  return entry;
};

const validator = (schema: OpenApiSchema | undefined) => {
  if (!schema) {
    throw new Error("Missing OpenAPI schema");
  }

  const translated = SchemaRepresentation.fromJsonSchemaDocument(
    {
      dialect: "draft-2020-12",
      schema: { ...schema },
      definitions: document.components.schemas,
    },
    {
      patterns: "apply",
      onEnter: (node) =>
        Schema.is(Schema.String)(node.$ref)
          ? {
              ...node,
              $ref: node.$ref.replace(/^#\/components\/schemas\//u, "#/$defs/"),
            }
          : node,
    }
  );

  return Schema.decodeUnknownExit(Schema.toType(translated), {
    onExcessProperty: "error",
  });
};

const checkSchema = (schema: OpenApiSchema | undefined, value: Json) => {
  const result = validator(schema)(value);
  expect(
    Exit.isSuccess(result),
    Exit.isFailure(result) ? String(result.cause) : undefined
  ).toBe(true);
};

const parseJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

const checkResponse = async (
  op: OpenApi.OpenAPISpecOperation,
  response: Response,
  status: number
) => {
  expect(response.status).toBe(status);
  const contract = op.responses[status];

  if (!contract) {
    throw new Error(`Missing OpenAPI response ${status} for ${op.operationId}`);
  }

  for (const [name, header] of Object.entries(contract.headers ?? {})) {
    const value = response.headers.get(name);

    if (header.required || value !== null) {
      checkSchema(header.schema, value);
    }
  }

  const text = await response.text();

  if (status === 304) {
    expect(contract.content).toBeUndefined();
    expect(text).toBe("");

    return null;
  }

  const mediaType = response.headers.get("content-type")?.split(";")[0] ?? "";
  const body = mediaType === "application/json" ? parseJson(text) : text;
  checkSchema(contract.content?.[mediaType]?.schema, body);

  return body;
};

const makeRequest = (path: string, init?: RequestInit) =>
  new Request(`${origin}${path}`, init);

const get = async (path: string, headers?: HeadersInit) =>
  await handleApi(makeRequest(path, { headers }));

const post = async (path: string, input: Json) =>
  await handleApi(
    makeRequest(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    })
  );

const queryParameter = (op: OpenApi.OpenAPISpecOperation, name: string) =>
  op.parameters.find(
    (parameter) => parameter.in === "query" && parameter.name === name
  )?.schema;

const tag = (response: Response) => {
  const value = response.headers.get("etag");

  if (value === null) {
    throw new Error("Expected an ETag");
  }

  return value;
};

const checkError = async (
  op: OpenApi.OpenAPISpecOperation,
  response: Response,
  status: number,
  code: string
) => {
  expect(await checkResponse(op, response, status)).toMatchObject({
    requestId: response.headers.get("x-request-id"),
    error: { code },
  });
};

const checkGroupedRoute = async (path: string) => {
  const op = operation(path);

  const keys = op.parameters
    .filter(({ in: location }) => location === "query")
    .map(({ name }) => name);

  expect(keys).toStrictEqual([
    "startDate",
    "endDate",
    "limit",
    "cursor",
    "order",
    "sort",
  ]);
  expect(queryParameter(op, "sort")).toMatchObject({ enum: ["name", "value"] });

  const [grouped, fields, sort] = await Promise.all([
    get(`${path}?sort=name&order=asc&limit=1`),
    get(`${path}?fields=date`),
    get(`${path}?sort=date`),
  ]);

  await checkError(op, fields, 400, "invalid_query");
  await checkError(op, sort, 400, "invalid_query");

  return await checkResponse(op, grouped, 200);
};

describe("generated public API contracts", () => {
  test("serves the generated document and declares conditional responses only on GET", async () => {
    const response = await get("/openapi.json");
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual(document);

    const gets = Object.values(document.paths).flatMap(({ get: op }) =>
      op ? [op] : []
    );

    const posts = Object.values(document.paths).flatMap(({ post: op }) =>
      op ? [op] : []
    );

    expect(
      gets.every(
        (op) =>
          op.responses[304]?.headers?.etag?.required === true &&
          op.responses[304].content === undefined &&
          op.parameters.some(
            (parameter) =>
              parameter.name === "if-none-match" &&
              parameter.in === "header" &&
              !parameter.required
          )
      )
    ).toBe(true);
    expect(
      posts.every(
        (op) => op.responses[304] === undefined && op.parameters.length === 0
      )
    ).toBe(true);
  });

  test("describes download discovery, JSON exports and CSV exports", async () => {
    const op = operation(downloads);
    expect(queryParameter(op, "format")).toMatchObject({
      enum: ["csv", "json"],
    });

    const [list, json, csv] = await Promise.all([
      get(cyclingDownload),
      get(`${cyclingDownload}?format=json`),
      get(`${cyclingDownload}?format=csv`),
    ]);

    expect(await checkResponse(op, list, 200)).toMatchObject({
      data: [`${cyclingDownload}?format=csv`, `${cyclingDownload}?format=json`],
    });
    expect(await checkResponse(op, json, 200)).toHaveProperty("data.0.date");
    expect(await checkResponse(op, csv, 200)).toContain("2020-10-01");
    expect([
      list.headers.get("content-disposition"),
      json.headers.get("content-disposition"),
      csv.headers.get("content-disposition"),
      csv.headers.get("content-type"),
    ]).toStrictEqual([
      null,
      'attachment; filename="cycling-count.json"',
      'attachment; filename="cycling-count.csv"',
      "text/csv; charset=utf-8",
    ]);
  });

  test("uses distinct validators for download formats and preserves attachment headers on 304", async () => {
    const op = operation(downloads);

    const [csv, json] = await Promise.all([
      get(`${cyclingDownload}?format=csv`),
      get(`${cyclingDownload}?format=json`),
    ]);

    expect(tag(csv)).not.toBe(tag(json));

    const cached = await get(`${cyclingDownload}?format=csv`, {
      "if-none-match": tag(csv),
    });

    await checkResponse(op, cached, 304);
    expect(tag(cached)).toBe(tag(csv));
    expect(cached.headers.get("content-disposition")).toBe(
      csv.headers.get("content-disposition")
    );
    expect(cached.headers.get("link")).toBe(csv.headers.get("link"));
  });

  test("describes projection, numeric page limits, page metadata and conditional record reads", async () => {
    const op = operation(records);
    const limit = queryParameter(op, "limit");
    checkSchema(limit, 500);
    expect(Exit.isFailure(validator(limit)(501))).toBe(true);
    checkSchema(queryParameter(op, "fields"), "date,count");

    const path = `${cyclingRecords}?limit=1&fields=date,count&sort=date&order=asc`;
    const first = await get(path);
    const page = await checkResponse(op, first, 200);
    expect(page).toHaveProperty("data.length", 1);
    expect(page).toHaveProperty("meta.nextCursor", "1");

    const headers = { "if-none-match": tag(first) };

    const [cached, next] = await Promise.all([
      get(path, headers),
      get(`${path}&cursor=1`, headers),
    ]);

    await checkResponse(op, cached, 304);
    await checkResponse(op, next, 200);
    expect(tag(next)).not.toBe(tag(first));
  });

  test("declares grouped rows and supported sorting on both grouped routes", async () => {
    const [traffic, pedestrians] = await Promise.all([
      checkGroupedRoute("/api/v1/traffic/intersections"),
      checkGroupedRoute("/api/v1/pedestrians/counters"),
    ]);

    expect(traffic).toHaveProperty("data.0.name");
    expect(pedestrians).toHaveProperty("data.0.value");
  });

  test("validates catalogue, release metadata and locality responses", async () => {
    const paths = [
      ["/api/v1/status", "/api/v1/status"],
      ["/api/v1/sources", "/api/v1/sources?category=cycling"],
      ["/api/v1/datasets/{id}", "/api/v1/datasets/cycling-count"],
      ["/api/v1/datasets/{id}/schema", "/api/v1/datasets/cycling-count/schema"],
      [
        "/api/v1/datasets/{id}/versions",
        "/api/v1/datasets/cycling-count/versions",
      ],
      [
        "/api/v1/suburbs/{id}/statistics",
        "/api/v1/suburbs/hamilton-east/statistics",
      ],
      ["/api/v1/map/layers/{id}", "/api/v1/map/layers/playgrounds"],
    ] as const;

    const bodies = await Promise.all(
      paths.map(
        async ([contract, path]) =>
          await checkResponse(operation(contract), await get(path), 200)
      )
    );

    expect(bodies.every((body) => body !== null)).toBe(true);
  });

  test("describes statistics filters without advertising projection, sorting or pagination", async () => {
    const op = operation("/api/v1/datasets/{id}/statistics");
    expect(
      op.parameters
        .filter((parameter) => parameter.in === "query")
        .map(({ name }) => name)
    ).toStrictEqual(["startDate", "endDate", "suburb"]);

    const response = await get(
      "/api/v1/datasets/cycling-count/statistics?startDate=2020-10-01&endDate=2020-10-02"
    );

    expect(await checkResponse(op, response, 200)).toMatchObject({
      data: { records: 24 },
      meta: { dataset: "cycling-count" },
    });
  });

  test("validates POST query inputs and both result envelopes against the document", async () => {
    const input = { dataset: "cycling-count", aggregate: "count" };

    const comparison = {
      queries: [input, { dataset: "cycling-count", limit: 1 }],
    };

    const queryOp = operation(query, "post");
    const compareOp = operation(compare, "post");
    checkSchema(
      queryOp.requestBody?.content["application/json"]?.schema,
      input
    );
    checkSchema(
      compareOp.requestBody?.content["application/json"]?.schema,
      comparison
    );

    const [queried, compared] = await Promise.all([
      post(query, input),
      post(compare, comparison),
    ]);

    expect(await checkResponse(queryOp, queried, 200)).toHaveProperty(
      "data.0.value"
    );
    expect(await checkResponse(compareOp, compared, 200)).toHaveProperty(
      "data.1.meta.nextCursor",
      "1"
    );
  });

  test("rejects an undersized comparison in the document and at runtime", async () => {
    const op = operation(compare, "post");
    const tooFew = { queries: [{ dataset: "cycling-count" }] };
    const schema = op.requestBody?.content["application/json"]?.schema;
    expect(Exit.isFailure(validator(schema)(tooFew))).toBe(true);
    expect(
      await checkResponse(op, await post(compare, tooFew), 400)
    ).toHaveProperty("error.code", "invalid_query");
  });

  test("validates typed client errors and the matching response request IDs", async () => {
    const cases = [
      [downloads, `${cyclingDownload}?format=xml`, 400, "invalid_query"],
      [records, `${cyclingRecords}?limit=501`, 400, "invalid_query"],
      [records, `${cyclingRecords}?startDate=2020-10-01`, 400, "invalid_query"],
      [records, `${cyclingRecords}?limit=1&limit=2`, 400, "invalid_query"],
      [records, "/api/v1/datasets/does-not-exist/records", 404, "not_found"],
      [
        records,
        "/api/v1/datasets/hire-routes/records",
        422,
        "no_public_release",
      ],
    ] as const;

    const responses = await Promise.all(
      cases.map(async ([contract, path, status, code]) => {
        const response = await get(path);
        await checkError(operation(contract), response, status, code);

        return response.status;
      })
    );

    expect(responses).toStrictEqual([400, 400, 400, 400, 404, 422]);
  });

  test("documents internal failures as JSON with a request ID", async () => {
    const request = makeRequest("/api/v1/health");
    vi.spyOn(request, "url", "get").mockImplementation(() => {
      throw new Error("Synthetic read failure");
    });
    const response = await handleApi(request);
    expect(
      await checkResponse(operation("/api/v1/health"), response, 500)
    ).toMatchObject({
      requestId: response.headers.get("x-request-id"),
      error: { code: "internal" },
    });
  });
});
