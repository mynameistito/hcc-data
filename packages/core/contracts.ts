import { Schema } from "effect";

export const millisecondsPerDay = 86_400_000;
export const maxWindowDays = 3660;

export const isPublicField = (field: string) =>
  field !== "__proto__" && field !== "constructor" && field !== "prototype";

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

export const calendarDay = (date: string) => {
  if (!dayPattern.test(date)) {
    return Number.NaN;
  }

  const time = Date.parse(date);

  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === date
    ? time
    : Number.NaN;
};

const date = Schema.String.check(
  Schema.isPattern(dayPattern),
  Schema.makeFilter((input) =>
    Number.isFinite(calendarDay(input))
      ? undefined
      : "Use a calendar date in YYYY-MM-DD format."
  )
);

const field = Schema.String.check(
  Schema.isBetweenLength(1, 120),
  Schema.makeFilter((input) =>
    isPublicField(input) ? undefined : "Use a public field name."
  )
);

const cell = Schema.Union([
  Schema.String.check(Schema.isMaxLength(4096)),
  Schema.Finite,
  Schema.Boolean,
  Schema.Null,
]);

export const querySchema = Schema.Struct({
  dataset: Schema.String.check(Schema.isBetweenLength(1, 120)),
  startDate: Schema.optional(date),
  endDate: Schema.optional(date),
  fields: Schema.optional(
    Schema.Array(field).check(Schema.isBetweenLength(1, 48), Schema.isUnique())
  ),
  filters: Schema.optional(
    Schema.Record(field, cell).check(Schema.isMaxProperties(8))
  ),
  groupBy: Schema.optional(
    Schema.Array(field).check(Schema.isMaxLength(3), Schema.isUnique())
  ),
  measure: Schema.optional(field),
  aggregate: Schema.optional(
    Schema.Literals(["count", "sum", "mean", "min", "max"])
  ),
  sort: Schema.optional(field),
  order: Schema.optional(Schema.Literals(["asc", "desc"])),
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 500 }))
  ),
  cursor: Schema.optional(
    Schema.String.check(
      Schema.isPattern(/^\d{1,16}$/u),
      Schema.makeFilter((input) =>
        Number.isSafeInteger(Number(input))
          ? undefined
          : "Use a non-negative safe integer cursor."
      )
    )
  ),
}).check(
  Schema.makeFilter(({ startDate, endDate }) => {
    if (startDate === undefined || endDate === undefined) {
      return startDate === endDate
        ? undefined
        : "Supply both startDate and endDate.";
    }

    const duration = calendarDay(endDate) - calendarDay(startDate);

    return duration <= 0 || duration > maxWindowDays * millisecondsPerDay
      ? "Supply a positive range of at most 3,660 days with an exclusive endDate."
      : undefined;
  }),
  Schema.makeFilter(
    ({ aggregate, fields, groupBy = [], measure, filters = {} }) => {
      const dimensions =
        groupBy.length +
        (fields?.length ?? 0) +
        Object.keys(filters).length +
        Number(measure !== undefined);

      if (dimensions > 48) {
        return "Too many query dimensions.";
      }

      if (
        aggregate === undefined &&
        (groupBy.length > 0 || measure !== undefined)
      ) {
        return "Select an aggregate first.";
      }

      if (aggregate !== undefined && fields !== undefined) {
        return "Use groupBy for aggregated results.";
      }

      if (aggregate === "count" && measure !== undefined) {
        return "Count counts rows. Use sum to total a measure.";
      }

      if (
        aggregate !== undefined &&
        aggregate !== "count" &&
        measure === undefined
      ) {
        return "A numeric measure is required.";
      }

      return groupBy.includes("value")
        ? "The value field is reserved for aggregate results."
        : undefined;
    }
  ),
  Schema.makeFilter(({ aggregate, groupBy = [], sort }) => {
    const outputSort =
      sort === undefined || sort === "value" || groupBy.includes(sort);

    return aggregate !== undefined && !outputSort
      ? "Sort aggregated results by a group field or value."
      : undefined;
  })
);

export const compareSchema = Schema.Struct({
  queries: Schema.Array(querySchema).check(Schema.isBetweenLength(2, 5)),
});

export type ReadQuery = typeof querySchema.Type;

export const decodeQuery = Schema.decodeUnknownSync(querySchema, {
  onExcessProperty: "error",
});

export const decodeCompare = Schema.decodeUnknownSync(compareSchema, {
  onExcessProperty: "error",
});
