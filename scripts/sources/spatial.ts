import polygonClipping from "polygon-clipping";
import type { MultiPolygon, Pair, Ring } from "polygon-clipping";

export type Point = Pair;

const signedArea = (ring: Ring): number => {
  const [first] = ring;

  if (!first) {
    return 0;
  }

  let twiceArea = 0;

  for (let index = 1; index < ring.length; index += 1) {
    const previous = ring[index - 1];
    const current = ring[index];

    if (previous && current) {
      twiceArea +=
        (previous[0] - first[0]) * (current[1] - first[1]) -
        (previous[1] - first[1]) * (current[0] - first[0]);
    }
  }

  return twiceArea / 2;
};

const ringContains = ([x, y]: Point, ring: Ring): boolean => {
  let inside = false;
  let previous = ring.at(-1);

  for (const [nextX, nextY] of ring) {
    if (previous) {
      const [previousX, previousY] = previous;

      if (
        nextY > y !== previousY > y &&
        x < ((previousX - nextX) * (y - nextY)) / (previousY - nextY) + nextX
      ) {
        inside = !inside;
      }
    }

    previous = [nextX, nextY];
  }

  return inside;
};

export const contains = (point: Point, geometry: MultiPolygon): boolean =>
  geometry.some(
    ([outer, ...holes]) =>
      outer !== undefined &&
      ringContains(point, outer) &&
      !holes.some((hole) => ringContains(point, hole))
  );

export const polygons = (rings: Ring[]): MultiPolygon => {
  const outerPolygons = rings
    .values()
    .filter((ring) => signedArea(ring) < 0)
    .map((ring) => [ring])
    .toArray();

  const holes = rings.filter((ring) => signedArea(ring) > 0);

  for (const hole of holes) {
    const [first] = hole;

    const host =
      first &&
      outerPolygons
        .filter(([outer]) => outer !== undefined && ringContains(first, outer))
        .toSorted(
          ([a], [b]) =>
            Math.abs(signedArea(a ?? [])) - Math.abs(signedArea(b ?? []))
        )[0];

    if (!host) {
      throw new Error("ArcGIS polygon has an unmatched interior ring");
    }

    host.push(hole);
  }

  if (!outerPolygons.length) {
    throw new Error("ArcGIS polygon has no usable exterior ring");
  }

  return outerPolygons;
};

export const clip = (
  geometry: MultiPolygon,
  boundary: MultiPolygon
): MultiPolygon => polygonClipping.intersection(geometry, boundary);

export const union = (geometries: MultiPolygon[]): MultiPolygon => {
  const [first, ...remaining] = geometries;

  return first ? polygonClipping.union(first, ...remaining) : [];
};

export const area = (geometry: MultiPolygon): number =>
  geometry.reduce(
    (total, [outer, ...holes]) =>
      total +
      Math.abs(signedArea(outer ?? [])) -
      holes.reduce(
        (holeArea, hole) => holeArea + Math.abs(signedArea(hole)),
        0
      ),
    0
  );

export const representativePoint = (geometry: MultiPolygon): Point | null => {
  const outer = [...geometry].toSorted(
    (first, second) => area([second]) - area([first])
  )[0]?.[0];

  if (!outer) {
    return null;
  }

  const minX = Math.min(...outer.map(([x]) => x));
  const maxX = Math.max(...outer.map(([x]) => x));
  const minY = Math.min(...outer.map(([, y]) => y));
  const maxY = Math.max(...outer.map(([, y]) => y));
  const midpoint: Point = [(minX + maxX) / 2, (minY + maxY) / 2];

  if (contains(midpoint, geometry)) {
    return midpoint;
  }

  // The extent centre may fall outside a concave or multipart locality.
  for (let y = 1; y < 12; y += 1) {
    for (let x = 1; x < 12; x += 1) {
      const candidate: Point = [
        minX + ((maxX - minX) * x) / 12,
        minY + ((maxY - minY) * y) / 12,
      ];

      if (contains(candidate, geometry)) {
        return candidate;
      }
    }
  }

  return null;
};

export const lineMidpoint = (paths: Point[][]): Point | null => {
  const [longest] = paths.toSorted(
    (first, second) => second.length - first.length
  );

  if (!longest) {
    return null;
  }

  const middle = Math.floor((longest.length - 1) / 2);
  const start = longest[middle];
  const end = longest[middle + 1];

  return start && end
    ? [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
    : (start ?? null);
};

export const inHamiltonRegion = ([x, y]: Point): boolean =>
  x >= 175.05 && x <= 175.45 && y >= -38.02 && y <= -37.62;
