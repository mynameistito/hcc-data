import * as evidence from "../evidence/index.ts";
import { withdrawnDatasetIds } from "../publication/withdrawals.ts";
import * as sources from "../sources/index.ts";
import * as transport from "../transport/index.ts";
import { selection } from "./published.ts";
import type { Dataset, Release } from "./types.ts";

export type { Cell, Dataset, Query, Release, Row, Status } from "./types.ts";

const catalogues = [transport, sources, evidence];

export const releases: Release[] = catalogues
  .flatMap((c) => c.releases)
  .filter((r) => !withdrawnDatasetIds.has(r.id));

const published = new Map(releases.map((release) => [release.id, release]));

if (published.size !== releases.length) {
  throw new Error("Duplicate public release");
}

// Keep source field inventories in the audit trail. Only released columns belong in discovery.
const publicMetadata = (source: Dataset): Dataset => ({
  id: source.id,
  name: source.name,
  category: source.category,
  description: source.description,
  publisher: source.publisher,
  sourceUrl: source.sourceUrl,
  endpoint: source.endpoint,
  type: source.type,
  status: source.status,
  licence: source.licence,
  attribution: source.attribution,
  caveats: source.caveats,
  units: source.units,
  fields: source.fields,
  privacy: source.privacy,
  permissions: source.permissions,
  geography: source.geography,
  itemId: source.itemId,
  layer: source.layer,
  editTime: source.editTime,
  lastAttempt: source.lastAttempt,
  lastSuccess: source.lastSuccess,
  expectedInterval: source.expectedInterval,
  count: source.count,
  keys: source.keys,
  crs: source.crs,
  schemaVersion: source.schemaVersion ?? "1",
  licenceUrl: source.licenceUrl,
  licenceEvidence:
    source.licenceEvidence ??
    source.licenceEvidenceUrl ??
    source.licenceUrl ??
    source.sourceUrl,
  coverageStart:
    source.coverageStart ?? published.get(source.id)?.startDate ?? null,
  coverageEnd: source.coverageEnd ?? published.get(source.id)?.endDate ?? null,
  references: source.references,
  completeness: source.completeness,
});

export const datasets: Dataset[] = catalogues.flatMap((c) =>
  c.datasets.flatMap((d) =>
    withdrawnDatasetIds.has(d.id) ? [] : [publicMetadata(d)]
  )
);

const registry = new Map(datasets.map((dataset) => [dataset.id, dataset]));

if (registry.size !== datasets.length) {
  throw new Error("Duplicate catalogue ID");
}

export const findDataset = (id: string) => {
  const current = selection();

  return current?.dataset.id === id ? current.dataset : registry.get(id);
};

export const currentDatasets = () => {
  const current = selection();

  return current
    ? datasets.map((d) => (d.id === current.dataset.id ? current.dataset : d))
    : datasets;
};

export const findRelease = (id: string) => {
  const current = selection();

  return current?.dataset.id === id ? current.release : published.get(id);
};

for (const release of releases) {
  const source = findDataset(release.id);

  const editorial =
    source?.type === "document-index" || source?.type === "service-notice";

  const reviewed =
    source !== undefined && (editorial || Boolean(source.licence));

  const publishable =
    reviewed &&
    source.privacy !== "restricted" &&
    Object.values(source.permissions).some(Boolean);

  if (!publishable || release.rows.length === 0) {
    throw new Error(`Release not approved for publication: ${release.id}`);
  }
}
