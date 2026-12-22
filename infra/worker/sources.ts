import type { Source } from "../../packages/ingestion/source.ts";
import { liveCyclingSource } from "../../packages/transport/live.ts";

export const sources = new Map<string, Source>([
  [liveCyclingSource.dataset.id, liveCyclingSource],
]);
