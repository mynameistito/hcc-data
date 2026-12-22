import { Option, Schema } from "effect";

import type { Row } from "../core/types.ts";
import { isDate, shiftDate } from "./dates.ts";

interface DateWindow {
  startDate: string;
  endDate: string;
}

interface MatchedCounts {
  sensorCount: number;
  daysPerPeriod: number;
  firstCount: number;
  secondCount: number;
  change: number;
  percentChange: number | null;
}

const dates = ({ startDate, endDate }: DateWindow): string[] => {
  if (
    !isDate(startDate) ||
    !isDate(endDate) ||
    endDate < startDate ||
    endDate >= shiftDate(startDate, 366)
  ) {
    throw new Error("Comparison requires between one and 366 calendar days");
  }

  const result: string[] = [];

  for (
    let cursor = startDate;
    cursor <= endDate;
    cursor = shiftDate(cursor, 1)
  ) {
    result.push(cursor);
  }

  return result;
};

type SensorField = "counterId" | "siteNumber";

const sensorObservation = Schema.Struct({
  count: Schema.Natural,
  date: Schema.String,
  expectedIntervals: Schema.Natural,
  intervals: Schema.Natural,
});

type SensorObservation = typeof sensorObservation.Type;

const readSensor = Schema.decodeUnknownOption(sensorObservation);
const readId = Schema.decodeUnknownOption(Schema.Int);

const readParking = Schema.decodeUnknownOption(
  Schema.Struct({ amount: Schema.Finite, count: Schema.Natural })
);

const sensorDays = (
  rows: readonly Row[],
  field: SensorField
): Map<number, Map<string, SensorObservation>> => {
  const counters = new Map<number, Map<string, SensorObservation>>();

  for (const row of rows) {
    const id = readId(row[field]);
    const observation = readSensor(row);

    if (Option.isNone(id) || Option.isNone(observation)) {
      continue;
    }

    const sensor =
      counters.get(id.value) ?? new Map<string, SensorObservation>();

    if (sensor.has(observation.value.date)) {
      throw new Error("Duplicate sensor-date row");
    }

    sensor.set(observation.value.date, observation.value);
    counters.set(id.value, sensor);
  }

  return counters;
};

const completeObservations = (
  calendar: readonly string[],
  sensor: ReadonlyMap<string, SensorObservation>
): number[] | null => {
  const totals: number[] = [];

  for (const date of calendar) {
    const observation = sensor.get(date);

    if (
      observation === undefined ||
      observation.expectedIntervals <= 0 ||
      observation.intervals !== observation.expectedIntervals
    ) {
      return null;
    }

    totals.push(observation.count);
  }

  return totals;
};

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

export const compareMatchedDetections = (
  rows: readonly Row[],
  sensorField: SensorField,
  first: DateWindow,
  second: DateWindow
): MatchedCounts | null => {
  const firstDates = dates(first);
  const secondDates = dates(second);

  if (firstDates.length !== secondDates.length) {
    throw new Error(
      "Use the same number of calendar days in each comparison period"
    );
  }

  let firstCount = 0;
  let secondCount = 0;
  let sensorCount = 0;

  for (const sensor of sensorDays(rows, sensorField).values()) {
    const earlier = completeObservations(firstDates, sensor);
    const later = completeObservations(secondDates, sensor);

    if (earlier !== null && later !== null) {
      firstCount += sum(earlier);
      secondCount += sum(later);
      sensorCount += 1;
    }
  }

  if (sensorCount === 0) {
    return null;
  }

  const change = secondCount - firstCount;

  return {
    daysPerPeriod: firstDates.length,
    percentChange: firstCount === 0 ? null : (change / firstCount) * 100,
    change,
    firstCount,
    secondCount,
    sensorCount,
  };
};

export const summariseParking = (rows: readonly Row[]) => {
  let count = 0;
  let cents = 0;

  for (const row of rows) {
    const parsed = readParking(row);

    if (Option.isSome(parsed)) {
      count += parsed.value.count;
      cents += Math.round(parsed.value.amount * 100);
    }
  }

  return {
    amount: cents / 100,
    meanAmount: count === 0 ? null : cents / count / 100,
    count,
  };
};
