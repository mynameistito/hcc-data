import type { Queue } from "@cloudflare/workers-types";

import type {
  Bucket,
  Registry,
  Store,
} from "../../packages/ingestion/store.ts";
import type { AccessConfig } from "./access.ts";
import { productionReview } from "./policy.ts";

export interface PublishedEnv {
  DB: Registry;
  RELEASES: Bucket;
}

export interface IngestionEnv extends AccessConfig, PublishedEnv {
  STAGING: Bucket;
  REFRESH: Pick<Queue<{ id: string }>, "send" | "sendBatch">;
  DEAD_LETTER: string;
  PAUSE_REFRESH: string;
  STAGE: string;
}

export const storage = (env: IngestionEnv): Store => ({
  db: env.DB,
  staging: env.STAGING,
  releases: env.RELEASES,
  authorizeRelease: env.STAGE === "production" ? productionReview : undefined,
});
