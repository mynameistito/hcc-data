import { describe, expect, test } from "vitest";

import { addUsage, estimate, usageSchema } from "./pricing.ts";
import type { Usage } from "./pricing.ts";
import {
  defaultAssumptions,
  queueOperations,
  steadyUsage,
} from "./workload.ts";

const line = (meter: keyof Usage, usage: Usage, baseline: Usage = {}) =>
  estimate(usage, baseline, "dec-2026").find((item) => item.meter === meter);

describe("cloudflare Paid estimate", () => {
  test("matches Cloudflare's 15 million request and 7 ms CPU example", () => {
    const lines = estimate(
      { workerRequests: 15_000_000, workerCpuMs: 105_000_000 },
      {},
      "dec-2026"
    );

    expect(
      5 + lines.reduce((total, item) => total + item.projectOverageUsd, 0)
    ).toBe(8);
  });

  test("accounts for shared allowances, and attributes only the incremental overage", () => {
    const usage = { d1RowsWritten: 4_000_000 };
    expect(
      line("d1RowsWritten", usage, { d1RowsWritten: 49_000_000 })
    ).toMatchObject({
      projectOverageUsd: 3,
      remainingIncluded: 0,
    });
    expect(
      line("d1RowsWritten", usage, { d1RowsWritten: 52_000_000 })
    ).toMatchObject({
      accountOverageUsd: 6,
      projectOverageUsd: 4,
    });
  });

  test("applies rounding at account level for R2 and Durable Object compute", () => {
    expect(
      line("r2StandardClassB", { r2StandardClassB: 10_000_001 })
        ?.projectOverageUsd
    ).toBeCloseTo(0.36, 6);
    expect(
      line(
        "r2StandardClassB",
        { r2StandardClassB: 1 },
        { r2StandardClassB: 10_000_001 }
      )?.projectOverageUsd
    ).toBe(0);
    expect(
      line("durableGbSeconds", { durableGbSeconds: 400_001 })?.projectOverageUsd
    ).toBeCloseTo(12.5, 6);
    expect(
      line("r2InfrequentRetrievalGb", { r2InfrequentRetrievalGb: 1.1 })
        ?.projectOverageUsd
    ).toBeCloseTo(0.02, 6);
  });

  test("keeps the Standard storage price transitions reproducible", () => {
    const usage = { r2StandardGbMonths: 11.1 };
    expect(line("r2StandardGbMonths", usage)?.projectOverageUsd).toBeCloseTo(
      0.03,
      6
    );

    const nextRate = estimate(usage, {}, "2027-new-rate").find(
      (item) => item.meter === "r2StandardGbMonths"
    );

    expect(nextRate?.projectOverageUsd).toBeCloseTo(0.037, 6);
  });

  test("matches Cloudflare's Observability billing example", () => {
    expect(
      line("telemetryIngestedGb", { telemetryIngestedGb: 75 })
        ?.projectOverageUsd
    ).toBeCloseTo(6.25, 6);
    expect(
      line("telemetryGbMonths", { telemetryGbMonths: 17.5 })?.projectOverageUsd
    ).toBeCloseTo(0.75, 6);
  });

  test("applies the same monthly allowance to regular operations and backfill", () => {
    const baseline = addUsage(
      { queueOperations: 200_000 },
      { queueOperations: 800_000 }
    );

    expect(
      line("queueOperations", { queueOperations: 1_000_000 }, baseline)
        ?.projectOverageUsd
    ).toBeCloseTo(0.4, 6);
    expect(queueOperations(63_900, 4)).toBe(4);
    expect(queueOperations(63_901, 4)).toBe(8);
    expect(
      line("queueOperations", {
        queueOperations: queueOperations(2048, 90_000_000),
      })?.projectOverageUsd
    ).toBeCloseTo(35.6, 6);
  });

  test("keeps cache hits billable and reduces database and R2 work", () => {
    const cold = steadyUsage(10_000, "low", {
      ...defaultAssumptions,
      cacheHitRate: 0,
    });

    const hot = steadyUsage(10_000, "low", {
      ...defaultAssumptions,
      cacheHitRate: 1,
    });

    expect(cold).toMatchObject({
      activity: { cacheMisses: 60_000 },
      usage: { d1RowsRead: 11_820_000 },
    });
    expect(hot).toMatchObject({
      activity: { cacheMisses: 0 },
      usage: {
        d1RowsRead: 4_620_000,
        r2StandardClassB: 22_600,
        workerRequests: cold.usage.workerRequests,
      },
    });
  });

  test("accepts partial measured usage and rejects malformed values and unknown meters", () => {
    expect(
      usageSchema.parse({ workerRequests: 0, r2StandardGbMonths: 12.5 })
    ).toStrictEqual({
      workerRequests: 0,
      r2StandardGbMonths: 12.5,
    });

    const invalid = [
      null,
      [],
      { unknown: 1 },
      { workerRequests: Infinity },
      { workerRequests: -1 },
      { workerRequests: "1" },
    ];

    expect(
      invalid.filter((value) => usageSchema.safeParse(value).success)
    ).toStrictEqual([]);
  });
});
