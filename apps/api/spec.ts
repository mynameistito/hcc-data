import { Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

import { compareSchema, querySchema } from "../../packages/core/contracts.ts";

const nullableString = Schema.NullOr(Schema.String);
const strings = Schema.Array(Schema.String);
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const cell = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Null,
]);

const row = Schema.Record(Schema.String, cell);
const rows = Schema.Array(row);

const datePeriod = Schema.Struct({
  startDate: nullableString,
  endDate: nullableString,
});

const timezone = Schema.Literal("Pacific/Auckland");
const serviceMeta = Schema.Struct({ timezone });

const status = Schema.Literals([
  "discovered",
  "documented",
  "verified",
  "active",
  "historical",
  "degraded",
  "unavailable",
  "superseded",
  "restricted",
  "excluded",
]);

const dataset = Schema.Struct({
  status,
  id: Schema.String,
  name: Schema.String,
  category: Schema.String,
  description: Schema.String,
  publisher: Schema.String,
  sourceUrl: Schema.String,
  endpoint: Schema.String,
  type: Schema.String,
  licence: nullableString,
  attribution: Schema.String,
  caveats: strings,
  units: Schema.String,
  fields: strings,
  privacy: Schema.Literals(["public", "aggregate", "restricted"]),
  permissions: Schema.Struct({
    web: Schema.Boolean,
    api: Schema.Boolean,
    mcp: Schema.Boolean,
    export: Schema.Boolean,
  }),
  geography: Schema.optional(Schema.String),
  itemId: Schema.optional(Schema.String),
  layer: Schema.optional(Schema.Int),
  editTime: Schema.optional(nullableString),
  lastAttempt: Schema.optional(nullableString),
  lastSuccess: Schema.optional(nullableString),
  expectedInterval: Schema.optional(nullableString),
  count: Schema.optional(Schema.NullOr(count)),
  keys: Schema.optional(strings),
  crs: Schema.optional(Schema.String),
  schemaVersion: Schema.optional(Schema.String),
  completeness: Schema.optional(nullableString),
  coverageEnd: Schema.optional(nullableString),
  coverageStart: Schema.optional(nullableString),
  sourceCount: Schema.optional(Schema.NullOr(count)),
  licenceEvidenceUrl: Schema.optional(Schema.String),
  licenceEvidence: Schema.optional(Schema.String),
  licenceUrl: Schema.optional(nullableString),
  publisherTable: Schema.optional(Schema.String),
  references: Schema.optional(strings),
  sourceKeys: Schema.optional(strings),
  sensitiveFields: Schema.optional(strings),
}).annotate({ identifier: "Dataset" });

const releaseMeta = Schema.Struct({
  timezone,
  dataset: Schema.String,
  version: nullableString,
  source: Schema.String,
  sourceUrl: Schema.String,
  attribution: Schema.String,
  licence: nullableString,
  licenceEvidence: Schema.String,
  editedAt: nullableString,
  references: strings,
  units: Schema.String,
  caveats: strings,
  geography: Schema.String,
  updatedAt: nullableString,
  reportingPeriod: Schema.NullOr(datePeriod),
  completeness: nullableString,
  freshness: status,
  stale: Schema.NullOr(Schema.Boolean),
}).annotate({ identifier: "ReleaseMetadata" });

const pageMeta = releaseMeta
  .mapFields((fields) => ({
    ...fields,
    total: count,
    nextCursor: nullableString.annotate({
      description:
        "Use this cursor with the same query while the release version is unchanged. Null indicates the last page.",
    }),
    requestedPeriod: datePeriod,
  }))
  .annotate({ identifier: "PageMetadata" });

const statusEntry = releaseMeta
  .mapFields((fields) => ({
    ...fields,
    expectedInterval: nullableString,
    lastSuccess: nullableString,
    lastAttempt: nullableString,
    available: Schema.Boolean,
  }))
  .annotate({ identifier: "DatasetStatus" });

