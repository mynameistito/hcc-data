import { Predicate, Schema } from "effect";

import { decodeQuery, decodeCompare } from "../../packages/core/contracts.ts";
import type { ReadQuery } from "../../packages/core/contracts.ts";
import { csv } from "../../packages/core/csv.ts";
import {
  invalid,
  queryRows,
  ReadError,
  selectRows,
} from "../../packages/core/query.ts";
import type { Dataset, Query } from "../../packages/core/types.ts";
import {
  catalogue,
  describe,
  inspect,
  layers,
  listed,
  locality,
  metaFor,
  missing,
  requireRelease,
  schemaFor,
  statistics,
} from "./catalogue.ts";
import { domains, openApi } from "./spec.ts";

type SummaryValue =
  | string
  | number
  | null
  | readonly string[]
  | ReturnType<typeof schemaFor>;

type Payload =
  | Dataset
  | Record<string, SummaryValue>
  | ReturnType<typeof statistics>
  | readonly unknown[];

const respond = (data: Payload, meta?: ReturnType<typeof metaFor>) =>
  Response.json({ data, meta: meta ?? { timezone: "Pacific/Auckland" } });

const runQuery = (query: ReadQuery) => {
  const source = describe(query.dataset);
  const { data, ...page } = queryRows(requireRelease(source), query);

  return {
    data,
    meta: {
      ...metaFor(source),
      ...page,
      requestedPeriod: {
        startDate: query.startDate ?? null,
        endDate: query.endDate ?? null,
      },
    },
  };
};

const validate = <T>(decode: () => T) => {
  try {
    return decode();
  } catch (error) {
    if (Schema.isSchemaError(error) || error instanceof SyntaxError) {
      return invalid("Check the request against /openapi.json.");
    }

    throw error;
  }
};

const readBody = async (request: Request) => {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim() !==
    "application/json"
  ) {
    return invalid("Use application/json.");
  }

  if (!request.body) {
    return invalid("A JSON body is required.");
  }

  let size = 0;
  let body = "";
  const decoder = new TextDecoder();

  for await (const chunk of request.body) {
    size += chunk.byteLength;

    if (size > 16_384) {
      throw new ReadError({
        status: 413,
        code: "too_large",
        message: "Request exceeds 16 KiB.",
      });
    }

    body += decoder.decode(chunk, { stream: true });
  }

  return body + decoder.decode();
};

export const post = async (request: Request, path: string) => {
  const text = await readBody(request);

  if (path === "query") {
    return Response.json(
      runQuery(validate(() => decodeQuery(JSON.parse(text))))
    );
  }

  const { queries } = validate(() => decodeCompare(JSON.parse(text)));

  if (queries.length < 2 || queries.length > 5) {
    return invalid("Compare two to five queries.");
  }

  return respond(queries.map(runQuery));
};

const readOptions = (dataset: string, params: URLSearchParams) => {
  const search = Object.fromEntries(params);
  const { limit, fields, suburb, ...rest } = search;

  if (
    Object.hasOwn(rest, "dataset") ||
    params.size !== Object.keys(search).length
  ) {
    return invalid("Duplicate or reserved parameter.");
  }

  const input: Query = { ...rest, dataset };

  if (limit !== undefined) {
    input.limit = Number(limit);
  }

  if (fields !== undefined) {
    input.fields = fields.split(",");
  }

  if (suburb !== undefined) {
    input.filters = { suburb };
  }

  return validate(() => decodeQuery(input));
};

const monthlyCycling = (source: Dataset) => {
  const release = requireRelease(source);

  const groups = new Map<
    string,
    { count: number; dates: Set<string>; sites: Set<number> }
  >();

  for (const row of release.rows) {
    if (
      !Predicate.isString(row.date) ||
      !Predicate.isNumber(row.count) ||
      !Predicate.isNumber(row.counterId)
    ) {
      return invalid("Incomplete counter observation.");
    }

    const month = row.date.slice(0, 7);

    const group = groups.get(month) ?? {
      count: 0,
      dates: new Set<string>(),
      sites: new Set<number>(),
    };

    group.count += row.count;
    group.dates.add(row.date);
    group.sites.add(row.counterId);
    groups.set(month, group);
  }

  return Array.from(groups, ([month, group]) => ({
    month,
    count: group.count,
    observedDays: group.dates.size,
    counters: group.sites.size,
    coverage: "Selected observation days only",
    unit: "detections",
    version: release.version,
    source: source.sourceUrl,
    attribution: source.attribution,
    licence: source.licence,
  }));
};

