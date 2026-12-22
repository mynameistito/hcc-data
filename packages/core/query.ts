import { Data, Schema } from "effect";

import {
  calendarDay,
  decodeQuery,
  isPublicField,
  maxWindowDays,
  millisecondsPerDay,
} from "./contracts.ts";
import type { ReadQuery } from "./contracts.ts";
import type { Cell, Release, Row } from "./types.ts";

export class ReadError extends Data.TaggedError("ReadError")<{
  readonly code: string;
  readonly status: number;
  readonly message: string;
}> {}

export const invalid = (message: string): never => {
  throw new ReadError({ code: "invalid_query", status: 400, message });
};

const isString = Schema.is(Schema.String);
const isFiniteNumber = Schema.is(Schema.Finite);

export const readCell = (row: Row, key: string) =>
  Object.hasOwn(row, key) ? row[key] : undefined;

export const fieldsOf = (rows: Row[]) => {
  const fields = new Set<string>();

  for (const row of rows) {
    for (const field of Object.keys(row)) {
      if (isPublicField(field)) {
        fields.add(field);
      }
    }
  }

  return [...fields];
};

const validatedQuery = (query: ReadQuery) => {
  try {
    return decodeQuery(query);
  } catch {
    return invalid(
      "Invalid query options. Check field names, dates, pagination and aggregation."
    );
  }
};

const validateFields = (query: ReadQuery, fields: Set<string>) => {
  const {
    startDate,
    fields: selected = [],
    filters = {},
    groupBy = [],
    measure,
    aggregate,
    sort,
  } = query;

  const keys = [...selected, ...Object.keys(filters), ...groupBy];

  if (measure !== undefined) {
    keys.push(measure);
  }

  if (aggregate === undefined && sort !== undefined) {
    keys.push(sort);
  }

  if (keys.some((key) => !fields.has(key))) {
    invalid("Use only fields listed in the public schema.");
  }

  if (startDate !== undefined && !fields.has("date")) {
    invalid("This release does not support date filtering.");
  }
};

const withinWindow = (row: Row, startDate: string, endDate: string) => {
  const date = readCell(row, "date");
  const end = readCell(row, "periodEndExclusive");

  if (end !== undefined && (!isString(end) || end > endDate)) {
    return false;
  }

  return (
    isString(date) &&
    date >= startDate &&
    date < endDate &&
    Number.isFinite(calendarDay(date))
  );
};

const maxScannedRows = 100_000;

const select = (rows: Row[], query: ReadQuery) => {
  if (rows.length > maxScannedRows) {
    invalid("The release exceeds the query budget of 100,000 scanned rows.");
  }

  validateFields(query, new Set(fieldsOf(rows)));
  const { startDate, endDate } = query;
  const filters = Object.entries(query.filters ?? {});

  return rows.filter((row) => {
    if (
      startDate !== undefined &&
      endDate !== undefined &&
      !withinWindow(row, startDate, endDate)
    ) {
      return false;
    }

    return filters.every(([key, value]) => readCell(row, key) === value);
  });
};

const nonAdditive = new Set([
  "census-population",
  "private-dwellings",
  "dog-registrations",
  "population-estimates",
  "traffic-counts",
  "business-locations",
]);

const additive = new Set([
  "count",
  "amount",
  "distanceKm",
  "lengthMetres",
  "areaHa",
  "reserveAreaHa",
  "towedCount",
  "intervals",
  "expectedIntervals",
]);

const metric = (rows: Row[], query: ReadQuery) => {
  const { aggregate, measure } = query;

  if (aggregate === "count") {
    return rows.length;
  }

  if (measure === undefined) {
    return invalid("A numeric measure is required.");
  }

  let count = 0;
  let sum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const row of rows) {
    const value = readCell(row, measure);

    if (value === null || value === undefined) {
      continue;
    }

    if (!isFiniteNumber(value)) {
      return invalid("Select a numeric measure.");
    }

    count += 1;
    sum += value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  if (aggregate === "sum" && !additive.has(measure)) {
    return invalid("This measure is not additive.");
  }

  if (
    rows.length > 1 &&
    nonAdditive.has(query.dataset) &&
    aggregate === "sum"
  ) {
    return invalid(
      "This measure cannot be summed across observations. Select a single period and category, or group by the original keys."
    );
  }

  if (count === 0) {
    return null;
  }

  if (aggregate === "max") {
    return max;
  }

  if (aggregate === "min") {
    return min;
  }

  if (!Number.isFinite(sum)) {
    return invalid("The aggregate exceeds the finite numeric range.");
  }

  return aggregate === "mean" ? sum / count : sum;
};

