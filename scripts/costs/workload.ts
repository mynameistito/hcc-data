import type { Usage } from "./pricing.ts";

const bytesPerGb = 1_000_000_000;
const telemetryRetentionDays = 7;

export const visitorTiers = [1000, 10_000, 100_000, 1_000_000];
const mcpCallsPerVisitor = { high: 20, low: 0.1, moderate: 2 };

type McpDemand = keyof typeof mcpCallsPerVisitor;

export const demandTiers: McpDemand[] = ["low", "moderate", "high"];

export const queueOperations = (payloadBytes: number, actions: number) =>
  // Use Cloudflare's approximate 100 bytes of per-message metadata.
  Math.ceil((payloadBytes + 100) / 64_000) * actions;

export const defaultAssumptions = {
  assetRequestsPerVisitor: 12,
  cacheHitRate: 0.9,
  d1RowsPerMiss: 120,
  days: 30,
  dynamicRequestsPerVisitor: 6,
  mcpCpuMsPerCall: 12,
  mcpRowsPerCall: 300,
  queueBatchSize: 20,
  sampleRate: 0.05,
  sampledEventBytes: 2100,
  scheduledRunsPerDay: 72,
};

export const steadyUsage = (
  visitors: number,
  demand: McpDemand,
  assumptions = defaultAssumptions
) => {
  const dynamicRequests = visitors * assumptions.dynamicRequestsPerVisitor;
  const assetRequests = visitors * assumptions.assetRequestsPerVisitor;
  const mcpCalls = Math.round(visitors * mcpCallsPerVisitor[demand]);

  const cacheMisses = Math.round(
    dynamicRequests * (1 - assumptions.cacheHitRate)
  );

  const scheduledRuns = assumptions.days * assumptions.scheduledRunsPerDay;
  const messages = 10 * scheduledRuns;
  const retryReads = Math.ceil(messages * 0.02);

  const consumerRuns = Math.ceil(
    (messages + retryReads) / assumptions.queueBatchSize
  );

  const workflowRuns = assumptions.days;

  const workerRequests =
    dynamicRequests + mcpCalls + scheduledRuns + consumerRuns + workflowRuns;

  const telemetryIngestedGb =
    (workerRequests * assumptions.sampleRate * assumptions.sampledEventBytes) /
    bytesPerGb;

  const usage: Usage = {
    workerCpuMs:
      (dynamicRequests - cacheMisses) * 0.5 +
      cacheMisses * 5 +
      mcpCalls * assumptions.mcpCpuMsPerCall +
      scheduledRuns * 15 +
      consumerRuns * 30 +
      workflowRuns * 30,
    d1RowsRead:
      cacheMisses * assumptions.d1RowsPerMiss +
      mcpCalls * assumptions.mcpRowsPerCall +
      messages * 200,
    d1RowsWritten: messages * 150,
    d1GbMonths: 3,
    d1Databases: 1,
    r2StandardGbMonths: 25,
    r2StandardClassA: messages * 2,
    r2StandardClassB: cacheMisses * 2 + mcpCalls + messages,
    r2Buckets: 2,
    queueOperations: queueOperations(2048, messages * 3 + retryReads),
    queues: 2,
    durableRequests: scheduledRuns * 2,
    durableGbSeconds: scheduledRuns * 2 * 0.02 * 0.128,
    durableRowsRead: scheduledRuns * 5,
    durableRowsWritten: scheduledRuns * 2,
    durableGbMonths: 0.05,
    workflowSteps: workflowRuns * 12,
    workflowGbMonths: 0.02,
    telemetryGbMonths: (telemetryIngestedGb * telemetryRetentionDays) / 30,
    workerRequests,
    telemetryIngestedGb,
  };

  return {
    usage,
    activity: {
      assetRequests,
      cacheMisses,
      consumerRuns,
      dynamicRequests,
      mcpCalls,
      messages,
      retryReads,
      scheduledRuns,
      workflowRuns,
    },
  };
};

export const historicalBackfill: Usage = {
  workerRequests: 44_500,
  workerCpuMs: 8_000_000,
  d1RowsRead: 600_000_000,
  d1RowsWritten: 85_000_000,
  d1GbMonths: 2,
  r2StandardGbMonths: 160,
  r2StandardClassA: 500_000,
  r2StandardClassB: 1_200_000,
  queueOperations: queueOperations(4096, 800_000 * 3 + 80_000),
  durableRequests: 80_000,
  durableGbSeconds: 80_000 * 0.2 * 0.128,
  durableRowsRead: 800_000,
  durableRowsWritten: 160_000,
  workflowSteps: 600_000,
  workflowGbMonths: 0.6,
  telemetryIngestedGb: 4,
  telemetryGbMonths: (4 * telemetryRetentionDays) / 30,
};
