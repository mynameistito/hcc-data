import { describe, expect, test } from "vitest";

import {
  binsByWeek,
  createKerbsideCalendar,
  datasets,
  findKerbsideHolidayChange,
  releases,
  searchEvidence,
  wasteLinks,
} from "./index.ts";

describe("evidence releases", () => {
  test("publishes one release for each dataset", () => {
    expect(releases.map(({ id }) => id).toSorted()).toStrictEqual(
      [...new Set(datasets.map(({ id }) => id))].toSorted()
    );
  });

  test("uses approved data, declared fields and unique record keys", () => {
    const checks = datasets.map((dataset) => {
      const release = releases.find(({ id }) => id === dataset.id);

      const keys = release?.rows.map((row) =>
        (dataset.keys ?? []).map((key) => row[key]).join("|")
      );

      return {
        id: dataset.id,
        allowed:
          dataset.privacy !== "restricted" &&
          (dataset.type === "document-index" ||
            dataset.type === "service-notice" ||
            dataset.licence === "CC BY 4.0"),
        count: release?.rows.length,
        fields: [...new Set(release?.rows.flatMap(Object.keys))].toSorted(),
        uniqueKeys: new Set(keys).size,
      };
    });

    expect(checks).toStrictEqual(
      datasets.map(({ id, count, fields }) => ({
        id,
        count,
        allowed: true,
        fields: fields.toSorted(),
        uniqueKeys: count,
      }))
    );
  });

  test("keeps the published census totals and their geographic and source context", () => {
    const dwellings = releases.find(({ id }) => id === "private-dwellings");

    expect(dwellings).toMatchObject({
      startDate: "2018-03-06",
      endDate: "2023-03-07",
    });
    expect(
      dwellings?.rows.filter(({ name }) => name === "Total private dwellings")
    ).toMatchObject([
      {
        date: "2018-03-06",
        geographyCode: "016",
        count: 58_449,
        verificationState: "verified",
      },
      {
        date: "2023-03-07",
        geographyCode: "016",
        count: 65_403,
        verificationState: "verified",
      },
    ]);
  });

  test("publishes comparable Census counts separately from resident estimates", () => {
    const census = releases.find(({ id }) => id === "census-population");

    expect(census?.rows.map(({ date, count }) => [date, count])).toStrictEqual([
      ["2013-03-05", 141_612],
      ["2018-03-06", 160_911],
      ["2023-03-07", 174_741],
    ]);
    expect(
      releases.find(({ id }) => id === "population-estimates")?.rows
    ).toMatchObject([
      { date: "2026-06-30", count: 193_000, status: "provisional" },
    ]);
  });
});

describe("official document search", () => {
  test("matches case-insensitive terms across document names and topics", () => {
    expect(
      searchEvidence("  COUNCIL CÓntract AWARD  ", "council")
    ).toMatchObject([{ id: "gets-34428029", kind: "notice" }]);
    expect(searchEvidence("council contract award", "housing")).toStrictEqual(
      []
    );
    expect(searchEvidence("unmatched-document")).toStrictEqual([]);
  });

  test("returns the reviewed links for a subject on a blank search", () => {
    const metadata = releases.find(({ id }) => id === "environment-evidence");

    expect(searchEvidence(" ", "environment")).toStrictEqual(metadata?.rows);
    expect(metadata?.startDate).toBeNull();
    expect(metadata?.endDate).toBeNull();
  });
});

describe("kerbside information", () => {
  test("publishes verified replacement dates and no property identifiers", () => {
    const waste = datasets.filter(({ category }) => category === "waste");
    const release = releases.find(({ id }) => id === "waste-holiday-changes");

    expect(waste.flatMap(({ fields }) => fields)).not.toStrictEqual(
      expect.arrayContaining([
        expect.stringMatching(/address|parcel|objectId|latitude|longitude/iu),
      ])
    );
    expect(release?.rows).toMatchObject([
      { date: "2026-12-25", collectionDate: "2026-12-26" },
      { date: "2027-01-01", collectionDate: "2027-01-02" },
    ]);
    expect(findKerbsideHolidayChange("2026-12-25")).toMatchObject({
      collectionDate: "2026-12-26",
    });
    expect(findKerbsideHolidayChange("2027-01-04")).toBeUndefined();
  });

  test("provides plain links and the bin types for each week", () => {
    expect(
      Object.values(wasteLinks).every((url) => new URL(url).search === "")
    ).toBe(true);
    expect(binsByWeek.yellow).toContain("Glass crate");
  });

  test("generates sorted, deduplicated all-day events from confirmed dates and bin weeks", () => {
    const withExtraData = {
      date: "2027-01-02",
      week: "red",
      privateNote: "keep private",
    } as const;

    const calendar = createKerbsideCalendar([
      withExtraData,
      { date: "2026-12-26", week: "yellow" },
      withExtraData,
    ]);

    expect(calendar).toContain("BEGIN:VCALENDAR\r\nVERSION:2.0");
    expect(calendar).toContain("SUMMARY:Recycling\\, glass and food scraps");
    expect(calendar.match(/DTSTART;VALUE=DATE:\d+/gu)).toStrictEqual([
      "DTSTART;VALUE=DATE:20261226",
      "DTSTART;VALUE=DATE:20270102",
    ]);
    expect(calendar).not.toContain("keep private");
  });

  test("rejects invalid calendar dates and conflicting bin weeks", () => {
    expect(() =>
      createKerbsideCalendar([{ date: "2027-02-29", week: "red" }])
    ).toThrow("Invalid date");
    expect(() =>
      createKerbsideCalendar([
        { date: "2027-01-02\r\nLOCATION:private", week: "red" },
      ])
    ).toThrow("Invalid date");
    expect(() =>
      createKerbsideCalendar([
        { date: "2027-01-02", week: "red" },
        { date: "2027-01-02", week: "yellow" },
      ])
    ).toThrow("Conflicting bin weeks");
  });
});
