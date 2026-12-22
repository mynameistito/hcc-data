import type { MultiPolygon } from "polygon-clipping";

import type { Row } from "../../packages/core/types.ts";
import { approvedSource, features, label, number } from "./features.ts";
import type { Feature } from "./requests.ts";
import {
  area,
  clip,
  contains,
  inHamiltonRegion,
  lineMidpoint,
  polygons,
  representativePoint,
  union,
} from "./spatial.ts";
import type { Point } from "./spatial.ts";

interface Locality {
  id: number;
  name: string;
  geographic: MultiPolygon;
  projected: MultiPolygon;
  territory: string | null;
}

interface Geography {
  localities: Locality[];
  city: MultiPolygon;
}

const geometry = (feature: Feature): MultiPolygon =>
  polygons(feature.geometry?.rings ?? []);

export const getGeography = async (): Promise<Geography> => {
  const where = "territorial_authority LIKE '%Hamilton City%'";
  const cityWhere = "TA2026_V1_00_NAME = 'Hamilton City'";
  const cityFields = ["TA2026_V1_00_NAME"];

  const [linz, cityResult] = await Promise.all([
    features("suburbs", ["id", "name", "territorial_authority"], {
      where,
      outSR: 4326,
    }),
    features("city-boundary-stats-nz", cityFields, {
      where: cityWhere,
      outSR: 4326,
    }),
  ]);

  const [projectedLinz, projectedCityResult] = await Promise.all([
    features("suburbs", ["id"], { where, outSR: 2193 }),
    features("city-boundary-stats-nz", cityFields, {
      where: cityWhere,
      outSR: 2193,
    }),
  ]);

  const [cityFeature] = cityResult;
  const [projectedCityFeature] = projectedCityResult;

  if (
    cityResult.length !== 1 ||
    projectedCityResult.length !== 1 ||
    !cityFeature ||
    !projectedCityFeature
  ) {
    throw new Error("Expected one Stats NZ Hamilton City boundary");
  }

  const city = geometry(cityFeature);
  const projectedCity = geometry(projectedCityFeature);

  const projected = new Map(
    projectedLinz.map((feature) => [
      number(feature.attributes.id),
      geometry(feature),
    ])
  );

  const localities = linz.flatMap((feature) => {
    const id = number(feature.attributes.id);
    const name = label(feature.attributes.name);
    const projectedRings = projected.get(id);

    if (id === null || name === null || !projectedRings) {
      throw new Error(
        "LINZ locality is missing a stable ID, name or projected polygon"
      );
    }

    const geographic = clip(geometry(feature), city);
    const projectedPolygon = clip(projectedRings, projectedCity);

    return geographic.length && projectedPolygon.length
      ? [
          {
            id,
            name,
            geographic,
            territory: label(feature.attributes.territorial_authority),
            projected: projectedPolygon,
          },
        ]
      : [];
  });

  if (new Set(localities.map(({ id }) => id)).size !== localities.length) {
    throw new Error("Duplicate LINZ locality ID");
  }

  return { localities, city };
};

const localityFor = (point: Point, geography: Geography): string | null => {
  if (!contains(point, geography.city)) {
    return null;
  }

  const matches = geography.localities.filter(({ geographic }) =>
    contains(point, geographic)
  );

  return matches.length === 1 ? (matches[0]?.name ?? null) : null;
};

const coordinates = (feature: Feature): Point | null => {
  const x = number(feature.geometry?.x ?? feature.attributes.Longitude);
  const y = number(feature.geometry?.y ?? feature.attributes.Latitude);

  return x === null || y === null ? null : [x, y];
};

const mapped = (point: Point | null, geography: Geography): Row => {
  if (!(point && inHamiltonRegion(point))) {
    return { longitude: null, latitude: null, suburb: null };
  }

  return {
    longitude: +point[0].toFixed(6),
    latitude: +point[1].toFixed(6),
    suburb: localityFor(point, geography),
  };
};

const slug = (name: string): string =>
  name
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

export const reserves = async (
  geography: Geography
): Promise<{ parks: Row[]; suburbs: Row[] }> => {
  const [geographicReserves, projectedReserves] = await Promise.all([
    features("parks", ["Reserve_Name", "Freedom_Camping"], { outSR: 4326 }),
    features("parks", [], { outSR: 2193 }),
  ]);

  const parks = geographicReserves.map((feature) => {
    const { attributes } = feature;
    const point = representativePoint(geometry(feature));

    return {
      reserveId: number(attributes.OBJECTID),
      name: label(attributes.Reserve_Name) ?? "Unnamed reserve parcel",
      freedomCamping: label(attributes.Freedom_Camping),
      ...mapped(point, geography),
    };
  });

  const suburbRows = geography.localities.map((locality) => {
    const point = representativePoint(locality.geographic);

    const parkOverlap = union(
      projectedReserves
        .map((feature) => clip(geometry(feature), locality.projected))
        .filter((overlap) => overlap.length)
    );

    const areaHa = area(locality.projected) / 10_000;
    const reserveAreaHa = area(parkOverlap) / 10_000;

    if (areaHa <= 0 || reserveAreaHa > areaHa + 0.001) {
      throw new Error(`Invalid projected area for ${locality.name}`);
    }

    return {
      suburbId: locality.id,
      name: locality.name,
      slug: slug(locality.name),
      territorialAuthority: locality.territory,
      areaHa: +areaHa.toFixed(2),
      reserveAreaHa: +reserveAreaHa.toFixed(2),
      ...mapped(point, geography),
      suburb: locality.name,
    };
  });

  return {
    parks,
    suburbs: suburbRows.toSorted((a, b) =>
      a.name.localeCompare(b.name, "en-NZ")
    ),
  };
};

