import { z } from "zod";

const million = 1_000_000;

// Cloudflare Workers Paid public PAYG rates checked 22 December 2026.
// Official product sources, exclusions and billing units are in the operating guide.
const rates = {
  workerRequests: [10 * million, million, 0.3],
  workerCpuMs: [30 * million, million, 0.02],
  d1RowsRead: [25_000 * million, million, 0.001],
  d1RowsWritten: [50 * million, million, 1],
  d1GbMonths: [5, 1, 0.75],
  d1Databases: [100_000, 1, 0.1],
  r2StandardGbMonths: [10, 1, 0.015, true],
  r2StandardClassA: [million, million, 4.5, true],
  r2StandardClassB: [10 * million, million, 0.36, true],
  r2InfrequentGbMonths: [0, 1, 0.01, true],
  r2InfrequentClassA: [0, million, 9, true],
  r2InfrequentClassB: [0, million, 0.9, true],
  r2InfrequentRetrievalGb: [0, 1, 0.01, true],
  r2Buckets: [100_000, 1, 0.1],
  queueOperations: [million, million, 0.4],
  queues: [10_000, 1, 0.1],
  durableRequests: [million, million, 0.15, true],
  durableGbSeconds: [400_000, million, 12.5, true],
  durableRowsRead: [25_000 * million, million, 0.001],
  durableRowsWritten: [50 * million, million, 1],
  durableGbMonths: [5, 1, 0.2],
  workflowSteps: [500_000, 100_000, 0.8],
  workflowGbMonths: [1, 1, 0.2],
  telemetryIngestedGb: [50, 1, 0.25],
  telemetryGbMonths: [10, 1, 0.1],
  paidAccessSeats: [0, 1, 7],
} as const;

type Meter = keyof typeof rates;

export type Usage = Partial<Record<Meter, number>>;

const isMeter = (key: string): key is Meter => Object.hasOwn(rates, key);
const meters = Object.keys(rates).filter(isMeter);

export const usageSchema = z.partialRecord(
  z.enum(meters),
  z.number().nonnegative()
);

const r2Rates = { "dec-2026": 0.015, "2027-new-rate": 0.0185 } as const;

type R2Rate = keyof typeof r2Rates;

export const estimate = (usage: Usage, baseline: Usage, r2Rate: R2Rate) =>
  meters.map((meter) => {
    const [included, unit, price, roundUp] = rates[meter];

    const usdPerUnit = meter === "r2StandardGbMonths" ? r2Rates[r2Rate] : price;

    const earlierUsage = baseline[meter] ?? 0;
    const projectUsage = usage[meter] ?? 0;
    const accountUsage = earlierUsage + projectUsage;
    const earlierUnits = Math.max(0, earlierUsage - included) / unit;
    const accountUnits = Math.max(0, accountUsage - included) / unit;
    const billableUnits = roundUp ? Math.ceil(accountUnits) : accountUnits;
    const alreadyBilledUnits = roundUp ? Math.ceil(earlierUnits) : earlierUnits;

    return {
      accountOverageUsd: billableUnits * usdPerUnit,
      baselineUsage: earlierUsage,
      billingUnit: unit,
      projectOverageUsd: (billableUnits - alreadyBilledUnits) * usdPerUnit,
      remainingIncluded: Math.max(0, included - accountUsage),
      accountUsage,
      billableUnits,
      included,
      meter,
      projectUsage,
      usdPerUnit,
    };
  });

export const addUsage = (first: Usage, second: Usage): Usage => {
  const result: Usage = {};

  for (const meter of meters) {
    result[meter] = (first[meter] ?? 0) + (second[meter] ?? 0);
  }

  return result;
};
