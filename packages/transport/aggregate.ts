import { Schema } from "effect";

import type { Row } from "../core/types.ts";
import { dayDurationMinutes, localDate } from "./dates.ts";

const parkingSchema = Schema.Struct({
  Infringement_Number: Schema.Union([Schema.Int, Schema.String]),
  Infringement_Date: Schema.String,
  Infringement_Type: Schema.Int,
  Infringement_Amount: Schema.Finite,
  Offence_Category: Schema.String,
  Offence_Code: Schema.optional(Schema.String),
  Offence_Description: Schema.optional(Schema.String),
  Occured_At_Street: Schema.optional(Schema.String),
  Occured_At_Suburb: Schema.optional(Schema.String),
  Is_Towed: Schema.optional(Schema.Boolean),
});

const tripSchema = Schema.Struct({
  Trip_Id: Schema.String,
  Trip_Duration: Schema.Natural,
  Trip_Distance: Schema.Natural,
  Start_Time: Schema.String,
});

const counterSchema = Schema.Struct({
  Counter_Id: Schema.Int,
  Count_Datetime: Schema.String,
  Count_Number: Schema.Int,
});

const detectorSchema = Schema.Struct({
  Site_Number: Schema.Int,
  Detector_Number: Schema.Int,
  Date: Schema.String,
  Count: Schema.optional(Schema.Int),
});

export interface CounterReference {
  name: string;
  intervalMinutes: number;
  latitude: number | null;
  longitude: number | null;
}

export interface DetectorReference {
  name: string;
  latitude: number | null;
  longitude: number | null;
  isCbd: boolean;
  detectors: Set<number>;
}

interface Aggregate {
  count: number;
  cents: number;
}

interface ParkingDay {
  total: Aggregate;
  towed: number;
}

type ParkingDimension = "streets" | "suburbs" | "offences";

export interface ParkingSummary {
  rows: Row[];
  breakdowns: Record<ParkingDimension, Row[]>;
}

interface Bounds {
  startDate: string;
  endBefore: string;
}

const city = "Hamilton";
const minimumPrivateGroup = 10;
const round = (value: number) => Math.round(value * 100) / 100;

const observationDate = (
  timestamp: string,
  { startDate, endBefore }: Bounds
): string => {
  const date = localDate(timestamp);

  if (date < startDate || date >= endBefore) {
    throw new Error("Observation fell outside exclusive source window");
  }

  return date;
};

const register = <T>(seen: Map<string, T>, key: string, value: T): boolean => {
  if (!seen.has(key)) {
    seen.set(key, value);

    return true;
  }

  if (seen.get(key) !== value) {
    throw new Error("Conflicting duplicate in warehouse partition");
  }

  return false;
};

const increment = (total: Aggregate, cents: number): Aggregate => {
  total.count += 1;
  total.cents += cents;

  return total;
};

const forLabel = (
  groups: Map<string, Aggregate>,
  label: string,
  cents: number
): void => {
  groups.set(
    label,
    increment(groups.get(label) ?? { count: 0, cents: 0 }, cents)
  );
};

