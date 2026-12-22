import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { HccError } from "../../packages/sdk/index.ts";
import type { HccClient } from "../../packages/sdk/index.ts";
import { publicCatalogue, publicDataset } from "./access.ts";
import { dataFreshness, publicDownload, suburbProfile } from "./civic.ts";
import { datasetId } from "./query.ts";
import type { SignalFor } from "./server.ts";

const methodology = {
  timezone: "Pacific/Auckland",
  dates:
    "Use local calendar dates with an inclusive start and exclusive end. Compare matched windows and coverage.",
  gaps: "Missing data can reflect limited coverage or delayed publication. Check completeness, reporting period, freshness and dataset caveats.",
  citations:
    "Use the dataset publisher, source URL, release version, reporting period and units.",
};

const prompts = {
  parking_trends:
    "Summarise changes in Hamilton parking tickets and NZD amounts issued. Compare matched periods, report each measure separately and cite release coverage.",
  suburb_comparison:
    "Ask which suburbs, dataset and measure to compare. Use the same dates, units and data coverage and report uncertainty.",
  cbd_activity:
    "Summarise recorded CBD pedestrian activity. Use comparable operating counters and intervals. Describe gaps in coverage.",
  traffic_changes:
    "Compare measured traffic and explain site coverage and repeat detections. Identify whether counts are measured or modelled.",
  evidence_briefing:
    "Prepare a short civic data briefing. Cite publisher, source, release, dates, units and limitations for every claim.",
  stale_datasets:
    "Identify datasets marked historical or degraded. Distinguish a documented update interval from an observed last success.",
  reported_animal_complaints:
    "Summarise published animal complaints in the requested period and distinguish reported complaints from confirmed incidents.",
};

const resource = async <Value extends object>(
  uri: URL,
  read: () => Value | Promise<Value>
) => {
  try {
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(await read()),
        },
      ],
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new McpError(ErrorCode.InvalidParams, "Use a valid resource ID.");
    }

    if (error instanceof HccError && error.status === 404) {
      throw new McpError(ErrorCode.InvalidParams, "Resource is unavailable.");
    }

    throw new McpError(
      ErrorCode.InternalError,
      "Could not read the resource. Try a bounded dataset tool call."
    );
  }
};

const template = (uri: string) =>
  new ResourceTemplate(uri, { list: () => ({ resources: [] }) });

export const registerDiscovery = (
  server: McpServer,
  client: HccClient,
  signalFor: SignalFor
) => {
  server.registerResource(
    "datasets",
    "hccdata://datasets",
    { mimeType: "application/json" },
    async (uri, { signal }) =>
      await resource(
        uri,
        async () => await publicCatalogue(client, signalFor(signal))
      )
  );

  server.registerResource(
    "dataset",
    template("hccdata://datasets/{id}"),
    { mimeType: "application/json" },
    async (uri, { id }, { signal }) =>
      await resource(
        uri,
        async () =>
          await publicDataset(client, datasetId.parse(id), signalFor(signal))
      )
  );

  server.registerResource(
    "dataset-schema",
    template("hccdata://datasets/{id}/schema"),
    { mimeType: "application/json" },
    async (uri, { id }, { signal }) =>
      await resource(uri, async () => {
        const dataset = datasetId.parse(id);
        const requestSignal = signalFor(signal);
        await publicDataset(client, dataset, requestSignal);

        return await client.schema(dataset, { signal: requestSignal });
      })
  );

  server.registerResource(
    "suburb",
    template("hccdata://suburbs/{id}"),
    { mimeType: "application/json" },
    async (uri, { id }, { signal }) =>
      await resource(
        uri,
        async () =>
          await suburbProfile(client, datasetId.parse(id), signalFor(signal))
      )
  );

  server.registerResource(
    "dataset-status",
    template("hccdata://datasets/{id}/status"),
    { mimeType: "application/json" },
    async (uri, { id }, { signal }) =>
      await resource(
        uri,
        async () =>
          await dataFreshness(client, signalFor(signal), datasetId.parse(id))
      )
  );

  server.registerResource(
    "monthly-cycling-download",
    "hccdata://datasets/cycling-count/downloads/monthly",
    { mimeType: "application/json" },
    async (uri, { signal }) =>
      await resource(
        uri,
        async () =>
          await publicDownload(
            client,
            "cycling-count",
            "csv",
            signalFor(signal),
            "month"
          )
      )
  );

  server.registerResource(
    "sources",
    "hccdata://sources",
    { mimeType: "application/json" },
    async (uri, { signal }) =>
      await resource(uri, async () => {
        const result = await publicCatalogue(client, signalFor(signal));

        const data = result.data.map(
          ({ id, publisher, licence, attribution, sourceUrl }) => ({
            id,
            publisher,
            licence,
            attribution,
            sourceUrl,
          })
        );

        return { data, meta: result.meta };
      })
  );

  server.registerResource(
    "status",
    "hccdata://status",
    { mimeType: "application/json" },
    async (uri, { signal }) =>
      await resource(
        uri,
        async () => await dataFreshness(client, signalFor(signal))
      )
  );

  server.registerResource(
    "methodology",
    "hccdata://methodology",
    { mimeType: "application/json" },
    async (uri) => await resource(uri, () => methodology)
  );

  for (const [name, text] of Object.entries(prompts)) {
    server.registerPrompt(name, { description: text }, () => ({
      messages: [{ role: "user", content: { type: "text", text } }],
    }));
  }
};
