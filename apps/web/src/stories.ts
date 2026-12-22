import { Predicate } from "effect";

import type { Row } from "../../../packages/core/types.ts";
import { frame, project } from "./river.ts";
import { numeric, publicRows, text } from "./rows.ts";
import { slug } from "./topics.ts";

const mapLayers = [
  { name: "Parks", ids: ["parks"], unit: "parks and reserves" },
  { name: "Playgrounds", ids: ["playgrounds"], unit: "playgrounds" },
  {
    name: "Cycleways",
    ids: ["off-road-cycle-paths", "on-road-cycle-lanes"],
    unit: "cycle path and lane segments",
  },
  {
    name: "Traffic signals",
    ids: ["traffic-signal-sites"],
    unit: "signal sites",
  },
  {
    name: "Walking counters",
    ids: ["pedestrian-counters"],
    unit: "counter locations",
  },
];

const located = (row: Row) => {
  const { latitude, longitude } = row;

  if (!(Predicate.isNumber(latitude) && Predicate.isNumber(longitude))) {
    return null;
  }

  const point = project(longitude, latitude);

  const across = point.x >= 0 && point.x <= frame.width;
  const down = point.y >= 0 && point.y <= frame.height;

  return across && down ? point : null;
};

const cityMap = () =>
  mapLayers.flatMap(({ name, ids, unit }) => {
    const rows = ids.flatMap(publicRows);

    const dots = rows.flatMap((row) => {
      const point = located(row);

      return point ? [`M${point.x} ${point.y}h0`] : [];
    });

    return dots.length > 0
      ? [{ name, unit, ids, count: rows.length, path: dots.join("") }]
      : [];
  });

const kilometresPerDegree = 111.2;

const distance = (from: Row, to: Row) => {
  const latitude = numeric(from, "latitude");

  const east =
    (numeric(to, "longitude") - numeric(from, "longitude")) *
    Math.cos((latitude * Math.PI) / 180);

  return (
    Math.hypot(east, numeric(to, "latitude") - latitude) * kilometresPerDegree
  );
};

const suburbs = () => {
  const playgrounds = publicRows("playgrounds");

  return publicRows("suburbs")
    .map((row) => {
      const area = numeric(row, "areaHa");
      const name = text(row, "name");

      return {
        name,
        slug: slug(name),
        point: located(row),
        reserveShare: area > 0 ? numeric(row, "reserveAreaHa") / area : 0,
        playgrounds: playgrounds.filter((item) => item.suburb === name).length,
        nearestPlayground: Math.min(
          ...playgrounds.map((item) => distance(row, item))
        ),
      };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name, "en-NZ"));
};

const binChanges = (today: string) =>
  publicRows("waste-holiday-changes").flatMap((row) => {
    const usual = text(row, "date");
    const replacement = text(row, "collectionDate");

    return replacement >= today
      ? [{ usual, replacement, source: text(row, "sourceUrl") }]
      : [];
  });

export const cityStories = (today: string) => ({
  map: cityMap(),
  suburbs: suburbs(),
  bins: binChanges(today),
});

export type CityStories = ReturnType<typeof cityStories>;
