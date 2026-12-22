import { z } from "zod";

import type { Query } from "../../packages/core/types.ts";
import { datasetIdSchema } from "../../packages/sdk/index.ts";
import { cellSchema } from "../../packages/sdk/schema.ts";

export const datasetId = datasetIdSchema;

const field = z.string().min(1).max(120);
export const pageSize = z.number().int().min(1).max(100);
export const cursor = z.string().min(1).max(2048);

export const queryInput = z
  .strictObject({
    dataset: datasetId,
    startDate: z.iso
      .date()
      .optional()
      .describe("First Hamilton calendar date (YYYY-MM-DD)."),
    endDate: z.iso
      .date()
      .optional()
      .describe("Exclusive end date in Hamilton (YYYY-MM-DD)."),
    fields: z.array(field).max(30).optional(),
    filters: z
      .record(field, cellSchema)
      .optional()
      .refine((value) => Object.keys(value ?? {}).length <= 8),
    groupBy: z.array(field).max(3).optional(),
    measure: field.optional(),
    aggregate: z.enum(["count", "sum", "mean", "min", "max"]).optional(),
    sort: field.optional(),
    order: z.enum(["asc", "desc"]).optional(),
    limit: pageSize.optional(),
    cursor: cursor.optional(),
  })
  .refine(
    ({ startDate, endDate }) => {
      if (startDate === undefined || endDate === undefined) {
        return startDate === endDate;
      }

      return startDate < endDate;
    },
    {
      error:
        "Provide both dates with the start date before the exclusive end date.",
      path: ["startDate"],
    }
  ) satisfies z.ZodType<Query>;
