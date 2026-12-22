import { describe, expect, test } from "vitest";

import type { ReadQuery } from "./contracts.ts";
import {
  matchedPeriods,
  queryRows,
  ReadError,
  rollingAverage,
  selectRows,
} from "./query.ts";
import type { Release, Row } from "./types.ts";

const base = { dataset: "fixture" };

const release: Release = {
  id: base.dataset,
  version: "fixture-v1",
  updatedAt: "2024-04-09T00:00:00Z",
  startDate: "2024-04-06",
  endDate: "2024-04-10",
  completeness: "synthetic fixture",
  rows: [
    { date: "2024-04-06", suburb: "A", count: 10 },
    { date: "2024-04-07", suburb: "B", count: 0 },
    { date: "2024-04-08", suburb: "A", count: 2 },
    { date: "2024-04-09", suburb: "B", count: null },
    { date: "2024-04-09", suburb: "A" },
  ],
};

describe("queryRows", () => {
  test("sorts before projecting and paginates across tied values without changing release order", () => {
    const query = {
      ...base,
      sort: "count",
      order: "desc",
      fields: ["date"],
      limit: 2,
    } satisfies ReadQuery;

    expect(queryRows(release, query)).toStrictEqual({
      data: [{ date: "2024-04-06" }, { date: "2024-04-08" }],
      total: 5,
      nextCursor: "2",
    });
    expect(queryRows(release, { ...query, cursor: "2" })).toStrictEqual({
      data: [{ date: "2024-04-07" }, { date: "2024-04-09" }],
      total: 5,
      nextCursor: "4",
    });
    expect(queryRows(release, { ...query, cursor: "4" })).toStrictEqual({
      data: [{ date: "2024-04-09" }],
      total: 5,
      nextCursor: null,
    });
    expect(queryRows(release, { ...query, cursor: "9" })).toStrictEqual({
      data: [],
      total: 5,
      nextCursor: null,
    });
    expect(release.rows.map((row) => row.date)).toStrictEqual([
      "2024-04-06",
      "2024-04-07",
      "2024-04-08",
      "2024-04-09",
      "2024-04-09",
    ]);
  });

  test("uses a 100-row default and returns an empty release with no next cursor", () => {
    const rows = Array.from({ length: 101 }, (_, count) => ({ count }));
    const page = queryRows({ ...release, rows }, base);

    expect(page.data).toHaveLength(100);
    expect(page.nextCursor).toBe("100");
    expect(queryRows({ ...release, rows: [] }, base)).toStrictEqual({
      data: [],
      total: 0,
      nextCursor: null,
    });
  });

  test("applies exact filters and an inclusive start with an exclusive end at Auckland's DST boundary", () => {
    expect(
      selectRows(release.rows, {
        ...base,
        startDate: "2024-04-07",
        endDate: "2024-04-09",
        filters: { suburb: "B", count: 0 },
      })
    ).toStrictEqual([{ date: "2024-04-07", suburb: "B", count: 0 }]);

    expect(
      queryRows(release, { ...base, filters: { count: null } }).data
    ).toStrictEqual([{ date: "2024-04-09", suburb: "B", count: null }]);
  });

  test("excludes malformed observation dates from a dated query", () => {
    const rows = [
      { date: "2024-02-30" },
      { date: "2024-02-29T00:00:00Z" },
      { date: "2024-02-29" },
      { date: null },
    ];

    expect(
      selectRows(rows, {
        ...base,
        startDate: "2024-02-01",
        endDate: "2024-03-03",
      })
    ).toStrictEqual([{ date: "2024-02-29" }]);
  });

  const aggregates = [
    { aggregate: "sum", value: 12 },
    { aggregate: "mean", value: 4 },
    { aggregate: "min", value: 0 },
    { aggregate: "max", value: 10 },
  ] as const;

  for (const { aggregate, value } of aggregates) {
    const title = `computes ${aggregate} from finite observations including zero`;

    test(title, () => {
      expect(
        queryRows(release, { ...base, aggregate, measure: "count" }).data
      ).toStrictEqual([{ value }]);
    });
  }

  test("paginates groups by their aggregate value and preserves missing measures", () => {
    const query = {
      ...base,
      aggregate: "sum",
      measure: "count",
      groupBy: ["suburb"],
      sort: "value",
      limit: 1,
    } satisfies ReadQuery;

    expect(queryRows(release, query)).toStrictEqual({
      data: [{ suburb: "B", value: 0 }],
      total: 2,
      nextCursor: "1",
    });
    expect(queryRows(release, { ...query, cursor: "1" }).data).toStrictEqual([
      { suburb: "A", value: 12 },
    ]);
    const missing = { ...base, filters: { date: "2024-04-09" } };
    expect(queryRows(release, { ...query, ...missing }).data).toStrictEqual([
      { suburb: "B", value: null },
    ]);
    expect(
      queryRows(release, { ...missing, aggregate: "count" }).data
    ).toStrictEqual([{ value: 2 }]);
    expect(
      queryRows(release, {
        ...base,
        aggregate: "count",
        filters: { suburb: "unknown" },
      }).data
    ).toStrictEqual([]);
  });

  test("selects own public cells and fills missing projected values with null", () => {
    const rows: Row[] = [
      Object.fromEntries([
        ["constructor", "excluded"],
        ["toString", "own"],
      ]),
      { name: "sparse" },
    ];

    const fixture = { ...release, rows };

    expect(queryRows(fixture, base).data).toStrictEqual<Row[]>([
      { toString: "own" },
      { name: "sparse" },
    ]);
    expect(
      queryRows(fixture, { ...base, fields: ["toString"] }).data
    ).toStrictEqual([{ toString: "own" }, { toString: null }]);
    expect(() =>
      queryRows(fixture, { ...base, fields: ["constructor"] })
    ).toThrow(ReadError);
  });

  test("rejects unknown fields, unsupported date filters and unrecognised direct options", () => {
    expect(() => queryRows(release, { ...base, sort: "undisclosed" })).toThrow(
      ReadError
    );
    expect(() =>
      queryRows(release, { ...base, fields: ["undisclosed"] })
    ).toThrow(ReadError);
    const unsupported = { ...base, sql: "unexpected option" };
    expect(() => queryRows(release, unsupported)).toThrow(ReadError);
    expect(() =>
      selectRows([{ count: 1 }], {
        ...base,
        startDate: "2024-04-07",
        endDate: "2024-04-08",
      })
    ).toThrow("This release does not support date filtering.");
  });

  test("rejects nonnumeric measures and nonfinite aggregate results", () => {
    expect(() =>
      queryRows(release, { ...base, aggregate: "sum", measure: "suburb" })
    ).toThrow("Select a numeric measure.");

    const rows = [{ count: Number.MAX_VALUE }, { count: Number.MAX_VALUE }];
    expect(() =>
      queryRows(
        { ...release, rows },
        { ...base, aggregate: "sum", measure: "count" }
      )
    ).toThrow("The aggregate exceeds the finite numeric range.");
  });

  test("caps scanned rows and group cardinality", () => {
    const rows = Array.from({ length: 5001 }, (_, count) => ({ count }));
    expect(() =>
      queryRows(
        { ...release, rows },
        { ...base, aggregate: "count", groupBy: ["count"] }
      )
    ).toThrow("Narrow the selection to at most 5,000 groups.");
    expect(() =>
      selectRows(
        Array.from({ length: 100_001 }, () => ({ count: 1 })),
        base
      )
    ).toThrow("The release exceeds the query budget of 100,000 scanned rows.");
  });
});

