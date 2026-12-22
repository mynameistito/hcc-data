import type { Release } from "../../packages/core/types.ts";
import type { Source } from "../../packages/ingestion/source.ts";
import { invalid } from "../../packages/ingestion/upstream.ts";
import { productionIssues } from "../../packages/publication/approval.ts";
import approvals from "../../packages/publication/approvals.json" with { type: "json" };
import { createManifest } from "../../packages/publication/manifest.ts";
import { withdrawnDatasetIds } from "../../packages/publication/withdrawals.ts";

export const reviewManifest = (source: Source, release: Release) => {
  if (withdrawnDatasetIds.has(source.dataset.id)) {
    throw invalid("Dataset has been withdrawn", "quality");
  }

  return createManifest([source.dataset], [release], withdrawnDatasetIds);
};

export const productionReview = (source: Source, release: Release) => {
  if (productionIssues(reviewManifest(source, release), approvals).length > 0) {
    throw invalid("Release digest lacks production approval", "quality");
  }
};
