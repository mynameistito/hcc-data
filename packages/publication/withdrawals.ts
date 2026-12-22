import records from "./withdrawals.json";

interface Withdrawal {
  datasetId: string;
  reason: string;
  recordedAt: string;
  evidence: string;
}

const withdrawals: readonly Withdrawal[] = records;

export const withdrawnDatasetIds: ReadonlySet<string> = new Set(
  withdrawals.map(({ datasetId }) => datasetId)
);