export const locations = async (
  id: string,
  geography: Geography
): Promise<Row[]> => {
  if (id === "playgrounds") {
    const rows = await features(
      id,
      ["Park_Name", "Playground_Location_Type", "Type", "Installation_Year"],
      { outSR: 4326 }
    );

    return rows.map((feature) => ({
      playgroundId: number(feature.attributes.OBJECTID),
      name: label(feature.attributes.Park_Name) ?? "Unnamed playground",
      type: label(feature.attributes.Type),
      locationType: label(feature.attributes.Playground_Location_Type),
      installationYear: number(feature.attributes.Installation_Year),
      ...mapped(coordinates(feature), geography),
    }));
  }

  const { key } = approvedSource(id);

  const rows = await features(
    id,
    ["Name", "Category", "Sub_Category", "Type", "Ownership_Type"],
    { outSR: 4326 }
  );

  return rows.map((feature) => ({
    facilityId: number(feature.attributes[key]),
    name: label(feature.attributes.Name) ?? "Unnamed facility",
    type: label(feature.attributes.Type),
    category: label(feature.attributes.Category),
    subcategory: label(feature.attributes.Sub_Category),
    ownership: label(feature.attributes.Ownership_Type),
    ...mapped(coordinates(feature), geography),
  }));
};

export const counters = async (
  id: string,
  geography: Geography
): Promise<Row[]> => {
  const rows = await features(id, [
    "Counter_Id",
    "Name",
    "Site_Id",
    "Site_Name",
    "Interval",
    "Latitude",
    "Longitude",
    "Is_Active",
    "Installation_Date",
  ]);

  const results = rows.map((feature) => {
    const { attributes } = feature;
    const counterId = number(attributes.Counter_Id);

    if (counterId === null) {
      throw new Error(`${id}: missing counter ID`);
    }

    const installation = number(attributes.Installation_Date);
    const activity = attributes.Is_Active;

    return {
      counterId,
      name: label(attributes.Name) ?? `Counter ${counterId}`,
      site: label(attributes.Site_Name),
      siteId: number(attributes.Site_Id),
      intervalMinutes: number(attributes.Interval),
      active:
        activity === null
          ? null
          : number(activity) === 1 ||
            activity === true ||
            label(activity)?.toLowerCase() === "true",
      installationDate:
        installation === null
          ? null
          : new Date(installation).toISOString().slice(0, 10),
      ...mapped(coordinates(feature), geography),
    };
  });

  return reconcileReferenceRows(results, "counterId", id);
};

export const signalSites = async (geography: Geography): Promise<Row[]> => {
  const rows = await features("traffic-signal-sites", [
    "Site_Number",
    "Road_1",
    "Road_2",
    "Road_3",
    "Site_Type",
    "Latitude",
    "Longitude",
  ]);

  const results = rows.map((feature) => ({
    siteId: number(feature.attributes.Site_Number),
    name:
      [
        feature.attributes.Road_1,
        feature.attributes.Road_2,
        feature.attributes.Road_3,
      ]
        .values()
        .map(label)
        .filter(Boolean)
        .toArray()
        .join(" / ") || "Unnamed intersection",
    siteType: label(feature.attributes.Site_Type),
    ...mapped(coordinates(feature), geography),
  }));

  return reconcileReferenceRows(results, "siteId", "traffic-signal-sites");
};

const reconcileReferenceRows = (
  rows: Row[],
  key: string,
  id: string
): Row[] => {
  const unique = new Map<Row[string], Row>();

  for (const row of rows) {
    const previous = unique.get(row[key] ?? null);

    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
      throw new Error(
        `${id}: conflicting public attributes for ${key} ${row[key]}`
      );
    }

    unique.set(row[key] ?? null, row);
  }

  return [...unique.values()];
};

export const trafficCounts = async (geography: Geography): Promise<Row[]> => {
  const id = "traffic-counts";

  const yearFields = approvedSource(id)
    .observed.schema.map(({ name }) => name)
    .filter((name) => /^Year20\d\d$/u.test(name));

  const trafficFeatures = await features(
    id,
    ["Site_Number", "Site_Name", "Direction", ...yearFields],
    { outSR: 4326 }
  );

  return trafficFeatures.flatMap((feature) => {
    const { attributes } = feature;

    const location: Row = {
      siteId: number(attributes.Site_Number),
      sourceRecordId: number(attributes.OBJECTID),
      name: label(attributes.Site_Name) ?? "Unnamed traffic site",
      direction: label(attributes.Direction),
      ...mapped(coordinates(feature), geography),
    };

    return yearFields.flatMap((field) => {
      const count = number(attributes[field]);

      if (count === null || count <= 0) {
        return [];
      }

      return [{ ...location, date: `${field.slice(4)}-01-01`, count }];
    });
  });
};

export const cycleSegments = async (
  id: string,
  geography: Geography
): Promise<Row[]> => {
  const streetField =
    id === "off-road-cycle-paths" ? "Strreet_Name" : "Street_Name";

  const rows = await features(id, ["Type", streetField, "Length_m_"], {
    outSR: 4326,
  });

  return rows.map((feature) => ({
    segmentId: number(feature.attributes.OBJECTID),
    name: label(feature.attributes[streetField]) ?? "Unnamed segment",
    type: label(feature.attributes.Type),
    lengthMetres: number(feature.attributes.Length_m_),
    ...mapped(lineMidpoint(feature.geometry?.paths ?? []), geography),
  }));
};
