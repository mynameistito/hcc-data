import { Schema } from "effect";
import { describe, expect, test } from "vitest";

import { decodeCompare, decodeQuery } from "./contracts.ts";

const base = { dataset: "fixture" };

const fields = (count: number) =>
  Array.from({ length: count }, (_, index) => `field${index}`);

describe("decodeQuery", () => {
  test("accepts a leap-day window, scalar filters and decimal pagination", () => {
    const input = {
      ...base,
      startDate: "2024-02-29",
      endDate: "2024-03-01",
      fields: ["date", "count"],
      filters: { active: false, name: null, count: 0 },
      sort: "count",
      order: "asc",
      cursor: "012",
      limit: 500,
    };

    expect(decodeQuery(input)).toStrictEqual(input);
  });

  const invalidOptions = [
    ["unknown option", { extra: true }],
    ["unknown aggregate", { aggregate: "median" }],
    ["unknown sort order", { order: "ascending" }],
    ["operator filter", { filters: { count: { gt: 0 } } }],
    ["non-finite filter", { filters: { count: Number.POSITIVE_INFINITY } }],
    ["oversized filter value", { filters: { name: "x".repeat(4097) } }],
    ["reserved projection field", { fields: ["__proto__"] }],
    ["reserved measure", { aggregate: "sum", measure: "constructor" }],
    ["reserved sort field", { sort: "prototype" }],
    [
      "reserved filter field",
      { filters: Object.fromEntries([["__proto__", "x"]]) },
    ],
    ["invalid leap day", { startDate: "2023-02-29", endDate: "2023-03-01" }],
    ["invalid month day", { startDate: "2024-04-31", endDate: "2024-05-02" }],
    ["timestamp", { startDate: "2024-02-29T00:00:00Z", endDate: "2024-03-01" }],
    ["missing date bound", { startDate: "2024-02-29" }],
    ["empty window", { startDate: "2024-02-29", endDate: "2024-02-29" }],
    ["reversed window", { startDate: "2024-03-01", endDate: "2024-02-29" }],
    ["long window", { startDate: "2000-01-01", endDate: "2011-01-01" }],
    ["empty cursor", { cursor: "" }],
    ["hexadecimal cursor", { cursor: "0x10" }],
    ["scientific-notation cursor", { cursor: "1e2" }],
    ["signed cursor", { cursor: "-0" }],
    ["whitespace cursor", { cursor: " 1" }],
    ["unsafe cursor", { cursor: "9007199254740992" }],
    ["zero page size", { limit: 0 }],
    ["fractional page size", { limit: 1.5 }],
    ["oversized page", { limit: 501 }],
    ["empty projection", { fields: [] }],
    ["duplicate field", { fields: ["date", "date"] }],
    ["oversized projection", { fields: fields(49) }],
    ["oversized group", { aggregate: "count", groupBy: fields(4) }],
    [
      "too many filters",
      { filters: Object.fromEntries(fields(9).map((field) => [field, 0])) },
    ],
    ["too many combined fields", { fields: fields(48), filters: { count: 0 } }],
    ["measure without aggregate", { measure: "count" }],
    ["sum without measure", { aggregate: "sum" }],
    ["count with measure", { aggregate: "count", measure: "count" }],
    ["aggregation with projection", { aggregate: "count", fields: ["date"] }],
    ["aggregate output collision", { aggregate: "count", groupBy: ["value"] }],
    [
      "sorting an aggregate by a non-output field",
      { aggregate: "count", sort: "date" },
    ],
  ] as const;

  for (const [description, options] of invalidOptions) {
    const title = `rejects ${description}`;

    test(title, () => {
      expect(() => decodeQuery({ ...base, ...options })).toThrow(
        Schema.SchemaError
      );
    });
  }
});

describe("decodeCompare", () => {
  test("accepts two to five queries", () => {
    const inputs = [2, 5].map((length) => ({
      queries: Array.from({ length }, () => base),
    }));

    expect(inputs.map((input) => decodeCompare(input))).toStrictEqual(inputs);
  });

  for (const length of [0, 1, 6]) {
    const title = `rejects a batch of ${length} queries`;

    test(title, () => {
      expect(() =>
        decodeCompare({ queries: Array.from({ length }, () => base) })
      ).toThrow(Schema.SchemaError);
    });
  }

  test("rejects excess options on both the batch and its queries", () => {
    expect(() => decodeCompare({ queries: [base, base], extra: true })).toThrow(
      Schema.SchemaError
    );
    expect(() =>
      decodeCompare({ queries: [base, { ...base, extra: true }] })
    ).toThrow(Schema.SchemaError);
  });
});