const statistics = Schema.Struct({
  records: count,
  latest: Schema.optional(Schema.NullOr(row)),
  aggregation: Schema.optional(Schema.String),
  count: Schema.optional(Schema.Finite),
  amount: Schema.optional(Schema.Finite),
  distanceKm: Schema.optional(Schema.Finite),
}).annotate({ identifier: "DatasetStatistics" });

const envelope = <Data extends Schema.Top, Meta extends Schema.Top>(
  data: Data,
  meta: Meta
) => Schema.Struct({ data, meta });

const serviceResult = <Data extends Schema.Top>(data: Data) =>
  envelope(data, serviceMeta);

const releaseResult = <Data extends Schema.Top>(data: Data) =>
  envelope(data, releaseMeta);

const page = envelope(rows, pageMeta);
const statisticResult = releaseResult(statistics);
const datasetList = serviceResult(Schema.Array(dataset));
const datasetDetail = releaseResult(dataset);

const groupedPage = envelope(
  Schema.Array(
    Schema.Struct({
      name: cell,
      value: Schema.NullOr(Schema.Finite),
    })
  ),
  pageMeta
);

const commonHeaders = { "x-request-id": Schema.String };

const uncachedHeaders = {
  ...commonHeaders,
  "cache-control": Schema.Literal("no-store"),
};

const cacheHeaders = {
  ...commonHeaders,
  etag: Schema.String,
  "cache-control": Schema.String,
};

const conditional = {
  headers: {
    "if-none-match": Schema.optional(
      Schema.String.annotate({
        description:
          "Send the ETag from a prior response for the same URL and representation.",
      })
    ),
  },
};

const notModified = HttpApiSchema.WithHeaders(
  HttpApiSchema.Empty(304).annotate({ description: "Not modified" }),
  cacheHeaders
);

const cached = <Body extends Schema.Top>(body: Body) =>
  [HttpApiSchema.WithHeaders(body, cacheHeaders), notModified] as const;

const uncached = <Body extends Schema.Top>(body: Body) =>
  HttpApiSchema.WithHeaders(body, uncachedHeaders);

const problem = <Code extends string>(
  statusCode: number,
  code: Code,
  description: string
) =>
  Schema.Struct({
    requestId: Schema.String,
    error: Schema.Struct({
      code: Schema.Literal(code),
      message: Schema.String,
    }),
  })
    .annotate({ description })
    .pipe(HttpApiSchema.status(statusCode));

const failure = <Problem extends Schema.Top>(body: Problem) =>
  HttpApiSchema.WithHeaders(body, uncachedHeaders);

const invalidQuery = failure(
  problem(400, "invalid_query", "Invalid request or unsupported query options.")
);

const notFound = failure(problem(404, "not_found", "Resource not found."));

const noRelease = failure(
  problem(422, "no_public_release", "No approved release is available.")
);

const readErrors = [invalidQuery, notFound, noRelease] as const;

const commonErrors = [
  failure(
    problem(405, "method", "HTTP method is unsupported for this resource.")
  ),
  failure(
    problem(
      413,
      "too_large",
      "URL, request body or response exceeds its byte limit."
    )
  ),
  HttpApiSchema.WithHeaders(problem(429, "quota", "Request quota exceeded."), {
    ...uncachedHeaders,
    "retry-after": Schema.Literal("60"),
  }),
  failure(problem(500, "internal", "Unable to read this release.")),
] as const;

const idParams = { id: Schema.String };
const optionalString = Schema.optional(Schema.String);

const catalogueQuery = {
  q: optionalString,
  category: optionalString,
  publisher: optionalString,
  licence: optionalString,
  status: optionalString,
};

const queryFields = querySchema.fields;

const dateSelection = {
  startDate: queryFields.startDate.annotate({
    description:
      "Inclusive Auckland calendar date. Supply both dates for a range of at most 3,660 days.",
  }),
  endDate: queryFields.endDate.annotate({
    description:
      "Exclusive Auckland calendar date. Supply both dates for a range of at most 3,660 days.",
  }),
};

