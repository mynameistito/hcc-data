import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { HccClient, HccResult } from "../../packages/sdk/index.ts";
import { filterDatasets, HccError } from "../../packages/sdk/index.ts";
import {
  datasetSchema,
  envelope,
  fieldSchema,
  metaSchema,
  recordsSchema,
  rowSchema,
} from "../../packages/sdk/schema.ts";
import { publicCatalogue, publicDataset } from "./access.ts";
import {
  downloadInfo,
  formatInput,
  grainInput,
  publicDownload,
} from "./civic.ts";
import { cursor, datasetId, pageSize, queryInput } from "./query.ts";
import type { SignalFor } from "./server.ts";

export const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const datasetList = envelope(z.array(datasetSchema));
const datasetInfo = envelope(datasetSchema);
const queryResult = envelope(z.array(rowSchema));
const withDataset = z.strictObject({ dataset: datasetId });

const errorResult = (error: HccError) => {
  if (error.code === "PAYLOAD_TOO_LARGE") {
    return "Result exceeds the response budget. Request fewer rows or fields.";
  }

  if (error.status === 429) {
    return `The API quota was reached. Retry after the cooldown${
      error.retryAfter === undefined ? "" : ` (${error.retryAfter})`
    }.`;
  }

  if (error.status !== undefined && error.status >= 500) {
    return "The data service is temporarily unavailable. Try again later.";
  }

  return error.message;
};

export const respond =
  <Args>(
    signalFor: SignalFor,
    read: (args: Args, signal: AbortSignal) => Promise<HccResult<unknown>>
  ) =>
  async (args: Args, context: { signal: AbortSignal }) => {
    try {
      const result = await read(args, signalFor(context.signal));

      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: { ...result },
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text:
              error instanceof HccError
                ? errorResult(error)
                : "Unable to complete the request. Try again or contact the service operator.",
          },
        ],
        isError: true,
      };
    }
  };

export const registerTools = (
  server: McpServer,
  client: HccClient,
  signalFor: SignalFor
) => {
  server.registerTool(
    "list_datasets",
    {
      description:
        "List datasets approved for MCP with source, permissions, status and caveats.",
      inputSchema: z.strictObject({}),
      outputSchema: datasetList,
      annotations,
    },
    respond(
      signalFor,
      async (_args, signal) => await publicCatalogue(client, signal)
    )
  );

  server.registerTool(
    "search_datasets",
    {
      description:
        "Search the approved catalogue by dataset ID, name, category, description or publisher.",
      inputSchema: z.strictObject({ term: z.string().trim().min(1).max(120) }),
      outputSchema: datasetList,
      annotations,
    },
    respond(signalFor, async ({ term }, signal) => {
      const result = await publicCatalogue(client, signal);

      return { ...result, data: filterDatasets(result.data, term) };
    })
  );

  server.registerTool(
    "get_dataset",
    {
      description:
        "Read dataset fields, source, licence, freshness, units, caveats and release metadata before querying.",
      inputSchema: withDataset,
      outputSchema: datasetInfo,
      annotations,
    },
    respond(
      signalFor,
      async ({ dataset }, signal) =>
        await publicDataset(client, dataset, signal)
    )
  );

  server.registerTool(
    "get_dataset_records",
    {
      description:
        "Read one page of approved rows. Pass meta.nextCursor unchanged to fetch the next page.",
      inputSchema: withDataset.extend({
        cursor: cursor.optional(),
        limit: pageSize.default(25),
      }),
      outputSchema: recordsSchema,
      annotations,
    },
    respond(signalFor, async ({ dataset, ...page }, signal) => {
      await publicDataset(client, dataset, signal);

      return await client.records(dataset, { ...page, signal });
    })
  );

  server.registerTool(
    "query_dataset",
    {
      description:
        "Query or aggregate approved rows. Supply both Hamilton dates with an exclusive end date. Aggregate values use the value field. Defaults to 25 rows, maximum 100.",
      inputSchema: queryInput,
      outputSchema: queryResult,
      annotations,
    },
    respond(signalFor, async (query, signal) => {
      await publicDataset(client, query.dataset, signal);

      return await client.query(
        { ...query, limit: query.limit ?? 25 },
        { signal }
      );
    })
  );

  server.registerTool(
    "compare_datasets",
    {
      description:
        "Run two to five approved queries. Use the same units and matching coverage for period or suburb comparisons.",
      inputSchema: z.strictObject({
        queries: z.array(queryInput).min(2).max(5),
      }),
      outputSchema: envelope(z.array(queryResult)),
      annotations,
    },
    respond(signalFor, async ({ queries }, signal) => {
      const ids = new Set(queries.map(({ dataset }) => dataset));
      await Promise.all(
        [...ids].map(async (id) => await publicDataset(client, id, signal))
      );

      return await client.compare(
        queries.map((query) => ({ ...query, limit: query.limit ?? 25 })),
        { signal }
      );
    })
  );

  server.registerTool(
    "get_dataset_schema",
    {
      description:
        "Read the public fields and their observed types for a dataset.",
      inputSchema: withDataset,
      outputSchema: envelope(
        z.object({ fields: z.array(fieldSchema), schemaVersion: z.string() })
      ),
      annotations,
    },
    respond(signalFor, async ({ dataset }, signal) => {
      await publicDataset(client, dataset, signal);

      return await client.schema(dataset, { signal });
    })
  );

  server.registerTool(
    "get_dataset_versions",
    {
      description:
        "Read versions exposed by the public API and their provenance.",
      inputSchema: withDataset,
      outputSchema: envelope(z.array(metaSchema)),
      annotations,
    },
    respond(signalFor, async ({ dataset }, signal) => {
      await publicDataset(client, dataset, signal);

      return await client.versions(dataset, { signal });
    })
  );

  server.registerTool(
    "get_download_url",
    {
      description:
        "Link to an authorised export. Use cycling-count, csv and grain month for partial calendar-month cycling totals.",
      inputSchema: withDataset.extend({
        format: formatInput.default("csv"),
        grain: grainInput.optional(),
      }),
      outputSchema: envelope(downloadInfo),
      annotations,
    },
    respond(
      signalFor,
      async ({ dataset, format, grain }, signal) =>
        await publicDownload(client, dataset, format, signal, grain)
    )
  );
};
