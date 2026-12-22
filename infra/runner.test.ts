import { readFile } from "node:fs/promises";

import { Effect } from "effect";
import { Miniflare } from "miniflare";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  advanceJob,
  candidateKey,
  promoteJob,
  rollback,
} from "../packages/ingestion/runner.ts";
import { validDate } from "../packages/ingestion/source.ts";
import type { Source } from "../packages/ingestion/source.ts";
import {
  active,
  jobById,
  recoverJob,
  startJob,
} from "../packages/ingestion/store.ts";
import type { Store } from "../packages/ingestion/store.ts";
import { invalid } from "../packages/ingestion/upstream.ts";
import ingestion from "./worker/ingestion.ts";
import { productionReview } from "./worker/policy.ts";
import published from "./worker/published.ts";
import { sources } from "./worker/sources.ts";

const date = "2026-01-03T00:00:00.000Z";
const dataset = "fixture";
const localStorageTimeoutMs = 20_000;
let store: Store;

const source: Source = {
  dataset: {
    id: dataset,
    name: "Synthetic storage fixture",
    description: "Local-only rows",
    status: "verified",
    publisher: "Test",
    sourceUrl: "https://fixture.example",
    endpoint: "https://fixture.example",
    licence: "Test",
    attribution: "Test",
    category: "test",
    type: "fixture",
    units: "items",
    caveats: [],
    fields: ["date", "count"],
    privacy: "aggregate",
    permissions: { web: true, api: true, mcp: false, export: false },
  },
  revision: "v1",
  approval: {
    licenceEvidence: "fixture",
    privacyEvidence: "fixture",
    redistribution: true,
  },
  partitions: [
    { id: "old", start: "2026-01-01", end: "2026-01-02", historical: true },
    { id: "recent", start: "2026-01-02", end: "2026-01-03" },
  ],
  keys: ["date"],
  minRows: 2,
  maxRows: 10,
  completeness: "Two days",
  read: ({ start }) => Effect.succeed([{ date: start ?? null, count: 1 }]),
  normalise: (row) => ({
    date: validDate(row.date) ? row.date : null,
    count: Number(row.count),
  }),
  verify: (rows) => rows.every((row) => Number(row.count) >= 1),
};

const broken: Source = {
  ...source,
  read: (partition) =>
    partition.historical === true
      ? source.read(partition)
      : Effect.fail(invalid("fixture failure")),
};

const corrected: Source = {
  ...source,
  read: ({ start, historical }) =>
    historical === true
      ? Effect.fail(invalid("Historical partition should be reused"))
      : Effect.succeed([{ date: start ?? null, count: 2 }]),
};

const readJob = async (id: string) => {
  const job = await jobById(store.db, id);

  if (!job || job.version === null) {
    throw new Error("Missing candidate");
  }

  return job;
};

const run = async (registered: Source, id: string) => {
  await advanceJob(store, registered, id);
  await advanceJob(store, registered, id);
  await advanceJob(store, registered, id);

  return await readJob(id);
};

