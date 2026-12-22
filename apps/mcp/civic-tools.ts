import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { HccClient } from "../../packages/sdk/index.ts";
import { envelope, rowSchema } from "../../packages/sdk/schema.ts";
import {
  cityOverview,
  compareSuburbInput,
  compareSuburbs,
  comparisonRow,
  dataFreshness,
  freshnessEntry,
  overviewInput,
  overviewRow,
  suburbProfile,
} from "./civic.ts";
import { datasetId } from "./query.ts";
import type { SignalFor } from "./server.ts";
import { annotations, respond } from "./tools.ts";

export const registerCivicTools = (
  server: McpServer,
  client: HccClient,
  signalFor: SignalFor
) => {
  server.registerTool(
    "get_city_overview",
    {
      annotations,
      description:
        "Summarise Hamilton parking notices, issued amounts, pedestrian and cycling counter detections and traffic detector activations. Optionally give a local date window. Every measure carries its own published coverage.",
      inputSchema: overviewInput,
      outputSchema: envelope(
        z.strictObject({
          coverageNote: z.string(),
          measures: z.array(overviewRow),
        })
      ),
    },
    respond(
      signalFor,
      async (window, signal) => await cityOverview(client, window, signal)
    )
  );

  server.registerTool(
    "get_data_freshness",
    {
      annotations,
      description:
        "List source status, last successful refresh and expected cadence for approved datasets. Optionally select one dataset for release details. A missing cadence means it is unknown.",
      inputSchema: z.strictObject({ dataset: datasetId.optional() }),
      outputSchema: envelope(z.array(freshnessEntry)),
    },
    respond(
      signalFor,
      async ({ dataset }, signal) =>
        await dataFreshness(client, signal, dataset)
    )
  );

  server.registerTool(
    "get_suburb_profile",
    {
      annotations,
      description:
        "Read a published Hamilton locality profile and its source metadata. Use a locality slug such as hamilton-east.",
      inputSchema: z.strictObject({ suburb: datasetId }),
      outputSchema: envelope(rowSchema),
    },
    respond(
      signalFor,
      async ({ suburb }, signal) => await suburbProfile(client, suburb, signal)
    )
  );

  server.registerTool(
    "compare_suburbs",
    {
      annotations,
      description:
        "Compare one published measure in two to five Hamilton localities using the same date bounds. Defaults to parking notices by suburb, using complete published seven-day buckets. An empty selection has a null value.",
      inputSchema: compareSuburbInput,
      outputSchema: envelope(z.array(comparisonRow)),
    },
    respond(
      signalFor,
      async (query, signal) => await compareSuburbs(client, query, signal)
    )
  );
};
