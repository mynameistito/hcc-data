import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import { z } from "zod";

import { handleApi } from "../api/index.ts";
import { comparisonRow, overviewRow } from "./civic.ts";
import { handleMcp } from "./index.ts";

const origin = "http://localhost:3000";
const publishedWindow = { endDate: "2026-12-17", startDate: "2026-12-10" };
const clients: Client[] = [];

const connect = async () => {
  const client = new Client({ name: "hcc-data-civic-test", version: "1.0.0" });
  clients.push(client);

  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp", origin), {
      fetch: async (input, init) =>
        await handleMcp(new Request(input, init), handleApi),
    })
  );

  return client;
};

describe("civic MCP tools on public REST", () => {
  afterEach(async () => {
    await Promise.all(
      clients.splice(0).map(async (client) => {
        await client.close();
      })
    );
  });

  test("matches overview cycling totals against REST and retains provenance", async () => {
    const client = await connect();

    const overview = await client.callTool({
      arguments: publishedWindow,
      name: "get_city_overview",
    });

    const response = await handleApi(
      new Request(new URL("/api/v1/query", origin), {
        body: JSON.stringify({
          ...publishedWindow,
          aggregate: "sum",
          dataset: "cycling-count",
          limit: 1,
          measure: "count",
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      })
    );

    const reference = z
      .object({
        data: z.array(z.object({ value: z.number() })),
        meta: z.object({ version: z.string(), sourceUrl: z.string() }),
      })
      .parse(await response.json());

    const result = z
      .object({ data: z.object({ measures: z.array(overviewRow) }) })
      .parse(overview.structuredContent);

    expect(result.data.measures).toHaveLength(5);
    expect(
      result.data.measures.find(({ dataset }) => dataset === "cycling-count")
    ).toMatchObject({
      dataset: "cycling-count",
      label: "Cycling counter detections",
      meta: reference.meta,
      units: "detections",
      value: reference.data[0]?.value,
    });
  });

  test("returns approved freshness without implying a cadence", async () => {
    const client = await connect();

    const freshness = await client.callTool({
      arguments: { dataset: "cycling-count" },
      name: "get_data_freshness",
    });

    const status = await client.readResource({
      uri: "hccdata://datasets/cycling-count/status",
    });

    await expect(
      client.readResource({ uri: "hccdata://datasets/hire-routes/status" })
    ).rejects.toThrow("unavailable");
    expect(freshness.structuredContent).toMatchObject({
      data: [{ expectedInterval: null, id: "cycling-count", status: "active" }],
    });
    expect(status.contents[0]).toMatchObject({
      text: JSON.stringify(freshness.structuredContent),
    });
  });

  test("reads a real suburb profile and compares missing and published parking groups", async () => {
    const client = await connect();

    const profile = await client.callTool({
      arguments: { suburb: "hamilton-east" },
      name: "get_suburb_profile",
    });

    const response = await handleApi(
      new Request(new URL("/api/v1/suburbs/hamilton-east", origin))
    );

    const publishedProfile = z
      .object({
        data: z.object({ name: z.string() }),
        meta: z.object({ sourceUrl: z.string() }),
      })
      .parse(await response.json());

    const comparison = await client.callTool({
      arguments: { ...publishedWindow, suburbs: ["dinsdale", "frankton"] },
      name: "compare_suburbs",
    });

    const result = z
      .object({ data: z.array(comparisonRow) })
      .parse(comparison.structuredContent);

    expect(profile.structuredContent).toMatchObject(publishedProfile);
    expect(result.data[0]).toMatchObject({
      label: "Dinsdale",
      suburb: "dinsdale",
      value: null,
    });
    expect(result.data[1]).toMatchObject({
      label: "Frankton",
      suburb: "frankton",
    });
    expect(result.data[1]?.value).toBeGreaterThan(0);
  });

  test("returns a working monthly cycling CSV with partial-day metadata", async () => {
    const client = await connect();

    const download = await client.callTool({
      arguments: { dataset: "cycling-count", format: "csv", grain: "month" },
      name: "get_download_url",
    });

    const link = z
      .object({
        data: z.object({ url: z.url(), coverageNote: z.string() }),
        meta: z.object({ sourceUrl: z.url() }),
      })
      .parse(download.structuredContent);

    const response = await handleApi(new Request(link.data.url));
    const csv = await response.text();

    expect(response.headers.get("content-type")).toBe(
      "text/csv; charset=utf-8"
    );
    expect(csv).toContain("observedDays");
    expect(csv).toContain("2026-12");
    expect(link.data.coverageNote).toContain("published cycling observations");
    expect(link.meta.sourceUrl).toContain("arcgis.com");
  });

  test("only links authorised monthly cycling CSV", async () => {
    const client = await connect();

    const unsuitable = await client.callTool({
      arguments: { dataset: "parking", format: "csv", grain: "month" },
      name: "get_download_url",
    });

    const resource = await client.readResource({
      uri: "hccdata://datasets/cycling-count/downloads/monthly",
    });

    const content = z.object({ text: z.string() }).parse(resource.contents[0]);

    expect(unsuitable.isError).toBe(true);
    expect(content.text).toContain("grain=month");
  });
});
