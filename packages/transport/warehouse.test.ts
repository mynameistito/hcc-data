import { Effect } from "effect";
import { describe, expect, test, vi } from "vitest";

import { Warehouse, warehouseLayer } from "./warehouse.ts";

const source = {
  operation: "get_Pedestrian_count",
  publisherTable: "Pedestrian_Count",
};

const window = { endBefore: "2026-12-11", startDate: "2026-12-10" };

const page = (current: number, total: number, data: unknown[]): Response =>
  Response.json({
    Data: data,
    Paging: [
      {
        Current_Page: current,
        Dataset_Name: source.publisherTable,
        Page_Count: total,
        Page_Size: 2,
      },
    ],
  });

const fetchPartition = async (
  fetcher: (url: URL, init: RequestInit) => Promise<Response>
) =>
  await Effect.runPromise(
    Effect.gen(function* readPartition() {
      const warehouse = yield* Warehouse;

      return yield* warehouse.partition(source, window);
    }).pipe(Effect.provide(warehouseLayer(fetcher)))
  );

describe("warehouse pagination", () => {
  test("uses exact publisher casing and retrieves sequential pages after throttling", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response(null, { headers: { "Retry-After": "0" }, status: 429 })
      )
      .mockResolvedValueOnce(page(1, 2, [{ Count: 11 }, { Count: 12 }]))
      .mockResolvedValueOnce(page(2, 2, [{ Count: 13 }]));

    const requested: URL[] = [];

    const result = await fetchPartition(async (url) => {
      requested.push(url);

      return await fetcher();
    });

    expect(result).toStrictEqual({
      pages: 2,
      records: [{ Count: 11 }, { Count: 12 }, { Count: 13 }],
    });
    expect(requested.map((url) => url.searchParams.get("Page"))).toStrictEqual([
      "1",
      "1",
      "2",
    ]);
    expect(requested[0]?.pathname).toBe("/OpenData/get_Pedestrian_count");
    expect(requested[0]?.searchParams.get("Start_Date")).toBe("2026-12-10");
    expect(requested[0]?.searchParams.get("End_Date")).toBe("2026-12-11");
  });

  test("rejects a clipped final page", async () => {
    await expect(
      fetchPartition(
        vi.fn<() => Promise<Response>>().mockResolvedValue(page(1, 1, [{}, {}]))
      )
    ).rejects.toThrow("possibly truncated");
  });

  test("rejects a second page whose reported extent changed", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(page(1, 2, [{}, {}]))
      .mockResolvedValueOnce(page(2, 3, [{}]));

    await expect(fetchPartition(fetcher)).rejects.toThrow("inconsistent");
  });

  test("rejects HTTP 200 error envelopes", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(
        Response.json({ error: { code: "WorkflowNotFound" } })
      );

    await expect(fetchPartition(fetcher)).rejects.toThrow(
      "response schema changed"
    );
  });

  test("honours a Retry-After beyond the run budget by stopping this attempt", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(
        new Response(null, { headers: { "Retry-After": "180" }, status: 429 })
      );

    await expect(fetchPartition(fetcher)).rejects.toThrow("HTTP error");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