describe("rollingAverage", () => {
  test("requires consecutive daily observations and retains zero as a measurement", () => {
    const observations = [
      { date: "2024-02-28", value: 0 },
      { date: "2024-02-29", value: 4 },
      { date: "2024-03-01", value: 6 },
      { date: "2024-03-02", value: null },
      { date: "2024-03-03", value: 1 },
      { date: "2024-03-05", value: 3 },
      { date: "2024-03-06", value: 7 },
    ];

    expect(
      rollingAverage(observations, 2).map(({ value }) => value)
    ).toStrictEqual([null, 2, 5, null, null, null, 5]);
    expect(rollingAverage(observations, 1)).toStrictEqual(observations);
  });

  test("handles empty observations and rejects invalid window sizes", () => {
    expect(rollingAverage([], 1)).toStrictEqual([]);
    expect(() => rollingAverage([], 0)).toThrow(ReadError);
    expect(() => rollingAverage([], 3661)).toThrow(ReadError);
  });

  test("rejects invalid observation dates, ordering and values", () => {
    const point = { date: "2024-04-01", value: 1 };

    expect(() => rollingAverage([{ ...point, date: "2024-02-30" }], 1)).toThrow(
      ReadError
    );
    expect(() => rollingAverage([point, point], 1)).toThrow(ReadError);
    expect(() => rollingAverage([{ ...point, value: Number.NaN }], 1)).toThrow(
      ReadError
    );
  });
});

describe("matchedPeriods", () => {
  test("uses adjacent exclusive-end periods with equal calendar-day counts across leap day and DST", () => {
    expect(matchedPeriods("2024-02-29", "2024-03-03")).toStrictEqual({
      current: { startDate: "2024-02-29", endDate: "2024-03-03" },
      previous: { startDate: "2024-02-26", endDate: "2024-02-29" },
    });
    expect(matchedPeriods("2024-04-06", "2024-04-09").previous).toStrictEqual({
      startDate: "2024-04-03",
      endDate: "2024-04-06",
    });
  });

  test("rejects malformed, empty or unrepresentable periods", () => {
    expect(() => matchedPeriods("2024-02-30", "2024-03-03")).toThrow(ReadError);
    expect(() => matchedPeriods("2024-03-03", "2024-03-03")).toThrow(ReadError);
    expect(() => matchedPeriods("0000-01-01", "0000-01-02")).toThrow(ReadError);
  });
});
