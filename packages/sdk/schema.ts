import { z } from "zod";

import type { Dataset } from "../core/types.ts";

export const cellSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

export const rowSchema = z.record(z.string(), cellSchema);

const periodSchema = z.object({
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
});

export const metaSchema = z
  .object({
    attribution: z.string().optional(),
    caveats: z.array(z.string()).optional(),
    completeness: z.string().nullish(),
    dataset: z.string().optional(),
    freshness: z.string().optional(),
    geography: z.string().optional(),
    licence: z.string().nullish(),
    nextCursor: z.string().nullish(),
    reportingPeriod: periodSchema.nullish(),
    requestedPeriod: periodSchema.optional(),
    source: z.string().optional(),
    sourceUrl: z.string().optional(),
    stale: z.boolean().nullish(),
    timezone: z.string().optional(),
    total: z.number().optional(),
    units: z.string().optional(),
    updatedAt: z.string().nullish(),
    version: z.string().nullish(),
  })
  .catchall(z.json());

export const datasetSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  description: z.string(),
  publisher: z.string(),
  sourceUrl: z.string(),
  endpoint: z.string(),
  type: z.string(),
  status: z.enum([
    "discovered",
    "documented",
    "verified",
    "active",
    "historical",
    "degraded",
    "unavailable",
    "superseded",
    "restricted",
    "excluded",
  ]),
  licence: z.string().nullable(),
  attribution: z.string(),
  caveats: z.array(z.string()),
  units: z.string(),
  fields: z.array(z.string()),
  privacy: z.enum(["public", "aggregate", "restricted"]),
  permissions: z.object({
    web: z.boolean(),
    api: z.boolean(),
    mcp: z.boolean(),
    export: z.boolean(),
  }),
  geography: z.string().optional(),
  itemId: z.string().optional(),
  layer: z.number().optional(),
  editTime: z.string().nullable().optional(),
  lastAttempt: z.string().nullable().optional(),
  lastSuccess: z.string().nullable().optional(),
  expectedInterval: z.string().nullable().optional(),
  count: z.number().nullable().optional(),
  keys: z.array(z.string()).optional(),
  crs: z.string().optional(),
}) satisfies z.ZodType<Dataset>;

export const envelope = <T extends z.ZodType>(data: T) =>
  z.object({ data, meta: metaSchema });

export const recordsSchema = envelope(z.array(rowSchema)).extend({
  meta: metaSchema.extend({ nextCursor: z.string().nullable() }),
});

export const fieldSchema = z.object({
  name: z.string(),
  exampleType: z.enum(["number", "string", "boolean", "null"]),
});

export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
  requestId: z.string(),
});
