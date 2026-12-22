import { describe, expect, test } from "vitest";

import { datasets, findRelease, releases } from "../../packages/core/index.ts";
import { createHccClient } from "../../packages/sdk/index.ts";
import { createQuota, handleApi } from "./index.ts";
import { openApi } from "./spec.ts";

const origin = "http://localhost:3000";

const request = async (path: string, init?: RequestInit) =>
  await handleApi(new Request(`${origin}/api/v1${path}`, init));

const client = createHccClient({ origin, fetch: handleApi });

const post = async (body: string) =>
  await request("/query", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

describe("shared read service", () => {
  test("exposes the same registry through the SDK and OpenAPI routes", async () => {
    const result = await client.listDatasets();

    expect(result.data.map((d) => d.id)).toStrictEqual(
      datasets.map((d) => d.id)
    );

    expect(Object.keys(openApi().paths)).toHaveLength(31);

    expect(openApi().paths["/api/v1/query"]?.post?.requestBody).toBeDefined();
  });

  test("matches the released Hamilton cycling observations and omits missing periods", async () => {
    const query = { startDate: "2020-10-01", endDate: "2020-10-02" };

    const count = findRelease("cycling-count")
      ?.rows.filter((row) => row.date === query.startDate)
      .reduce((total, row) => total + Number(row.count), 0);

    const result = await client.cycling.summary(query);

    expect(result.data).toStrictEqual([{ value: count }]);

    expect(result.meta).toMatchObject({
      dataset: "cycling-count",
      timezone: "Pacific/Auckland",
      version: findRelease("cycling-count")?.version,
    });

    const summary = await request(
      "/cycling/summary?startDate=2020-10-01&endDate=2020-10-02"
    );

    expect(await summary.json()).toMatchObject({
      data: { count },
    });

    const empty = await client.cycling.summary({
      startDate: "2000-01-01",
      endDate: "2000-01-02",
    });

    expect(empty.data).toHaveLength(0);
  });

  test("provides browsable locality statistics and exact matching geography", async () => {
    const locality = await request("/suburbs/hamilton-east/statistics");

    expect(locality.status).toBe(200);

    const query = {
      dataset: "playgrounds",
      aggregate: "count",
      filters: { suburb: "Hamilton East" },
    } as const;

    const comparison = await client.compare([
      query,
      { ...query, filters: { suburb: "Dinsdale" } },
    ]);

    expect(comparison.data[0]?.data).toStrictEqual([
      {
        value: findRelease("playgrounds")?.rows.filter(
          (row) => row.suburb === "Hamilton East"
        ).length,
      },
    ]);
  });

  test("protects hidden records, unknown fields and arbitrary inputs", async () => {
    const responses = await Promise.all([
      request("/datasets/hire-routes/records"),
      request("/datasets/hire-status/downloads?format=json"),
      request("/datasets/cycling-count/records?fields=Infringement_Number"),
      request("/datasets/cycling-count/records?limit=10000"),
      post('{"dataset":"cycling-count","sql":"SELECT *"}'),
      post("x".repeat(17_000)),
      request("/backfill", { method: "POST" }),
      request("/traffic/routes"),
    ]);

    expect(responses.map((response) => response.status)).toStrictEqual([
      422, 422, 400, 400, 400, 413, 405, 422,
    ]);

    expect(
      responses.every((response) => response.headers.has("x-request-id"))
    ).toBe(true);
  });

  test("honours conditional requests without sharing validators across different pages", async () => {
    const first = await request("/datasets/cycling-count/records?limit=1");

    const headers = { "if-none-match": first.headers.get("etag") ?? "" };

    const same = await request("/datasets/cycling-count/records?limit=1", {
      headers,
    });

    const other = await request(
      "/datasets/cycling-count/records?limit=1&cursor=1",
      {
        headers,
      }
    );

    expect([same.status, other.status]).toStrictEqual([304, 200]);
  });

  test("rejects non-additive totals", async () => {
    const invalidSums = await Promise.all(
      [
        "census-population",
        "private-dwellings",
        "dog-registrations",
        "traffic-counts",
      ].map(
        async (dataset) =>
          await post(
            JSON.stringify({ dataset, measure: "count", aggregate: "sum" })
          )
      )
    );

    expect(invalidSums.map((response) => response.status)).toStrictEqual([
      400, 400, 400, 400,
    ]);
  });

  test("reports partial cycling months without filling missing days", async () => {
    const response = await request(
      "/datasets/cycling-count/downloads?format=csv&grain=month"
    );

    const text = await response.text();
    expect(text).toContain('"2020-10","8240","7"');
    expect(text).toContain('"2026-12","7002","7"');
    expect(text).toContain("Selected observation days only");
  });

  test("limits requests per source and recovers next minute", () => {
    const quota = createQuota(1);

    expect([
      quota("one", 0),
      quota("one", 1),
      quota("two", 2),
      quota("one", 60_000),
    ]).toStrictEqual([true, false, true, true]);
  });

  test("checks every bundled release for disclosure and field consistency", () => {
    const privateFields = new Set([
      "deviceid",
      "vehicleid",
      "infringementnumber",
      "dognumber",
      "offender",
      "accountnumber",
      "parcelstreetaddress",
      "tripid",
      "email",
      "phone",
    ]);

    for (const release of releases) {
      const source = datasets.find((d) => d.id === release.id);

      const fields = [...new Set(release.rows.flatMap(Object.keys))];

      expect(
        fields.filter((key) =>
          privateFields.has(key.toLowerCase().replaceAll("_", ""))
        )
      ).toStrictEqual([]);

      expect(source?.fields.toSorted()).toStrictEqual(fields.toSorted());

      expect(source?.privacy).not.toBe("restricted");
    }

    expect(releases.length).toBeGreaterThan(0);
  });

  test("exports the authorised CSV with provenance and supports SDK pagination", async () => {
    const result = await client.records("cycling-count", { limit: 1 });

    expect(result.meta.nextCursor).toBe("1");

    const response = await request(
      "/datasets/cycling-count/downloads?format=csv"
    );

    expect(response.headers.get("link")).toContain('rel="about"');

    const csv = new TextDecoder().decode(
      await client.download("cycling-count", "csv")
    );

    expect(csv).toContain("2020-10-01");

    expect(csv).toBe(await response.text());
  });
});
