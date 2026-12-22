import { z } from "zod";

import type { Cell } from "../../packages/core/types.ts";
import evidence from "../../packages/sources/arcgis-evidence.json";
import definitions from "../../packages/sources/arcgis-sources.json";
import type { ArcGisSource } from "../../packages/sources/arcgis.ts";
import { queryUrl } from "../../packages/sources/arcgis.ts";
import { featureResponse, getCount, request, sequence } from "./requests.ts";

type Evidence = (typeof evidence)[number];

interface ApprovedSource {
  definition: ArcGisSource;
  observed: Evidence;
  key: string;
}

export const approvedSource = (id: string): ApprovedSource => {
  const definition = definitions.find((entry) => entry.id === id);
  const observed = evidence.find((entry) => entry.id === id);

  if (!(definition && observed)) {
    throw new Error(`Unknown source ${id}`);
  }

  const { access, licence, problems, objectIdField } = observed;

  if (access !== "public" || licence !== "CC BY 4.0") {
    throw new Error(`Missing approval evidence for ${id}`);
  }

  if (problems.length > 0 || objectIdField === null) {
    throw new Error(`Missing verified source fields for ${id}`);
  }

  return { definition, observed, key: objectIdField };
};

export const requireFields = (
  source: ApprovedSource,
  fields: string[]
): void => {
  const missing = fields.filter(
    (name) => !source.observed.schema.some((field) => field.name === name)
  );

  if (missing.length) {
    throw new Error(`${source.definition.id}: missing ${missing.join(", ")}`);
  }
};

interface ExtractOptions {
  where?: string;
  outSR?: 2193 | 4326;
}

const extractPage = async (
  source: ApprovedSource,
  parameters: Record<string, string>,
  offset: number,
  outSR: ExtractOptions["outSR"]
) => {
  const page = await request(
    queryUrl(source.definition, {
      ...parameters,
      resultOffset: String(offset),
    }),
    featureResponse
  );

  const spatialReference =
    page.spatialReference?.latestWkid ?? page.spatialReference?.wkid;

  if (outSR !== undefined && spatialReference !== outSR) {
    throw new Error(
      `${source.definition.id}: unexpected response spatial reference`
    );
  }

  return page;
};

export const features = async (
  id: string,
  fields: string[],
  options: ExtractOptions = {}
) => {
  const source = approvedSource(id);
  const fieldNames = [...new Set([source.key, ...fields])];
  requireFields(source, fieldNames);

  const where = options.where ?? "1=1";
  const expected = await getCount(source.definition, where);
  const pageSize = Math.min(source.observed.pageLimit ?? 500, 1000);

  if (expected < 1 || (expected > pageSize && !source.observed.pagination)) {
    throw new Error(`${id}: empty source or unsupported pagination`);
  }

  const parameters = {
    where,
    returnGeometry: String(options.outSR !== undefined),
    outFields: fieldNames.join(","),
    orderByFields: source.key,
    resultRecordCount: String(pageSize),
  };

  const requestParameters =
    options.outSR === undefined
      ? parameters
      : { ...parameters, outSR: String(options.outSR) };

  const offsets = Array.from(
    { length: Math.ceil(expected / pageSize) },
    (_, index) => index * pageSize
  );

  const pages = await sequence(
    offsets,
    async (offset) =>
      await extractPage(source, requestParameters, offset, options.outSR)
  );

  const rows = pages.flatMap((page) => page.features);

  if (
    rows.length !== expected ||
    pages.at(-1)?.exceededTransferLimit === true
  ) {
    throw new Error(`${id}: record count changed during extraction`);
  }

  const identifiers = rows.map(({ attributes }) =>
    z.number().int().parse(attributes[source.key])
  );

  if (new Set(identifiers).size !== expected) {
    throw new Error(`${id}: duplicate source object ID`);
  }

  return rows;
};

const textParser = z.string().trim().min(1);

const numericParser = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^-?\d+(?:\.\d+)?$/u)
    .transform(Number),
]);

export const label = (value: Cell | undefined): string | null => {
  const result = textParser.safeParse(value);

  return result.success ? result.data.replaceAll(/\s+/gu, " ") : null;
};

export const number = (value: Cell | undefined): number | null => {
  const result = numericParser.safeParse(value);

  return result.success ? result.data : null;
};
