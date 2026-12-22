import { Schema } from "effect";

import {
  toRelease,
  verifiedSnapshot,
} from "../../packages/ingestion/release.ts";
import { safeKey } from "../../packages/ingestion/source.ts";
import { active, latestAttempt } from "../../packages/ingestion/store.ts";
import type { Json } from "../../packages/ingestion/upstream.ts";
import { withdrawnDatasetIds } from "../../packages/publication/withdrawals.ts";
import type { PublishedEnv } from "./bindings.ts";

const validChannel = Schema.is(
  Schema.Literals(["web", "api", "mcp", "export"])
);

const json = (value: Json, status: number, etag?: string) => {
  const headers = new Headers({ "cache-control": "no-store" });

  if (etag !== undefined) {
    headers.set("etag", etag);
  }

  return Response.json(value, { status, headers });
};

export default {
  async fetch(request: Request, env: PublishedEnv) {
    const url = new URL(request.url);
    const dataset = url.pathname.slice(1);
    const surface = url.searchParams.get("channel");

    if (
      request.method !== "GET" ||
      !safeKey(dataset) ||
      !validChannel(surface) ||
      withdrawnDatasetIds.has(dataset)
    ) {
      return json({ error: "not-found" }, 404);
    }

    try {
      const current = await active(env.DB, dataset);

      if (!current) {
        return json({ error: "not-found" }, 404);
      }

      const { snapshot } = await verifiedSnapshot(
        env.RELEASES,
        dataset,
        current.version
      );

      if (!snapshot.provenance.permissions[surface]) {
        return json({ error: "not-found" }, 404);
      }

      const last = await latestAttempt(env.DB, dataset);
      const interval = snapshot.provenance.expectedInterval;

      return json(
        {
          ...toRelease(snapshot, current.version),
          status: {
            generation: current.generation,
            switchedAt: current.switched_at,
            lastAttempt: last?.created_at ?? null,
            lastSuccess: snapshot.updatedAt,
            freshness:
              interval === null
                ? null
                : Date.now() - Date.parse(snapshot.updatedAt) <=
                  interval * 60_000,
            degraded: last?.status === "failed",
          },
        },
        200,
        `"${current.version}"`
      );
    } catch {
      return json({ error: "release-unavailable" }, 503);
    }
  },
};
