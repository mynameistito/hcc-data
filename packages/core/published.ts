import { AsyncLocalStorage } from "node:async_hooks";

import { z } from "zod";

import type { Dataset, Release } from "./types.ts";

type Surface = keyof Dataset["permissions"];

interface Reader {
  fetch: (request: Request) => Promise<Response>;
}

export interface ReleaseBindings {
  PUBLISHED_RELEASES?: Reader;
  LIVE_DATASET?: string;
}

interface Selection {
  dataset: Dataset;
  release?: Release;
  stale: boolean | null;
}

const scope = new AsyncLocalStorage<Selection>();
export const selection = () => scope.getStore();

const row = z.record(
  z.string(),
  z.union([z.number(), z.string(), z.boolean(), z.null()])
);

const snapshot = z.object({
  release: z.object({
    id: z.string(),
    version: z.string().min(1),
    updatedAt: z.string(),
    startDate: z.string().nullable(),
    endDate: z.string().nullable(),
    completeness: z.string(),
    rows: z.array(row).min(1).max(100_000),
  }),
  provenance: z.object({
    sourceUrl: z.string(),
    licence: z.string(),
    rowCount: z.number(),
    permissions: z.object({
      api: z.boolean(),
      web: z.boolean(),
      mcp: z.boolean(),
      export: z.boolean(),
    }),
  }),
  status: z.object({
    degraded: z.boolean(),
    freshness: z.boolean().nullable(),
    lastAttempt: z.string().nullable(),
    lastSuccess: z.string(),
  }),
});

const closed = (source: Dataset): Selection => ({
  dataset: {
    ...source,
    status: "unavailable",
    count: null,
    permissions: { api: false, web: false, mcp: false, export: false },
  },
  stale: true,
});

const verified = (
  source: Dataset,
  channel: Surface,
  payload: z.infer<typeof snapshot>
): Selection => {
  const { release, provenance, status } = payload;
  const fields = new Set(source.fields);

  const matches =
    release.id === source.id &&
    provenance.licence === source.licence &&
    provenance.sourceUrl === source.sourceUrl;

  const allowed =
    provenance.permissions[channel] && source.permissions[channel];

  const schema =
    release.rows.length === provenance.rowCount &&
    release.rows.every((item) =>
      Object.keys(item).every((key) => fields.has(key))
    );

  if (!matches || !allowed || !schema) {
    return closed(source);
  }

  const stale = status.degraded || status.freshness === false;

  return {
    release,
    stale: status.freshness === null && !stale ? null : stale,
    dataset: {
      ...source,
      permissions: {
        web: source.permissions.web && provenance.permissions.web,
        api: source.permissions.api && provenance.permissions.api,
        mcp: source.permissions.mcp && provenance.permissions.mcp,
        export: source.permissions.export && provenance.permissions.export,
      },
      status: stale ? "degraded" : "active",
      lastAttempt: status.lastAttempt,
      lastSuccess: status.lastSuccess,
      count: release.rows.length,
      coverageStart: release.startDate,
      coverageEnd: release.endDate,
      completeness: release.completeness,
    },
  };
};

const surface = (path: string): Surface => {
  if (path === "/mcp") {
    return "mcp";
  }

  if (path.endsWith("/downloads")) {
    return "export";
  }

  return path.startsWith("/api/") ? "api" : "web";
};

const resolve = async (source: Dataset, channel: Surface, reader: Reader) => {
  try {
    const response = await reader.fetch(
      new Request(`https://published/${source.id}?channel=${channel}`, {
        signal: AbortSignal.timeout(3000),
      })
    );

    if (!response.ok) {
      return closed(source);
    }

    return verified(source, channel, snapshot.parse(await response.json()));
  } catch {
    // A configured binding is authoritative, including during withdrawal or outage.
    return closed(source);
  }
};

export const withPublication = async (
  env: ReleaseBindings,
  path: string,
  registry: readonly Dataset[],
  run: () => Promise<Response>
) => {
  const id = env.LIVE_DATASET;

  if (id === undefined) {
    return await run();
  }

  const source = registry.find((dataset) => dataset.id === id);

  if (!source || !env.PUBLISHED_RELEASES || source.privacy === "restricted") {
    return new Response("Publication configuration unavailable", {
      status: 503,
    });
  }

  const choice = await resolve(source, surface(path), env.PUBLISHED_RELEASES);

  return await scope.run(choice, run);
};
