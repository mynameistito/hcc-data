import { describe, expect, test } from "vitest";

import {
  datasets,
  findDataset,
  findRelease,
} from "../../packages/core/index.ts";
import { withPublication } from "../../packages/core/published.ts";
import { handleApi } from "./index.ts";

const id = "cycling-count";
const source = findDataset(id);
const original = findRelease(id);

if (!source || !original) {
  throw new Error("Cycling baseline absent");
}

const payload = {
  release: { ...original, version: "candidate-a" },
  provenance: {
    sourceUrl: source.sourceUrl,
    licence: source.licence,
    rowCount: original.rows.length,
    permissions: source.permissions,
  },
  status: {
    lastSuccess: original.updatedAt,
    lastAttempt: original.updatedAt,
    degraded: false,
    freshness: true,
  },
};

const path = "/api/v1/datasets/cycling-count/records";

const read = async (response: Response, route = path) =>
  await withPublication(
    {
      LIVE_DATASET: id,
      PUBLISHED_RELEASES: {
        fetch: async () => await Promise.resolve(response),
      },
    },
    route.split("?")[0] ?? route,
    datasets,
    async () => await handleApi(new Request(`http://localhost${route}`))
  );

describe("publication boundary", () => {
  test("keeps promoted versions isolated between concurrent public reads", async () => {
    const corrected = {
      ...payload,
      release: { ...payload.release, version: "candidate-b" },
      status: { ...payload.status, degraded: true },
    };

    const [first, next] = await Promise.all([
      read(Response.json(payload)),
      read(Response.json(corrected)),
    ]);

    expect(await first.json()).toMatchObject({
      meta: { version: "candidate-a" },
    });
    expect(await next.json()).toMatchObject({
      meta: { version: "candidate-b", stale: true },
    });
    expect(findRelease(id)?.version).toBe(original.version);
  });

  test("honours withdrawal, disallowed columns and channel changes without reverting to a local copy", async () => {
    const denied = {
      ...payload,
      provenance: {
        ...payload.provenance,
        permissions: { ...payload.provenance.permissions, export: false },
      },
    };

    const changed = {
      ...payload,
      release: {
        ...payload.release,
        rows: payload.release.rows.map((item) => ({
          ...item,
          unreviewed: true,
        })),
      },
    };

    const results = await Promise.all([
      read(new Response(null, { status: 404 })),
      read(new Response(null, { status: 503 })),
      read(Response.json(changed)),
      read(
        Response.json(denied),
        "/api/v1/datasets/cycling-count/downloads?format=csv"
      ),
    ]);

    expect(results.map((result) => result.status)).toStrictEqual([
      422, 422, 422, 422,
    ]);
  });
});
