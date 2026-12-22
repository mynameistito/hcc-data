import { describe, expect, test } from "vitest";

import definitions from "./arcgis-sources.json";
import { datasets, releases } from "./index.ts";

describe("public data catalogue", () => {
  test("all 31 ArcGIS appendix layers have a reviewed item, count and schema", () => {
    const appendix = definitions.filter((source) => "briefFields" in source);

    const entries = appendix.map((source) =>
      datasets.find(({ id }) => id === source.id)
    );

    const unverified = entries.filter(
      (entry) =>
        entry === undefined ||
        entry.lastSuccess === null ||
        !entry.licenceEvidenceUrl.includes(entry.itemId) ||
        entry.sourceCount === null
    );

    expect(appendix).toHaveLength(31);
    expect(unverified).toStrictEqual([]);
    expect(
      datasets.find(({ id }) => id === "parking-arcgis")?.sourceCount
    ).toBe(100);
  });

  test("only licensed snapshots have public read permissions", () => {
    const failures = datasets.flatMap((dataset) => {
      const release = releases.find(({ id }) => id === dataset.id);

      const permissionsAgree = Object.values(dataset.permissions).every(
        (allowed) => allowed === Boolean(release)
      );

      if (release) {
        const fields = [...new Set(release.rows.flatMap(Object.keys))];

        const keys = release.rows.map((row) =>
          JSON.stringify(dataset.keys?.map((key) => row[key]))
        );

        return [
          !permissionsAgree && "permissions",
          dataset.licence !== "CC BY 4.0" && "licence",
          dataset.count !== release.rows.length && "count",
          JSON.stringify(fields) !== JSON.stringify(dataset.fields) && "fields",
          new Set(keys).size !== keys.length && "duplicate keys",
        ].flatMap((issue) =>
          issue === false ? [] : [`${dataset.id}: ${issue}`]
        );
      }

      return permissionsAgree ? [] : [dataset.id];
    });

    expect(failures).toStrictEqual([]);
    expect(new Set(datasets.map(({ id }) => id)).size).toBe(datasets.length);
    expect(new Set(releases.map(({ id }) => id)).size).toBe(releases.length);
    expect(
      datasets.find(({ id }) => id === "playgrounds-2026")?.permissions.export
    ).toBe(false);
  });

  test("hamilton places carry usable points and clipped locality areas", () => {
    const playgrounds = releases.find(({ id }) => id === "playgrounds");
    const suburbs = releases.find(({ id }) => id === "suburbs");
    const names = new Set(suburbs?.rows.map(({ name }) => name));

    const missing = [
      "Dinsdale",
      "Frankton",
      "Hamilton East",
      "Rototuna",
      "Claudelands",
    ].filter((name) => !names.has(name));

    const badArea = suburbs?.rows.filter(
      (row) =>
        Number(row.areaHa) <= 0 ||
        Number(row.reserveAreaHa) > Number(row.areaHa)
    );

    const badCoordinates = playgrounds?.rows.filter((row) => {
      const latitude = Number(row.latitude);
      const longitude = Number(row.longitude);

      return !(
        latitude > -38.02 &&
        latitude < -37.62 &&
        longitude > 175.05 &&
        longitude < 175.45
      );
    });

    expect(playgrounds?.rows.length).toBeGreaterThan(50);
    expect(missing).toStrictEqual([]);
    expect(badArea).toStrictEqual([]);
    expect(badCoordinates).toStrictEqual([]);
  });

  test("sensitive metadata and small cells stay out of aggregate rows", () => {
    const aggregateIds = new Set(
      datasets
        .filter(({ privacy }) => privacy === "aggregate")
        .map(({ id }) => id)
    );

    const approved = new Set(["date", "count", "action", "name"]);

    const unsuitable = releases
      .filter(({ id }) => aggregateIds.has(id))
      .flatMap(({ rows }) =>
        rows.filter(
          (row) =>
            Number(row.count) < 10 ||
            Object.keys(row).some((key) => !approved.has(key))
        )
      );

    expect(aggregateIds.has("dog-complaints")).toBe(true);
    expect(aggregateIds.has("food-verifications")).toBe(true);
    expect(unsuitable).toStrictEqual([]);
  });
});
