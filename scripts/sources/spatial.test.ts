import { describe, expect, test } from "vitest";

import { area, clip, contains, polygons, union } from "./spatial.ts";
import type { Point } from "./spatial.ts";

describe("locality spatial joins", () => {
  test("keeps ArcGIS holes out of point joins and clipped areas", () => {
    const outer: Point[] = [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
      [0, 0],
    ];

    const hole: Point[] = [
      [2, 2],
      [8, 2],
      [8, 8],
      [2, 8],
      [2, 2],
    ];

    const district: Point[] = [
      [0, 0],
      [0, 10],
      [5, 10],
      [5, 0],
      [0, 0],
    ];

    const insideDistrict = clip(polygons([outer, hole]), polygons([district]));
    expect(contains([1, 3], insideDistrict)).toBe(true);
    expect(contains([3, 3], insideDistrict)).toBe(false);
    expect(contains([7, 9], insideDistrict)).toBe(false);
    expect(area(insideDistrict)).toBe(32);
    expect(area(union([insideDistrict, insideDistrict]))).toBe(32);
  });
});
