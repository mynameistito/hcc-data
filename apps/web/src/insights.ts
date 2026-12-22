import type { Row } from "../../../packages/core/types.ts";
import type { Point } from "./model.ts";
import { numeric, publicRows, text } from "./rows.ts";

export interface Change {
  name: string;
  before: number;
  after: number;
}

const yearOf = (row: Row) => text(row, "date").slice(0, 4);

const titleCase = (value: string) =>
  value.toLowerCase().replaceAll(/\b[a-z]/gu, (letter) => letter.toUpperCase());

const census = () => publicRows("census-population");

const dwelling = (kind: string) => (row: Row) => text(row, "name") === kind;

const growth = () => {
  const people = census();
  const homes = publicRows("private-dwellings");
  const years = homes.map(yearOf).toSorted();
  const [from] = years;
  const to = years.at(-1);

  const change = (
    name: string,
    rows: Row[],
    matches: (row: Row) => boolean
  ) => {
    const before = rows.find((row) => yearOf(row) === from && matches(row));
    const after = rows.find((row) => yearOf(row) === to && matches(row));

    return before && after
      ? [
          {
            name,
            before: numeric(before, "count"),
            after: numeric(after, "count"),
          },
        ]
      : [];
  };

  const rows: Change[] = [
    ...change("People", people, () => true),
    ...change("Occupied homes", homes, dwelling("Occupied private dwellings")),
    ...change(
      "Unoccupied homes",
      homes,
      dwelling("Unoccupied private dwellings")
    ),
    ...change(
      "Homes being built",
      homes,
      dwelling("Private dwellings under construction")
    ),
  ];

  return from !== undefined && to !== undefined && rows.length > 1
    ? { from, to, rows }
    : null;
};

// Quieter sites swing by large percentages on small counts.
const listedMinimum = 3000;
const listedRoads = 6;

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;

  return sorted.length % 2 === 1
    ? upper
    : (upper + (sorted[middle - 1] ?? 0)) / 2;
};

const matchedSites = (from: string, to: string) => {
  const sites = new Map<string, Row[]>();

  for (const row of publicRows("traffic-counts")) {
    if (row.direction === "Both" && [from, to].includes(yearOf(row))) {
      const key = String(row.siteId);
      sites.set(key, [...(sites.get(key) ?? []), row]);
    }
  }

  return [...sites.values()].flatMap((rows) => {
    const before = rows.find((row) => yearOf(row) === from);
    const after = rows.find((row) => yearOf(row) === to);

    if (!(before && after && rows.length === 2)) {
      return [];
    }

    return [
      {
        name: titleCase(text(after, "name").replace(/ \(.+\)$/u, "")),
        before: numeric(before, "count"),
        after: numeric(after, "count"),
      },
    ];
  });
};

// A road can have several survey sites. Keep the one that changed most.
const strongestPerRoad = (sites: Change[]) => {
  const roads = new Map<string, Change>();

  for (const site of sites) {
    if (!roads.has(site.name)) {
      roads.set(site.name, site);
    }
  }

  return [...roads.values()].slice(0, listedRoads);
};

const traffic = () => {
  const people = census();
  const [first] = people;
  const last = people.at(-1);

  if (!(first && last)) {
    return null;
  }

  const from = yearOf(first);
  const to = yearOf(last);
  const sites = matchedSites(from, to);

  if (sites.length === 0) {
    return null;
  }

  const listed = sites
    .filter(({ before }) => before >= listedMinimum)
    .toSorted((a, b) => b.after - b.before - (a.after - a.before));

  return {
    from,
    to,
    sites: sites.length,
    typical: median(sites.map(({ before, after }) => after / before - 1)),
    population: numeric(last, "count") / numeric(first, "count") - 1,
    busier: strongestPerRoad(
      listed.filter(({ before, after }) => after > before)
    ),
    quieter: strongestPerRoad(
      listed.filter(({ before, after }) => after < before).toReversed()
    ),
  };
};

const dogs = () => {
  const registered = new Map(
    publicRows("dog-registrations").map((row) => [
      yearOf(row),
      numeric(row, "count"),
    ])
  );

  // Impounding records start part way through 2001.
  const rate = (id: string): Point[] =>
    publicRows(id).flatMap((row) => {
      const total = registered.get(yearOf(row));

      return total !== undefined && total > 0 && yearOf(row) > "2001"
        ? [
            {
              period: yearOf(row),
              value: (100 * numeric(row, "count")) / total,
            },
          ]
        : [];
    });

  const impounded = rate("dog-impoundings");

  return impounded.length > 1
    ? { impounded, complaints: rate("dog-complaints") }
    : null;
};

const topics = {
  growth: new Set(["", "population", "housing"]),
  traffic: new Set(["", "traffic", "traffic/history"]),
  dogs: new Set(["", "animals", "animals/impounding", "animals/complaints"]),
};

export const insightsFor = (path: string) => ({
  growth: topics.growth.has(path) ? growth() : null,
  traffic: topics.traffic.has(path) ? traffic() : null,
  dogs: topics.dogs.has(path) ? dogs() : null,
});

export type Insights = ReturnType<typeof insightsFor>;
