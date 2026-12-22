import type { Row } from "../core/types.ts";
import { holidayNotice, kerbsideGuide } from "./documents.ts";
import { council, councilTerms, reviewedOn, snapshot } from "./snapshot.ts";

export const wasteLinks = {
  councilLookup: kerbsideGuide,
  binDay: "https://bin-day.mynameistito.com/",
  binSorter: "https://hamilton.govt.nz/fight-the-landfill",
} as const;

export const binsByWeek = {
  red: ["Rubbish wheelie bin", "Food scraps bin"],
  yellow: ["Recycling wheelie bin", "Glass crate", "Food scraps bin"],
} as const;

const holidayChanges = [
  { date: "2026-12-25", collectionDate: "2026-12-26" },
  { date: "2027-01-01", collectionDate: "2027-01-02" },
] as const;

const holidayRows = holidayChanges.map(
  (change) =>
    ({
      ...change,
      name: "Christmas and New Year kerbside change",
      putOutBy: "07:00",
      timezone: "Pacific/Auckland",
      sourceUrl: holidayNotice,
      publishedOn: "2026-12-14",
      reviewedOn,
    }) satisfies Row
);

export const wasteSnapshot = snapshot(
  {
    id: "waste-holiday-changes",
    name: "Kerbside holiday collection changes",
    category: "waste",
    description:
      "Confirmed changes to collections for eligible properties over Christmas and New Year 2026/27.",
    type: "service-notice",
    publisher: council,
    sourceUrl: holidayNotice,
    endpoint: holidayNotice,
    licence: null,
    licenceEvidence:
      "HCC-Data transcription of two factual dates from a Council service notice.",
    references: [councilTerms],
    attribution:
      "Dates sourced from Hamilton City Council's notice of 14 December 2026",
    caveats: [
      "The date field is the usual collection date. Collection date is the replacement date.",
      "Check the Council address finder for property eligibility and actual bin schedules.",
    ],
    units: "collection changes",
    geography: "Eligible Hamilton kerbside collection area",
    keys: ["date"],
    privacy: "public",
    permissions: { web: true, api: true, mcp: true, export: true },
  },
  holidayRows,
  "Both date changes in the Council's 14 December 2026 notice."
);

export const findKerbsideHolidayChange = (usualDate: string) => {
  const change = holidayChanges.find(({ date }) => date === usualDate);

  return change ? { ...change, sourceUrl: holidayNotice } : undefined;
};

type BinWeek = keyof typeof binsByWeek;

export interface ConfirmedCollection {
  date: string;
  week: BinWeek;
}

const isLocalDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    return false;
  }

  const instant = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(instant.getTime()) &&
    instant.toISOString().slice(0, 10) === value
  );
};

// Dates must already reflect holiday changes from the resident's chosen lookup.
export const createKerbsideCalendar = (
  collections: readonly ConfirmedCollection[]
): string => {
  if (collections.length === 0) {
    throw new Error("A kerbside calendar requires at least one collection");
  }

  const stamp = new Date().toISOString().replaceAll(/[:-]|\.\d{3}/gu, "");
  const dates = new Map<string, BinWeek>();

  for (const { date, week } of collections) {
    if (!(isLocalDate(date) && Object.hasOwn(binsByWeek, week))) {
      throw new Error("Invalid date or bin week for a kerbside calendar event");
    }

    const existing = dates.get(date);

    if (existing && existing !== week) {
      throw new Error("Conflicting bin weeks for a kerbside calendar event");
    }

    dates.set(date, week);
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HCC-Data//Kerbside collections//EN",
    ...[...dates]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, week]) => {
        const day = date.replaceAll("-", "");

        const summary =
          week === "red"
            ? "Rubbish and food scraps"
            : "Recycling, glass and food scraps";

        return [
          "BEGIN:VEVENT",
          `UID:kerbside-${day}-${week}@hcc-data`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${day}`,
          `SUMMARY:${summary.replaceAll(",", "\\,")}`,
          "END:VEVENT",
        ];
      }),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
};
