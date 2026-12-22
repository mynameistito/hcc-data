import { describe, expect, test } from "vitest";

import {
  aggregateCounters,
  aggregateDetectors,
  aggregateParking,
  aggregateTrips,
} from "./aggregate.ts";
import { compareMatchedDetections, summariseParking } from "./analytics.ts";
import { dayDurationMinutes } from "./dates.ts";

const window = { endBefore: "2026-12-11", startDate: "2026-12-10" };

describe("transport aggregate releases", () => {
  test("filters Traffic via category when type is shared, removes exact duplicates and suppresses small complements", () => {
    const base = {
      Infringement_Amount: 70,
      Infringement_Date: window.startDate,
      Infringement_Type: 14,
      Is_Towed: false,
      Occured_At_Street: "Frost Rd",
      Occured_At_Suburb: "Hamilton Central",
      Offence_Category: "Parking",
      Offence_Description: "P106 Parked over time limit",
    };

    const notices = Array.from({ length: 10 }, (_, number) => ({
      ...base,
      Infringement_Number: number,
    }));

    const result = aggregateParking(
      [
        ...notices,
        notices[0],
        {
          ...base,
          Infringement_Number: 770,
          Occured_At_Street: "Unique street",
          Offence_Category: "Traffic",
        },
        {
          ...base,
          Infringement_Number: 1000,
          Occured_At_Street: "One more street",
        },
      ],
      window
    );

    expect(result.rows).toStrictEqual([
      {
        amount: 770,
        count: 11,
        date: window.startDate,
        meanAmount: 70,
        name: "Hamilton",
        towedCount: null,
      },
    ]);
    expect(result.breakdowns.streets).toStrictEqual([]);
    expect(summariseParking(result.rows)).toStrictEqual({
      amount: 770,
      count: 11,
      meanAmount: 70,
    });
  });

  test("publishes only trip aggregates and suppresses days smaller than ten", () => {
    const records = Array.from({ length: 10 }, (_, number) => ({
      Device_Id: "private",
      End_Time: "2026-12-10T10:30:00",
      Start_Time: "2026-12-10T10:15:00",
      Trip_Distance: 1500,
      Trip_Duration: 900,
      Trip_Id: String(number),
      Vehicle_Id: "private",
    }));

    expect(aggregateTrips(records.slice(1), window)).toStrictEqual([]);
    expect(aggregateTrips(records, window)).toStrictEqual([
      {
        count: 10,
        date: window.startDate,
        distanceKm: 15,
        meanDistanceKm: 1.5,
        medianDurationMinutes: 15,
        name: "Hamilton",
      },
    ]);
  });

  test("preserves detector gaps, excludes unselected detectors and retains a measured zero", () => {
    const date = "2026-12-10T10:15:00";

    const references = new Map([
      [
        1,
        {
          detectors: new Set([1, 2]),
          isCbd: true,
          latitude: null,
          longitude: null,
          name: "Intersection",
        },
      ],
    ]);

    expect(
      aggregateDetectors(
        [
          { Count: 0, Date: date, Detector_Number: 1, Site_Number: 1 },
          { Date: date, Detector_Number: 2, Site_Number: 1 },
          { Count: 900, Date: date, Detector_Number: 3, Site_Number: 1 },
        ],
        window,
        references
      )
    ).toStrictEqual([
      {
        count: 0,
        date: window.startDate,
        expectedIntervals: 192,
        intervals: 1,
        isCbd: true,
        latitude: null,
        longitude: null,
        name: "Intersection",
        siteNumber: 1,
      },
    ]);
  });

  test("rejects an observation on the exclusive end date", () => {
    expect(() =>
      aggregateCounters(
        [
          {
            Count_Datetime: "2026-12-11 00:00:00",
            Count_Number: 0,
            Counter_Id: 11,
          },
        ],
        window,
        new Map()
      )
    ).toThrow("outside exclusive source window");
  });

  test("matches complete counters and keeps percentage changes undefined at zero", () => {
    const first = { endDate: "2026-12-10", startDate: "2026-12-10" };
    const second = { endDate: "2026-12-11", startDate: "2026-12-11" };

    const rows = [
      {
        count: 0,
        counterId: 10,
        date: first.startDate,
        expectedIntervals: 96,
        intervals: 96,
      },
      {
        count: 15,
        counterId: 10,
        date: second.startDate,
        expectedIntervals: 96,
        intervals: 96,
      },
      {
        count: 40,
        counterId: 11,
        date: second.startDate,
        expectedIntervals: 96,
        intervals: 94,
      },
    ];

    expect(
      compareMatchedDetections(rows, "counterId", first, second)
    ).toStrictEqual({
      change: 15,
      daysPerPeriod: 1,
      firstCount: 0,
      percentChange: null,
      secondCount: 15,
      sensorCount: 1,
    });
  });

  test("calculates New Zealand's 23- and 25-hour changeover days", () => {
    expect(dayDurationMinutes("2026-09-27")).toBe(1380);
    expect(dayDurationMinutes("2026-04-05")).toBe(1500);
    expect(dayDurationMinutes("2026-12-10")).toBe(1440);
  });
});
