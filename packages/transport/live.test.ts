import { Effect } from "effect";
import { describe, expect, test, vi } from "vitest";

import { approved, partitionRows, reconcile } from "../ingestion/source.ts";
import { IngestionError } from "../ingestion/upstream.ts";
import { releases } from "./index.ts";
import { liveCyclingSource, makeCyclingSource } from "./live.ts";

const bundled = releases.find(({ id }) => id === liveCyclingSource.dataset.id);
const lastPartition = liveCyclingSource.partitions.at(-1);

if (bundled === undefined || lastPartition === undefined) {
  throw new Error("Reviewed cycling inputs are required");
}

const countResponse = (observations: readonly object[]) =>
  Response.json({
    Data: observations,
    Paging: [
      {
        Current_Page: 1,
        Dataset_Name: "Cycling_Count",
        Page_Count: 1,
        Page_Size: 100_000,
      },
    ],
  });

describe("manual live cycling ingestion", () => {
  test("uses the exact publisher shape and stages only the reviewed daily fields", async () => {
    const response = countResponse(
      bundled.rows
        .filter(({ date }) => String(date) >= String(lastPartition.start))
        .flatMap(({ counterId, date, intervals }) =>
          Array.from({ length: Number(intervals) }, (_, index) => ({
            Count_Datetime: new Date(Date.parse(String(date)) + index * 300_000)
              .toISOString()
              .slice(0, 19),
            Count_Number: 0,
            Counter_Id: counterId,
            unexpectedField: "discarded",
          }))
        )
    );

    const fetcher = vi
      .fn<(url: URL) => Promise<Response>>()
      .mockResolvedValue(response);

    const source = makeCyclingSource(fetcher);

    approved(source);
    const input = await Effect.runPromise(source.read(lastPartition));

    const rows = partitionRows(
      input.map(source.normalise),
      source,
      lastPartition
    );

    const [request] = fetcher.mock.calls[0] ?? [];

    expect(request?.pathname).toBe("/OpenData/get_cycling_count");
    expect(request?.searchParams.get("Start_Date")).toBe(lastPartition.start);
    expect(rows).toHaveLength(252);
    expect(rows.every((row) => row.count === 0)).toBe(true);
    expect(Object.keys(rows[0] ?? {}).toSorted()).toStrictEqual(
      [...source.dataset.fields].toSorted()
    );
  });

  test("quarantines a partial partition before checkpointing", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(countResponse([]));

    const source = makeCyclingSource(fetcher);

    await expect(
      Effect.runPromise(source.read(lastPartition))
    ).rejects.toMatchObject({ code: "quality" });
  });

  test("refuses to fetch a date range outside the reviewed partitions", async () => {
    const fetcher = vi.fn<() => Promise<Response>>();
    const source = makeCyclingSource(fetcher);

    const result = Effect.runPromise(
      source.read({ ...lastPartition, start: "2026-12-09" })
    );

    await expect(result).rejects.toMatchObject({ code: "quality" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("requires full release coverage and keeps promotion manual", () => {
    approved(liveCyclingSource);

    expect(reconcile(bundled.rows, liveCyclingSource)).toHaveLength(420);
    expect(() =>
      reconcile(
        bundled.rows.filter(({ date }) => date !== "2026-12-10"),
        liveCyclingSource
      )
    ).toThrow(IngestionError);
    expect(liveCyclingSource.refreshMinutes).toBeUndefined();
    expect(liveCyclingSource.autoPromote).toBe(false);
  });
});