const streetPattern = /^\p{L}[\p{L}\s.'’&-]{1,70}$/u;
const sensitiveLabel = /\b(?:private|unknown|address|unnamed)\b/iu;

const broadLabel = (value: string | undefined): string => {
  const label = value?.trim().replaceAll(/\s+/gu, " ") ?? "";

  if (!streetPattern.test(label) || sensitiveLabel.test(label)) {
    return "";
  }

  return label.toLocaleUpperCase("en-NZ");
};

const offenceLabel = (row: typeof parkingSchema.Type): string => {
  const code = /^(?<code>[PQ]\d{2,4})\b/u.exec(
    row.Offence_Description?.trim() ?? ""
  )?.groups?.code;

  return code ?? "";
};

const parkingRow = (date: string, name: string, total: Aggregate): Row => ({
  amount: total.cents / 100,
  count: total.count,
  meanAmount: round(total.cents / total.count / 100),
  date,
  name,
});

const suppressBreakdown = (
  groups: Map<string, Aggregate>,
  bounds: Bounds,
  totalCount: number
): Row[] => {
  const visible = [...groups.entries()]
    .filter(
      ([label, total]) => label !== "" && total.count >= minimumPrivateGroup
    )
    .toSorted(
      (a, b) => a[1].count - b[1].count || a[0].localeCompare(b[0], "en-NZ")
    );

  const hiddenCount =
    totalCount - visible.reduce((sum, entry) => sum + entry[1].count, 0);

  if (hiddenCount > 0 && hiddenCount < minimumPrivateGroup) {
    visible.shift();
  }

  return visible.map(([label, total]) => ({
    ...parkingRow(bounds.startDate, label, total),
    periodEndExclusive: bounds.endBefore,
  }));
};

export const aggregateParking = (
  records: readonly unknown[],
  bounds: Bounds
): ParkingSummary => {
  const read = Schema.decodeUnknownSync(parkingSchema);
  const seen = new Map<string, string>();
  const days = new Map<string, ParkingDay>();
  const streets = new Map<string, Aggregate>();
  const suburbs = new Map<string, Aggregate>();
  const offences = new Map<string, Aggregate>();
  let totalCount = 0;

  for (const record of records) {
    const row = read(record);
    const date = observationDate(row.Infringement_Date, bounds);

    if (row.Infringement_Amount < 0) {
      throw new Error("Parking amount is negative");
    }

    if (
      row.Offence_Category.trim().toLowerCase() !== "parking" ||
      !register(seen, String(row.Infringement_Number), JSON.stringify(row))
    ) {
      continue;
    }

    const cents = Math.round(row.Infringement_Amount * 100);
    const day = days.get(date) ?? { total: { cents: 0, count: 0 }, towed: 0 };
    increment(day.total, cents);
    day.towed += Number(row.Is_Towed === true);
    days.set(date, day);
    totalCount += 1;

    forLabel(streets, broadLabel(row.Occured_At_Street), cents);
    forLabel(suburbs, broadLabel(row.Occured_At_Suburb), cents);
    forLabel(offences, offenceLabel(row), cents);
  }

  const rows: Row[] = [];

  for (const [date, day] of days) {
    if (day.total.count >= minimumPrivateGroup) {
      const mayPublishTow =
        day.towed >= minimumPrivateGroup &&
        day.total.count - day.towed >= minimumPrivateGroup;

      rows.push({
        ...parkingRow(date, city, day.total),
        towedCount: mayPublishTow ? day.towed : null,
      });
    }
  }

  return {
    breakdowns: {
      offences: suppressBreakdown(offences, bounds, totalCount),
      streets: suppressBreakdown(streets, bounds, totalCount),
      suburbs: suppressBreakdown(suburbs, bounds, totalCount),
    },
    rows,
  };
};

const median = (values: number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  const right = Math.floor(sorted.length / 2);
  const left = Math.floor((sorted.length - 1) / 2);

  return ((sorted[left] ?? 0) + (sorted[right] ?? 0)) / 2;
};

export const aggregateTrips = (
  records: readonly unknown[],
  bounds: Bounds
): Row[] => {
  const read = Schema.decodeUnknownSync(tripSchema);
  const seen = new Map<string, string>();
  const days = new Map<string, { metres: number; durations: number[] }>();

  for (const record of records) {
    const row = read(record);
    const date = observationDate(row.Start_Time, bounds);

    if (!register(seen, row.Trip_Id, JSON.stringify(row))) {
      continue;
    }

    const period = days.get(date) ?? { durations: [], metres: 0 };
    period.metres += row.Trip_Distance;
    period.durations.push(row.Trip_Duration);
    days.set(date, period);
  }

  const rows: Row[] = [];

  for (const [date, day] of days) {
    const count = day.durations.length;

    if (count >= minimumPrivateGroup) {
      rows.push({
        count,
        date,
        distanceKm: round(day.metres / 1000),
        meanDistanceKm: round(day.metres / count / 1000),
        medianDurationMinutes: round(median(day.durations) / 60),
        name: city,
      });
    }
  }

  return rows;
};

interface SensorDay {
  date: string;
  id: number;
  count: number;
  intervals: number;
}

const sensorTotal = (
  days: Map<string, SensorDay>,
  date: string,
  id: number,
  count: number
): void => {
  const key = `${date}|${id}`;
  const day = days.get(key) ?? { count: 0, intervals: 0, date, id };
  day.count += count;
  day.intervals += 1;
  days.set(key, day);
};

export const aggregateCounters = (
  records: readonly unknown[],
  bounds: Bounds,
  references: ReadonlyMap<number, CounterReference>
): Row[] => {
  const read = Schema.decodeUnknownSync(counterSchema);
  const seen = new Map<string, number>();
  const days = new Map<string, SensorDay>();

  for (const record of records) {
    const row = read(record);
    const date = observationDate(row.Count_Datetime, bounds);
    const key = `${row.Counter_Id}|${row.Count_Datetime}`;

    if (row.Count_Number >= 0 && register(seen, key, row.Count_Number)) {
      sensorTotal(days, date, row.Counter_Id, row.Count_Number);
    }
  }

  return [...days.values()].map(({ date, id, count, intervals }) => {
    const site = references.get(id);
    const cadence = site?.intervalMinutes ?? 0;

    return {
      count,
      date,
      intervals,
      counterId: id,
      expectedIntervals:
        cadence > 0 ? dayDurationMinutes(date) / cadence : null,
      intervalMinutes: cadence || null,
      latitude: site?.latitude ?? null,
      longitude: site?.longitude ?? null,
      name: site?.name ?? `Counter ${id}`,
    };
  });
};

export const aggregateDetectors = (
  records: readonly unknown[],
  bounds: Bounds,
  references: ReadonlyMap<number, DetectorReference>
): Row[] => {
  const read = Schema.decodeUnknownSync(detectorSchema);
  const seen = new Map<string, number>();
  const days = new Map<string, SensorDay>();

  for (const record of records) {
    const row = read(record);
    const date = observationDate(row.Date, bounds);
    const site = references.get(row.Site_Number);

    if (
      site?.detectors.has(row.Detector_Number) !== true ||
      row.Count === undefined ||
      row.Count < 0
    ) {
      continue;
    }

    const key = `${row.Site_Number}|${row.Detector_Number}|${row.Date}`;

    if (register(seen, key, row.Count)) {
      sensorTotal(days, date, row.Site_Number, row.Count);
    }
  }

  return [...days.values()].map(({ date, id, count, intervals }) => {
    const site = references.get(id);

    return {
      count,
      date,
      intervals,
      expectedIntervals:
        ((site?.detectors.size ?? 0) * dayDurationMinutes(date)) / 15,
      isCbd: site?.isCbd ?? false,
      latitude: site?.latitude ?? null,
      longitude: site?.longitude ?? null,
      name: site?.name ?? `SCATS site ${id}`,
      siteNumber: id,
    };
  });
};
