import { HccError } from "../../packages/sdk/index.ts";
import type { Dataset, HccClient } from "../../packages/sdk/index.ts";

const hiddenStatuses = new Set(["restricted", "excluded"]);

const permitsMcp = (dataset: Dataset) =>
  dataset.permissions.mcp &&
  dataset.permissions.api &&
  dataset.privacy !== "restricted" &&
  !hiddenStatuses.has(dataset.status);

export const publicDataset = async (
  client: HccClient,
  id: string,
  signal: AbortSignal
) => {
  const result = await client.getDataset(id, { signal });

  if (!permitsMcp(result.data)) {
    throw new HccError("Dataset is unavailable through MCP.", {
      code: "DATASET_UNAVAILABLE",
      status: 404,
    });
  }

  return result;
};

export const publicCatalogue = async (
  client: HccClient,
  signal: AbortSignal
) => {
  const result = await client.listDatasets({ signal });

  return { ...result, data: result.data.filter(permitsMcp) };
};