describe("local D1 and R2 recovery", { timeout: localStorageTimeoutMs }, () => {
  beforeEach(async ({ onTestFinished }) => {
    const miniflare = new Miniflare({
      workers: [
        {
          config: {
            name: "ingestion-test",
            compatibilityDate: "2026-12-17",
            manifest: {
              mainModule: "worker.js",
              modules: {
                "worker.js": {
                  type: "esm",
                  contents:
                    "export default { fetch() { return new Response('fixture') } }",
                },
              },
            },
            env: {
              DB: { type: "d1" },
              STAGING: { type: "r2" },
              RELEASES: { type: "r2" },
            },
          },
        },
      ],
    });

    onTestFinished(async () => {
      await miniflare.dispose();
    });

    const db = await miniflare.getD1Database("DB");
    store = {
      db,
      staging: await miniflare.getR2Bucket("STAGING"),
      releases: await miniflare.getR2Bucket("RELEASES"),
    };
    const migration = new URL("migrations/0001_ingestion.sql", import.meta.url);
    // D1's exec API reads one SQLite statement per line. Keep trigger bodies intact.
    const sql = await readFile(migration, "utf-8");

    const statements = sql
      .trim()
      .split(/;\r?\n\r?\n/u)
      .map((statement) => statement.replaceAll(/\r?\n/gu, " "));

    await db.exec(statements.join(";\n"));
  }, localStorageTimeoutMs);

  test("resumes checkpoints, publishes only verified rows and rolls back atomically", async () => {
    const created = await startJob(store.db, source, "first", "full", date);

    const duplicate = await startJob(
      store.db,
      source,
      "parallel",
      "full",
      date
    );

    const pending = await advanceJob(store, broken, "first");
    const failed = await advanceJob(store, broken, "first");
    const before = await active(store.db, dataset);
    await recoverJob(store.db, "first", Date.now());
    const resumed = await advanceJob(store, source, "first");
    const ready = await advanceJob(store, source, "first");
    const initial = await readJob("first");
    const staged = await active(store.db, dataset);

    await expect(
      promoteJob(
        { ...store, authorizeRelease: productionReview },
        source,
        initial,
        "local"
      )
    ).rejects.toMatchObject({ code: "quality" });

    const promoted = await promoteJob(store, source, initial, "local");
    const repeated = await promoteJob(store, source, initial, "local");

    expect([
      created,
      duplicate,
      pending,
      failed,
      before,
      resumed,
      ready,
      staged,
      promoted,
      repeated,
    ]).toStrictEqual([
      true,
      false,
      "pending",
      "failed",
      null,
      "pending",
      "ready",
      null,
      1,
      1,
    ]);

    await startJob(
      store.db,
      corrected,
      "next",
      "refresh",
      "2026-01-04T00:00:00.000Z"
    );
    const second = await run(corrected, "next");
    const promotedAgain = await promoteJob(store, corrected, second, "local");
    const url = `https://internal/${dataset}`;
    const env = { DB: store.db, RELEASES: store.releases };

    const response = await published.fetch(
      new Request(`${url}?channel=api`),
      env
    );

    const publicBody: unknown = await response.json();

    const disabled = await published.fetch(
      new Request(`${url}?channel=mcp`),
      env
    );

    const rolledBack = await rollback(
      store,
      source,
      initial.version ?? "",
      2,
      "local"
    );

    const restored = await active(store.db, dataset);

    expect({
      published: response.status,
      disabled: disabled.status,
      promotedAgain,
      rolledBack,
      restored,
    }).toMatchObject({
      promotedAgain: 2,
      published: 200,
      disabled: 404,
      rolledBack: 3,
      restored: { version: initial.version },
    });
    expect(publicBody).toMatchObject({
      release: { rows: [{ count: 1 }, { count: 2 }] },
    });
    await expect(
      promoteJob(store, source, second, "local")
    ).rejects.toMatchObject({ code: "conflict" });
  });

  test("rejects a corrupted staged snapshot and preserves the active pointer", async () => {
    await startJob(store.db, source, "initial", "full", date);
    await promoteJob(store, source, await run(source, "initial"), "local");
    const previous = await active(store.db, dataset);
    await startJob(
      store.db,
      source,
      "corrupt",
      "full",
      "2026-01-05T00:00:00.000Z"
    );
    const job = await run(source, "corrupt");
    await store.staging.put(candidateKey(dataset, job.id), '{"rows":[]}');
    await expect(promoteJob(store, source, job, "local")).rejects.toMatchObject(
      { code: "storage" }
    );
    await expect(active(store.db, dataset)).resolves.toStrictEqual(previous);
  });

  test("schedules a due refresh only once for repeated cron delivery", async ({
    onTestFinished,
  }) => {
    const send = vi.fn().mockResolvedValue(undefined);

    const env = {
      DB: store.db,
      RELEASES: store.releases,
      STAGING: store.staging,
      REFRESH: { send, sendBatch: vi.fn().mockResolvedValue(undefined) },
      DEAD_LETTER: "dead",
      PAUSE_REFRESH: "false",
      STAGE: "test",
    };

    const clock = {
      scheduledTime: Date.now(),
      cron: "*/15 * * * *",
      noRetry: vi.fn(),
    };

    sources.set(dataset, { ...source, refreshMinutes: 15 });
    onTestFinished(() => {
      sources.delete(dataset);
    });

    await ingestion.scheduled(clock, env);
    await ingestion.scheduled(clock, env);

    const { results } = await store.db
      .prepare("SELECT mode, status FROM ingestion_jobs WHERE dataset = ?")
      .bind(dataset)
      .all();

    expect(send).toHaveBeenCalledTimes(1);
    expect(results).toStrictEqual([{ mode: "refresh", status: "pending" }]);
  });
});
