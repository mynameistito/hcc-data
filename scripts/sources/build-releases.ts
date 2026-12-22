import { createHash } from "node:crypto";

import { z } from "zod";

import type { Release } from "../../packages/core/types.ts";
import {
  annualEvents,
  complaints,
  foodPremises,
  foodVerifications,
  registrations,
} from "./aggregate-releases.ts";
import { approvedSource } from "./features.ts";
import {
  counters,
  cycleSegments,
  getGeography,
  locations,
  reserves,
  signalSites,
  trafficCounts,
} from "./geometry-releases.ts";
import { sequence } from "./requests.ts";

const geography = await getGeography();
const reservesAndSuburbs = await reserves(geography);

const builders = {
  suburbs: () => reservesAndSuburbs.suburbs,
  parks: () => reservesAndSuburbs.parks,
  playgrounds: async () => await locations("playgrounds", geography),
  facilities: async () => await locations("facilities", geography),
  "swimming-facilities": async () =>
    await locations("swimming-facilities", geography),
  "pedestrian-counters": async () =>
    await counters("pedestrian-counters", geography),
  "cycling-counters": async () => await counters("cycling-counters", geography),
  "off-road-cycle-paths": async () =>
    await cycleSegments("off-road-cycle-paths", geography),
  "on-road-cycle-lanes": async () =>
    await cycleSegments("on-road-cycle-lanes", geography),
  "traffic-signal-sites": async () => await signalSites(geography),
  "traffic-counts": async () => await trafficCounts(geography),
  "dog-complaints": complaints,
  "dog-registrations": registrations,
  "dog-impoundings": async () =>
    await annualEvents("dog-impoundings", "Impounded_Date"),
  "dog-infringements": async () =>
    await annualEvents("dog-infringements", "Date_Issued"),
  "dog-classifications": async () =>
    await annualEvents("dog-classifications", "Lodged_Date"),
  "food-premises": foodPremises,
  "food-registrations": async () =>
    await annualEvents("food-registrations", "Registration_Date"),
  "food-verifications": foodVerifications,
};

const releases = await sequence(
  Object.entries(builders),
  async ([id, builder]): Promise<Release> => {
    const { observed } = approvedSource(id);
    const rows = await builder();

    if (!rows.length) {
      throw new Error(`${id}: empty release`);
    }

    const ordered = rows.toSorted(
      (a, b) =>
        String(a.date ?? "").localeCompare(String(b.date ?? "")) ||
        JSON.stringify(a).localeCompare(JSON.stringify(b))
    );

    const dates = ordered.flatMap(({ date }) => {
      const parsed = z.string().safeParse(date);

      return parsed.success ? [parsed.data] : [];
    });

    const version = createHash("sha256")
      .update(JSON.stringify(ordered))
      .digest("hex")
      .slice(0, 16);

    const updatedAt = observed.editTime ?? observed.checkedAt;

    const completeness =
      id.startsWith("dog-") || id.startsWith("food-")
        ? "Published citywide groups only. Groups below 10 are omitted."
        : "Validated publisher snapshot. Coverage is limited to the features and observations supplied.";

    const outsideOrUnmatched = rows.filter(
      (row) => "suburb" in row && row.suburb === null
    ).length;

    const unmapped = rows.filter(
      (row) => "latitude" in row && row.latitude === null
    ).length;

    process.stdout.write(
      `${id}\t${rows.length} rows\t${unmapped} without coordinates\t${outsideOrUnmatched} without suburb\n`
    );

    return {
      id,
      version,
      updatedAt,
      completeness,
      rows: ordered,
      startDate: dates[0] ?? null,
      endDate: dates.at(-1) ?? null,
    };
  }
);

await Bun.write(
  new URL("../../packages/sources/releases.json", import.meta.url),
  `${JSON.stringify(releases, null, 2)}\n`
);
