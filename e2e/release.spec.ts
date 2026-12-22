import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test } from "@playwright/test";
import { z } from "zod";

import { createHccClient } from "../packages/sdk/index.ts";

const provenance = z.object({
  version: z.string().min(1),
  licence: z.string().min(1),
  sourceUrl: z.url(),
  units: z.string().min(1),
});

const total = z.object({
  data: z.tuple([z.object({ value: z.number() })]),
  meta: provenance,
});

const download = z.object({
  data: z.array(z.object({ count: z.number().nonnegative() })).min(1),
  meta: provenance,
});

const query = {
  dataset: "cycling-count",
  measure: "count",
  aggregate: "sum",
} as const;

const queryMcp = async (origin: string) => {
  const client = new Client({ name: "release-check", version: "1.0.0" });

  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", origin))
    );

    return await client.callTool({ name: "query_dataset", arguments: query });
  } finally {
    await client.close();
  }
};

test.describe("public Worker", () => {
  test("cycling totals and provenance agree across interfaces", async ({
    page,
    request,
  }) => {
    await page.goto("/datasets/cycling-count");

    const { origin } = new URL(page.url());
    const sdk = createHccClient({ origin });

    const [file, rest, typed, tool] = await Promise.all([
      request.get("/api/v1/datasets/cycling-count/downloads?format=json"),
      request.post("/api/v1/query", { data: query }),
      sdk.query(query),
      queryMcp(origin),
    ]);

    const rows = download.parse(await file.json());
    const value = rows.data.reduce((count, row) => count + row.count, 0);
    const expected = { data: [{ value }], meta: rows.meta };

    expect([
      total.parse(await rest.json()),
      total.parse(typed),
      total.parse(tool.structuredContent),
    ]).toStrictEqual([expected, expected, expected]);

    await expect(
      page.getByRole("definition").filter({
        hasText: new Intl.NumberFormat("en-NZ").format(value),
      })
    ).toBeVisible();
    await expect(
      page.getByRole("definition").filter({ hasText: rows.meta.version })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Publisher source" })
    ).toHaveAttribute("href", rows.meta.sourceUrl);
  });
});
