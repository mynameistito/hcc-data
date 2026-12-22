import { z } from "zod";

import previousEvidence from "../../packages/sources/arcgis-evidence.json";
import definitions from "../../packages/sources/arcgis-sources.json";
import {
  evidenceLicence,
  hccDirectory,
} from "../../packages/sources/arcgis.ts";
import type { ArcGisSource } from "../../packages/sources/arcgis.ts";
import { getCount, getItem, getLayer, request, sequence } from "./requests.ts";
import type { ArcGisItem, ArcGisLayer } from "./requests.ts";

const checkedAt = new Date().toISOString();
const sources: ArcGisSource[] = definitions;

const directorySchema = z.object({
  services: z.array(z.object({ name: z.string(), type: z.string() })),
});

const queryCapabilities = (layer: ArcGisLayer | null) => {
  const advanced = layer?.advancedQueryCapabilities;

  const capabilities =
    layer?.capabilities?.split(",").map((capability) => capability.trim()) ??
    [];

  return {
    pagination: advanced?.supportsPagination === true,
    orderBy: advanced?.supportsOrderBy === true,
    statistics: advanced?.supportsStatistics === true,
    capabilities,
  };
};

const layerEvidence = (layer: ArcGisLayer | null) => {
  if (layer === null) {
    return {
      editTime: null,
      pageLimit: null,
      schema: [],
      objectIdField: null,
      geometryType: null,
      timeZone: null,
      crs: null,
      ...queryCapabilities(layer),
    };
  }

  const editMilliseconds =
    layer.editingInfo?.dataLastEditDate ?? layer.editingInfo?.lastEditDate;

  const reference = layer.extent?.spatialReference;
  const crs = reference?.latestWkid ?? reference?.wkid ?? null;

  return {
    editTime:
      editMilliseconds === undefined
        ? null
        : new Date(editMilliseconds).toISOString(),
    pageLimit: layer.maxRecordCount ?? null,
    schema: layer.fields,
    objectIdField: layer.objectIdField,
    geometryType: layer.geometryType ?? null,
    timeZone: layer.dateFieldsTimeReference?.timeZone ?? null,
    ...queryCapabilities(layer),
    crs,
  };
};

// Some ArcGIS account names are a person's email address.
const publisherAccount = (owner: string | null) =>
  owner?.includes("@") === true ? "redacted" : owner;

const itemEvidence = (item: ArcGisItem | null) => ({
  licence: evidenceLicence(item?.licenseInfo ?? ""),
  licenceStatement: Boolean(item?.licenseInfo),
  publisherCredits: item?.accessInformation ?? null,
  publisherAccount: publisherAccount(item?.owner ?? null),
  access: item?.access ?? null,
});

const inspect = async (source: ArcGisSource) => {
  const [metadata, item, count] = await Promise.allSettled([
    getLayer(source),
    getItem(source),
    getCount(source),
  ]);

  const layer = metadata.status === "fulfilled" ? metadata.value : null;
  const publisherItem = item.status === "fulfilled" ? item.value : null;

  const problems = [metadata, item, count].flatMap((result) =>
    result.status === "rejected" ? [String(result.reason)] : []
  );

  if (
    layer?.serviceItemId !== undefined &&
    layer.serviceItemId !== source.itemId
  ) {
    problems.push("Layer service item changed");
  }

  if (
    publisherItem &&
    (publisherItem.access !== "public" || publisherItem.id !== source.itemId)
  ) {
    problems.push("Publisher item access or identity changed");
  }

  const result = {
    id: source.id,
    count: count.status === "fulfilled" ? count.value : null,
    ...layerEvidence(layer),
    ...itemEvidence(publisherItem),
    checkedAt,
    problems,
  };

  process.stdout.write(
    `${result.id}\t${result.count}\t${result.licence ?? "licence unclear"}\t${result.problems.join(", ")}\n`
  );

  return result;
};

const evidence = await sequence(sources, inspect);
const latestById = new Map(evidence.map((entry) => [entry.id, entry]));

for (const prior of previousEvidence) {
  const next = latestById.get(prior.id);

  if (!next) {
    process.stdout.write(`Review removed catalogue entry ${prior.id}\n`);
    continue;
  }

  if (JSON.stringify(prior.schema) !== JSON.stringify(next.schema)) {
    process.stdout.write(`Review schema change for ${prior.id}\n`);
  }

  if (prior.licence !== next.licence || prior.access !== next.access) {
    process.stdout.write(`Review terms or access change for ${prior.id}\n`);
  }
}

try {
  const directory = await request(`${hccDirectory}?f=json`, directorySchema);

  const features = new Set(
    directory.services
      .values()
      .filter(({ type }) => type === "FeatureServer")
      .map(({ name }) => name)
      .toArray()
  );

  const reviewed = new Set(
    sources.flatMap((source) =>
      source.baseUrl === undefined ? [decodeURIComponent(source.service)] : []
    )
  );

  const otherServices = features.difference(reviewed).size;
  const missing = [...reviewed.difference(features)];

  process.stdout.write(
    `Directory comparison: ${otherServices} additional service names outside the reviewed catalogue.\n`
  );

  if (missing.length > 0) {
    process.stdout.write(
      `Review absent directory entries: ${missing.join(", ")}\n`
    );
  }
} catch (error) {
  process.stdout.write(`Directory comparison unavailable: ${String(error)}\n`);
}

await Bun.write(
  new URL("../../packages/sources/arcgis-evidence.json", import.meta.url),
  `${JSON.stringify(evidence, null, 2)}\n`
);