const selection = {
  ...dateSelection,
  suburb: Schema.optional(
    Schema.String.check(Schema.isMaxLength(4096)).annotate({
      description: "Exact suburb label, where suburb is a public field.",
    })
  ),
};

const pageLimit = Schema.required(queryFields.limit).annotate({
  description: "Page size from 1 to 500. Defaults to 100.",
  default: 100,
});

const paging = {
  limit: Schema.optional(pageLimit),
  cursor: queryFields.cursor.annotate({
    description: "Cursor from the previous page of the same query and release.",
  }),
  order: queryFields.order,
};

const fields = Schema.String.check(
  Schema.isPattern(/^[^,]{1,120}(?:,[^,]{1,120}){0,47}$/u),
  Schema.makeFilter(
    (input) =>
      Schema.is(queryFields.fields)(input.split(",")) ||
      "Use distinct public fields."
  )
);

const recordsQuery = {
  ...selection,
  ...paging,
  fields: Schema.optional(
    fields.annotate({
      description:
        "Comma-separated, distinct public field names. Omit for aggregate results.",
    })
  ),
  aggregate: Schema.optional(
    Schema.Literal("count").annotate({
      description:
        "Count matched rows. Use POST /api/v1/query for other aggregates or grouping.",
    })
  ),
  sort: queryFields.sort.annotate({
    description: "Public field name, or value when aggregate=count.",
  }),
};

const groupedQuery = {
  ...dateSelection,
  ...paging,
  sort: Schema.optional(Schema.Literals(["name", "value"])),
};

const groupedDescription =
  "Sum count by name. Defaults to sorting by value in descending order.";

const domainRoute = <
  const Name extends string,
  const Path extends string,
  Query extends Schema.Struct.Fields,
  Body extends Schema.Top,
>(
  name: Name,
  path: Path,
  datasetId: string,
  query: Query,
  body: Body
) => ({
  path,
  datasetId,
  endpoint: HttpApiEndpoint.get(name, `/api/v1/${path}`, {
    ...conditional,
    query,
    success: cached(body),
    error: [...commonErrors, ...readErrors],
  }),
});

const domainRoutes = [
  domainRoute(
    "parking-summary",
    "parking/summary",
    "parking",
    selection,
    statisticResult
  ),
  domainRoute(
    "parking-trends",
    "parking/trends",
    "parking",
    recordsQuery,
    page
  ),
  domainRoute(
    "parking-streets",
    "parking/streets",
    "parking-streets",
    recordsQuery,
    page
  ),
  domainRoute(
    "parking-suburbs",
    "parking/suburbs",
    "parking-suburbs",
    recordsQuery,
    page
  ),
  domainRoute(
    "parking-offences",
    "parking/offences",
    "parking-offences",
    recordsQuery,
    page
  ),
  domainRoute(
    "traffic-summary",
    "traffic/summary",
    "traffic-detectors",
    selection,
    statisticResult
  ),
  domainRoute(
    "traffic-intersections",
    "traffic/intersections",
    "traffic-detectors",
    groupedQuery,
    groupedPage.annotate({ description: groupedDescription })
  ),
  domainRoute(
    "traffic-routes",
    "traffic/routes",
    "traffic-routes",
    recordsQuery,
    page
  ),
  domainRoute(
    "pedestrians-summary",
    "pedestrians/summary",
    "pedestrian-count",
    selection,
    statisticResult
  ),
  domainRoute(
    "pedestrians-counters",
    "pedestrians/counters",
    "pedestrian-count",
    groupedQuery,
    groupedPage.annotate({ description: groupedDescription })
  ),
  domainRoute(
    "cycling-summary",
    "cycling/summary",
    "cycling-count",
    selection,
    statisticResult
  ),
  domainRoute(
    "micromobility-summary",
    "micromobility/summary",
    "hire-trips",
    selection,
    statisticResult
  ),
  domainRoute(
    "animals-summary",
    "animals/summary",
    "dog-registrations",
    selection,
    statisticResult
  ),
  domainRoute(
    "animals-complaints",
    "animals/complaints",
    "dog-complaints",
    recordsQuery,
    page
  ),
  domainRoute(
    "food-safety-summary",
    "food-safety/summary",
    "food-premises",
    selection,
    statisticResult
  ),
  domainRoute(
    "food-safety-inspections",
    "food-safety/inspections",
    "food-verifications",
    recordsQuery,
    page
  ),
  domainRoute(
    "council-summary",
    "council/summary",
    "council-evidence",
    selection,
    statisticResult
  ),
  domainRoute(
    "economy-summary",
    "economy/summary",
    "business-locations",
    selection,
    statisticResult
  ),
];