const pick = (row: Row, fields: readonly string[]) =>
  Object.fromEntries(fields.map((key) => [key, readCell(row, key) ?? null]));

const publicRow = (row: Row) => {
  const keys = Object.keys(row);
  const fields = keys.filter(isPublicField);

  return keys.length === fields.length ? row : pick(row, fields);
};

const summarise = (rows: Row[], query: ReadQuery): Row[] => {
  const groupBy = query.groupBy ?? [];
  const groups = new Map<string, { dimensions: Row; rows: Row[] }>();

  for (const row of rows) {
    const dimensions = pick(row, groupBy);
    const key = JSON.stringify(dimensions);
    const group = groups.get(key);

    if (group) {
      group.rows.push(row);
    } else {
      groups.set(key, { dimensions, rows: [row] });
    }

    if (groups.size > 5000) {
      invalid("Narrow the selection to at most 5,000 groups.");
    }
  }

  return Array.from(groups.values(), (group) => ({
    ...group.dimensions,
    value: metric(group.rows, query),
  }));
};

export const selectRows = (rows: Row[], query: ReadQuery) =>
  select(rows, validatedQuery(query)).map(publicRow);

const compare = (a: Cell | undefined, b: Cell | undefined) => {
  if (isFiniteNumber(a) && isFiniteNumber(b)) {
    return a - b;
  }

  return String(a ?? "").localeCompare(String(b ?? ""), "en-NZ");
};

export const queryRows = (release: Release, query: ReadQuery) => {
  const options = validatedQuery(query);
  const { aggregate, sort, fields, order, limit = 100, cursor = "0" } = options;
  const offset = Number(cursor);
  const matching = select(release.rows, options);

  const rows =
    aggregate === undefined ? matching : summarise(matching, options);

  if (sort !== undefined) {
    const direction = order === "desc" ? -1 : 1;
    rows.sort(
      (a, b) => compare(readCell(a, sort), readCell(b, sort)) * direction
    );
  }

  const page = rows.slice(offset, offset + limit);

  return {
    data:
      fields === undefined
        ? page.map(publicRow)
        : page.map((row) => pick(row, fields)),
    total: rows.length,
    nextCursor: offset + limit < rows.length ? String(offset + limit) : null,
  };
};

interface DailyObservation {
  date: string;
  value: number | null;
}

// A window is complete only when it contains a value for every calendar day.
export const rollingAverage = (
  observations: readonly DailyObservation[],
  days: number
): DailyObservation[] => {
  if (!Number.isInteger(days) || days < 1 || days > maxWindowDays) {
    return invalid("Use a rolling window from 1 to 3,660 days.");
  }

  if (observations.length > maxWindowDays) {
    return invalid("Use at most 3,660 daily observations.");
  }

  let previousDay = Number.NEGATIVE_INFINITY;
  let consecutive = 0;

  return observations.map(({ date, value }, index) => {
    const day = calendarDay(date);

    if (!Number.isFinite(day) || day <= previousDay) {
      return invalid("Use valid, strictly increasing observation dates.");
    }

    if (value !== null && !Number.isFinite(value)) {
      return invalid("Use finite observations or null for missing values.");
    }

    if (day - previousDay !== millisecondsPerDay) {
      consecutive = 0;
    }

    previousDay = day;
    consecutive = value === null ? 0 : consecutive + 1;

    if (consecutive < days) {
      return { date, value: null };
    }

    let sum = 0;

    for (let i = index - days + 1; i <= index; i += 1) {
      const observation = observations[i]?.value;

      if (observation === undefined || observation === null) {
        return invalid(
          "A complete rolling window requires daily observations."
        );
      }

      sum += observation;
    }

    if (!Number.isFinite(sum)) {
      return invalid("The rolling average exceeds the finite numeric range.");
    }

    return { date, value: sum / days };
  });
};

export const matchedPeriods = (startDate: string, endDate: string) => {
  const start = calendarDay(startDate);
  const end = calendarDay(endDate);
  const duration = end - start;

  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > maxWindowDays * millisecondsPerDay
  ) {
    return invalid(
      "Supply a positive range of at most 3,660 days with an exclusive endDate."
    );
  }

  const previousStart = new Date(start - duration).toISOString().slice(0, 10);

  if (!Number.isFinite(calendarDay(previousStart))) {
    return invalid("The previous period is outside the supported calendar.");
  }

  return {
    current: { startDate, endDate },
    previous: { startDate: previousStart, endDate: startDate },
  };
};
