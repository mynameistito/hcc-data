import { createHash } from "node:crypto";

import type { Dataset, Release } from "../core/types.ts";

const publicationPolicyVersion = "2026-12-22.2";

export interface ManifestEntry {
  datasetId: string;
  type: string;
  digest: string;
  releaseVersion: string | null;
  rowCount: number;
  outputFields: string[];
  permissions: Dataset["permissions"];
  privacy: Dataset["privacy"];
  licence: Dataset["licence"];
}

export interface ReleaseManifest {
  format: 1;
  policyVersion: string;
  entries: ManifestEntry[];
}

const isNumeric = (cell: Release["rows"][number][string]): cell is number =>
  Object.prototype.toString.call(cell) === "[object Number]";

const manifestEntries = (
  datasets: readonly Dataset[],
  releases: readonly Release[],
  denied: ReadonlySet<string>
): ManifestEntry[] => {
  const releaseById = new Map(releases.map((release) => [release.id, release]));
  const datasetIds = new Set(datasets.map(({ id }) => id));

  if (
    datasetIds.size !== datasets.length ||
    releaseById.size !== releases.length
  ) {
    throw new Error("Catalogue or release IDs are duplicated");
  }

  for (const { id } of releases) {
    if (!datasetIds.has(id)) {
      throw new Error(`Release ${id} has no catalogue entry`);
    }
  }

  return datasets
    .map((dataset) => {
      if (denied.has(dataset.id)) {
        throw new Error(
          `Withdrawn dataset ${dataset.id} is present in the public catalogue`
        );
      }

      const release = releaseById.get(dataset.id) ?? null;
      const declared = new Set(dataset.fields);

      for (const row of release?.rows ?? []) {
        for (const [field, cell] of Object.entries(row)) {
          if (!declared.has(field)) {
            throw new Error(
              `${dataset.id} contains an undeclared output field: ${field}`
            );
          }

          if (isNumeric(cell) && !Number.isFinite(cell)) {
            throw new Error(
              `${dataset.id} contains a non-finite value in ${field}`
            );
          }
        }
      }

      const digest = createHash("sha256")
        .update(
          JSON.stringify({
            dataset,
            release,
            policyVersion: publicationPolicyVersion,
          })
        )
        .digest("hex");

      return {
        datasetId: dataset.id,
        type: dataset.type,
        releaseVersion: release?.version ?? null,
        rowCount: release?.rows.length ?? 0,
        outputFields: [...dataset.fields],
        permissions: { ...dataset.permissions },
        privacy: dataset.privacy,
        licence: dataset.licence,
        digest,
      };
    })
    .toSorted((left, right) =>
      left.datasetId.localeCompare(right.datasetId, "en-NZ")
    );
};

export const createManifest = (
  datasets: readonly Dataset[],
  releases: readonly Release[],
  denied: ReadonlySet<string>
): ReleaseManifest => ({
  format: 1,
  policyVersion: publicationPolicyVersion,
  entries: manifestEntries(datasets, releases, denied),
});

export const verifyManifest = (
  actual: ReleaseManifest,
  recordedBody: string
): void => {
  const recorded: unknown = JSON.parse(recordedBody);

  if (JSON.stringify(actual) !== JSON.stringify(recorded)) {
    throw new Error(
      "Publication manifest differs from bundled artefacts. Regenerate it and obtain approval for changed digests."
    );
  }
};