export const domains = new Map<string, string>(
  domainRoutes.map(({ path, datasetId }) => [path, datasetId])
);

const downloadJson = releaseResult(
  Schema.Union([
    strings.annotate({
      description: "Available download URLs when format is omitted.",
    }),
    rows.annotate({ description: "All approved rows when format=json." }),
  ])
);

const downloadCsv = Schema.String.pipe(
  HttpApiSchema.asText({ contentType: "text/csv" })
);

const downloadHeaders = {
  "content-disposition": Schema.optional(
    Schema.String.annotate({
      description: "Attachment filename for an explicit format.",
    })
  ),
  link: Schema.optional(
    Schema.String.annotate({
      description: "Publisher source and dataset links for an explicit format.",
    })
  ),
};

const queryDescription =
  "Use public dataset fields and supply dates together. The Auckland date range has an exclusive end and a maximum span of 3,660 days. Aggregate queries use groupBy for dimensions and sort by a group field or value.";

const group = HttpApiGroup.make("public").add(
  HttpApiEndpoint.get("root", "/api/v1", {
    ...conditional,
    success: cached(
      serviceResult(
        Schema.Struct({
          name: Schema.Literal("HCC-Data"),
          version: Schema.Literal("v1"),
          endpoints: strings,
          documentation: Schema.String,
        })
      )
    ),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("health", "/api/v1/health", {
    ...conditional,
    success: cached(
      serviceResult(
        Schema.Struct({
          status: Schema.Literal("ok"),
          datasets: count,
          available: count,
        })
      )
    ),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("status", "/api/v1/status", {
    ...conditional,
    success: cached(serviceResult(Schema.Array(statusEntry))),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("sources", "/api/v1/sources", {
    ...conditional,
    query: catalogueQuery,
    success: cached(datasetList),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("suburbs", "/api/v1/suburbs", {
    ...conditional,
    query: recordsQuery,
    success: cached(page),
    error: [...commonErrors, ...readErrors],
  }),
  HttpApiEndpoint.get("map-layers", "/api/v1/map/layers", {
    ...conditional,
    success: cached(datasetList),
    error: commonErrors,
  }),
  ...domainRoutes.map(({ endpoint }) => endpoint),
  HttpApiEndpoint.get("search", "/api/v1/search", {
    ...conditional,
    query: catalogueQuery,
    success: cached(datasetList),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("datasets", "/api/v1/datasets", {
    ...conditional,
    query: catalogueQuery,
    success: cached(datasetList),
    error: commonErrors,
  }),
  HttpApiEndpoint.get("dataset", "/api/v1/datasets/:id", {
    ...conditional,
    params: idParams,
    success: cached(datasetDetail),
    error: [...commonErrors, notFound],
  }),
  HttpApiEndpoint.get("schema", "/api/v1/datasets/:id/schema", {
    ...conditional,
    params: idParams,
    success: cached(
      releaseResult(
        Schema.Struct({
          fields: Schema.Array(
            Schema.Struct({
              name: Schema.String,
              exampleType: Schema.Literals([
                "number",
                "boolean",
                "string",
                "null",
              ]),
            })
          ),
          schemaVersion: Schema.String,
        })
      )
    ),
    error: [...commonErrors, notFound],
  }),
  HttpApiEndpoint.get("records", "/api/v1/datasets/:id/records", {
    ...conditional,
    params: idParams,
    query: recordsQuery,
    success: cached(page),
    error: [...commonErrors, ...readErrors],
  }),
  HttpApiEndpoint.get("statistics", "/api/v1/datasets/:id/statistics", {
    ...conditional,
    params: idParams,
    query: selection,
    success: cached(statisticResult),
    error: [...commonErrors, ...readErrors],
  }),
  HttpApiEndpoint.get("versions", "/api/v1/datasets/:id/versions", {
    ...conditional,
    params: idParams,
    success: cached(releaseResult(Schema.Array(releaseMeta))),
    error: [...commonErrors, notFound],
  }),
  HttpApiEndpoint.get("downloads", "/api/v1/datasets/:id/downloads", {
    ...conditional,
    params: idParams,
    query: {
      format: Schema.optional(Schema.Literals(["csv", "json"])),
      grain: Schema.optional(
        Schema.Literal("month").annotate({
          description: "Partial observed months for cycling-count CSV only.",
        })
      ),
    },
    success: [
      HttpApiSchema.WithHeaders(downloadJson, {
        ...cacheHeaders,
        ...downloadHeaders,
      }),
      downloadCsv,
      HttpApiSchema.WithHeaders(
        HttpApiSchema.Empty(304).annotate({ description: "Not modified" }),
        { ...cacheHeaders, ...downloadHeaders }
      ),
    ],
    error: [
      ...commonErrors,
      ...readErrors,
      failure(problem(403, "no_export", "Export is not authorised.")),
    ],
  }).annotate(
    OpenApi.Description,
    "Omit format to list download URLs. Use format=json to download all approved rows with metadata, or format=csv for UTF-8 CSV."
  ),
  HttpApiEndpoint.get("suburb", "/api/v1/suburbs/:id", {
    ...conditional,
    params: idParams,
    success: cached(releaseResult(row)),
    error: [...commonErrors, notFound, noRelease],
  }),
  HttpApiEndpoint.get("suburbStatistics", "/api/v1/suburbs/:id/statistics", {
    ...conditional,
    params: idParams,
    success: cached(releaseResult(Schema.Array(statisticResult))),
    error: [...commonErrors, notFound, noRelease],
  }),
  HttpApiEndpoint.get("layer", "/api/v1/map/layers/:id", {
    ...conditional,
    params: idParams,
    success: cached(datasetDetail),
    error: [...commonErrors, notFound],
  }),
  HttpApiEndpoint.post("query", "/api/v1/query", {
    success: uncached(page),
    error: [...commonErrors, ...readErrors],
    payload: querySchema,
  }).annotate(OpenApi.Description, queryDescription),
  HttpApiEndpoint.post("compare", "/api/v1/compare", {
    success: uncached(serviceResult(Schema.Array(page))),
    error: [...commonErrors, ...readErrors],
    payload: compareSchema,
  }).annotate(
    OpenApi.Description,
    `Compare two to five queries. ${queryDescription}`
  )
);

export const api = HttpApi.make("hcc")
  .add(group)
  .annotate(OpenApi.Title, "HCC-Data public reads")
  .annotate(OpenApi.Version, "1.0.0");

const numericPageLimit = Schema.toJsonSchemaDocument(pageLimit).schema;

export const openApi = () => {
  const document = OpenApi.fromApi(api);

  for (const path of Object.values(document.paths)) {
    const limit = path.get?.parameters.find(
      (parameter) => parameter.in === "query" && parameter.name === "limit"
    );

    if (limit) {
      // OpenAPI serializes integer query parameters as strings on the wire.
      limit.schema = { ...numericPageLimit };
    }
  }

  return document;
};
