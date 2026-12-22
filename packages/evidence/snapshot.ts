import type { Dataset, Release, Row } from "../core/types.ts";

export const reviewedOn = "2026-12-22";
export const council = "Hamilton City Council";
export const councilTerms = "https://hamilton.govt.nz/terms-of-use/";
export const hamilton = "Hamilton City territorial authority";

type SnapshotMetadata = Pick<
  Dataset,
  | "id"
  | "name"
  | "category"
  | "description"
  | "publisher"
  | "sourceUrl"
  | "endpoint"
  | "type"
  | "licence"
  | "licenceEvidence"
  | "licenceUrl"
  | "references"
  | "attribution"
  | "caveats"
  | "units"
  | "privacy"
  | "permissions"
  | "geography"
  | "keys"
>;

export const snapshot = (
  metadata: SnapshotMetadata,
  rows: (Row & { date?: string })[],
  completeness: string,
  status: Dataset["status"] = "verified"
) => {
  const dates = rows
    .flatMap(({ date }) => (date === undefined ? [] : [date]))
    .toSorted();

  const dataset: Dataset = {
    ...metadata,
    completeness,
    count: rows.length,
    fields: [...new Set(rows.flatMap(Object.keys))],
    lastSuccess: reviewedOn,
    status,
  };

  return {
    dataset,
    release: {
      id: dataset.id,
      version: `${reviewedOn}.1`,
      updatedAt: reviewedOn,
      startDate: dates.at(0) ?? null,
      endDate: dates.at(-1) ?? null,
      completeness,
      rows,
    },
  } satisfies { dataset: Dataset; release: Release };
};
