import { describe, expect, test } from "vitest";

import { insightsFor } from "./insights.ts";

describe("city insights", () => {
  test("compares people and occupied homes between the same censuses", () => {
    const { growth } = insightsFor("housing");

    expect(growth).toMatchObject({ from: "2018", to: "2023" });
    expect(growth?.rows.slice(0, 2)).toStrictEqual([
      { name: "People", before: 160_911, after: 174_741 },
      { name: "Occupied homes", before: 55_068, after: 60_639 },
    ]);
  });

  test("compares only sites counted in both years", () => {
    const { traffic } = insightsFor("traffic");

    expect(traffic?.sites).toBe(152);
    expect(traffic?.typical).toBeCloseTo(0.06, 2);
    expect(traffic?.busier[0]).toStrictEqual({
      name: "Wairere Drive",
      before: 12_600,
      after: 24_400,
    });
  });

  test("lists each road once and only in the direction it changed", () => {
    const { traffic } = insightsFor("traffic");
    const busier = traffic?.busier ?? [];
    const quieter = traffic?.quieter ?? [];

    expect(new Set(busier.map(({ name }) => name)).size).toBe(busier.length);
    expect(busier.every(({ before, after }) => after > before)).toBe(true);
    expect(quieter.length).toBeGreaterThan(0);
    expect(quieter.every(({ before, after }) => after < before)).toBe(true);
  });

  test("rates impoundings against dogs registered in the same year", () => {
    const { dogs } = insightsFor("animals");

    expect(dogs?.impounded[0]?.period).toBe("2002");
    expect(dogs?.impounded.at(-1)?.period).toBe("2025");
    expect(dogs?.impounded.at(-1)?.value).toBeCloseTo((100 * 1480) / 14_083);
  });

  test("leaves unrelated topics without insights", () => {
    expect(insightsFor("parking")).toStrictEqual({
      growth: null,
      traffic: null,
      dogs: null,
    });
  });
});