const download = (source: Dataset, params: URLSearchParams) => {
  const format = params.get("format");
  const grain = params.get("grain");

  if ([...params.keys()].some((key) => key !== "format" && key !== "grain")) {
    return invalid("Downloads cover the entire published release.");
  }

  if (
    grain !== null &&
    (grain !== "month" || format !== "csv" || source.id !== "cycling-count")
  ) {
    return invalid(
      "Monthly downloads are available for cycling-count CSV only."
    );
  }

  const release = requireRelease(source);
  const meta = metaFor(source);

  if (!source.permissions.export) {
    throw new ReadError({
      status: 403,
      code: "no_export",
      message: "Export is not authorised.",
    });
  }

  if (format === null) {
    return respond(
      ["csv", "json"].map(
        (type) => `/api/v1/datasets/${source.id}/downloads?format=${type}`
      ),
      meta
    );
  }

  if (format !== "json" && format !== "csv") {
    return invalid("Use csv or json.");
  }

  return new Response(
    format === "csv"
      ? csv(grain === "month" ? monthlyCycling(source) : release.rows)
      : JSON.stringify({ data: release.rows, meta }),
    {
      headers: {
        "content-disposition": `attachment; filename="${source.id}${grain === "month" ? "-monthly" : ""}.${format}"`,
        "content-type":
          format === "csv" ? "text/csv; charset=utf-8" : "application/json",
        link: `<${source.sourceUrl}>; rel="describedby", </api/v1/datasets/${source.id}>; rel="about"`,
      },
    }
  );
};

const datasetRead = (
  id: string,
  part: string | undefined,
  params: URLSearchParams
) => {
  const source = describe(id);
  const release = inspect(source);
  const meta = metaFor(source);

  switch (part) {
    case undefined: {
      return respond(source, meta);
    }

    case "schema": {
      return respond(
        {
          fields: schemaFor(release),
          schemaVersion: source.schemaVersion ?? "1",
        },
        meta
      );
    }

    case "versions": {
      return respond(release ? [meta] : [], meta);
    }

    case "downloads": {
      return download(source, params);
    }

    case "records": {
      return Response.json(runQuery(readOptions(id, params)));
    }

    case "statistics": {
      return respond(
        statistics(
          selectRows(requireRelease(source).rows, readOptions(id, params)),
          id
        ),
        meta
      );
    }

    default: {
      throw missing();
    }
  }
};

const domainRead = (path: string, id: string, params: URLSearchParams) => {
  const source = describe(id);
  const query = readOptions(id, params);

  if (path.endsWith("/summary")) {
    return respond(
      statistics(selectRows(requireRelease(source).rows, query), id),
      metaFor(source)
    );
  }

  if (["traffic/intersections", "pedestrians/counters"].includes(path)) {
    return Response.json(
      runQuery({
        ...query,
        measure: "count",
        groupBy: ["name"],
        aggregate: "sum",
        sort: query.sort ?? "value",
        order: query.order ?? "desc",
      })
    );
  }

  return Response.json(runQuery(query));
};

const lookup = (path: string, params: URLSearchParams) => {
  const [head, id, part, extra] = path.split("/");

  if (extra !== undefined || id === undefined) {
    throw missing();
  }

  if (head === "datasets") {
    return datasetRead(id, part, params);
  }

  if (head === "suburbs" && (part === undefined || part === "statistics")) {
    return Response.json(locality(id, part === "statistics"));
  }

  if (
    head === "map" &&
    id === "layers" &&
    layers().some((item) => item.id === part)
  ) {
    return datasetRead(part ?? "", undefined, params);
  }

  throw missing();
};

export const get = (path: string, params: URLSearchParams) => {
  const id = domains.get(path);

  if (id !== undefined) {
    return domainRead(path, id, params);
  }

  switch (path) {
    case "": {
      return respond({
        name: "HCC-Data",
        version: "v1",
        endpoints: Object.keys(openApi().paths),
        documentation: "/developers/api",
      });
    }

    case "health": {
      return respond({
        status: "ok",
        datasets: listed().length,
        available: listed().filter((item) => item.available).length,
      });
    }

    case "status": {
      return respond(listed());
    }

    case "sources":
    case "datasets":
    case "search": {
      return respond(catalogue(params));
    }

    case "suburbs": {
      return datasetRead("suburbs", "records", params);
    }

    case "map/layers": {
      return respond(layers());
    }

    default: {
      return lookup(path, params);
    }
  }
};
