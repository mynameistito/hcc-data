import { Effect } from "effect";

import type { Row } from "../core/types.ts";
import {
  makeSnapshot,
  releaseKey,
  toRelease,
  verifiedSnapshot,
} from "./release.ts";
import { approved, partitionRows, reconcile } from "./source.ts";
import type { Partition, Source } from "./source.ts";
import {
  getObject,
  jobById,
  leaseJob,
  putBytes,
  putObject,
  releaseLease,
} from "./store.ts";
import type { Job, Store } from "./store.ts";
import { IngestionError, invalid, serial } from "./upstream.ts";

const nowIso = () => new Date().toISOString();

const partKey = (dataset: string, jobId: string, part: string) =>
  `jobs/${dataset}/${jobId}/${part}.json`;

export const candidateKey = (dataset: string, jobId: string) =>
  `candidates/${dataset}/${jobId}.json`;

const previousJob = async (store: Store, job: Job) => {
  if (job.base_version === null) {
    return null;
  }

  return await store.db
    .prepare(`SELECT job_id FROM ingestion_releases
    WHERE dataset = ? AND version = ? AND revision = ?`)
    .bind(job.dataset, job.base_version, job.revision)
    .first<string>("job_id");
};

const fetchPartition = async (source: Source, part: Partition) => {
  const result = await Effect.runPromise(
    source.read(part).pipe(
      Effect.timeoutOrElse({
        duration: "90 seconds",
        orElse: () =>
          Effect.fail(
            new IngestionError({
              code: "http",
              reason: "Partition timed out",
              retryable: true,
            })
          ),
      }),
      Effect.result
    )
  );

  if (result._tag === "Failure") {
    throw result.failure;
  }

  if (result.success.length > source.maxRows) {
    throw invalid("Upstream partition exceeds row budget", "limit");
  }

  let rows;

  try {
    rows = result.success.map(source.normalise).filter((row) => row !== null);
  } catch {
    throw invalid("Source normalisation failed", "quality");
  }

  return partitionRows(rows, source, part);
};

const verifyPart = async (
  store: Store,
  key: string,
  source: Source,
  part: Partition
) => {
  const { value, size } = await getObject(store.staging, key);

  if (!Array.isArray(value)) {
    throw invalid("Invalid partition checkpoint", "storage");
  }

  return { rows: partitionRows(value, source, part), size };
};

const savePart = async (
  store: Store,
  source: Source,
  job: Job,
  part: Partition
) => {
  const key = partKey(job.dataset, job.id, part.id);

  if (await store.staging.head(key)) {
    await verifyPart(store, key, source, part);

    return;
  }

  const previous =
    job.mode === "refresh" && part.historical === true
      ? await previousJob(store, job)
      : null;

  const checkpoint =
    previous === null
      ? { rows: await fetchPartition(source, part) }
      : await verifyPart(
          store,
          partKey(job.dataset, previous, part.id),
          source,
          part
        );

  await putObject(store.staging, key, checkpoint.rows);
};

const makeCandidate = async (store: Store, source: Source, job: Job) => {
  const input: Row[] = [];
  let bytes = 0;

  // Read one checkpoint at a time to bound memory before parsing the next.
  const append = async (part: Partition) => {
    const { rows, size } = await verifyPart(
      store,
      partKey(job.dataset, job.id, part.id),
      source,
      part
    );

    bytes += size;

    if (
      bytes > 12 * 1024 * 1024 ||
      input.length + rows.length > source.maxRows * 2
    ) {
      throw invalid("Release exceeds total input budget", "limit");
    }

    for (const row of rows) {
      input.push(row);
    }
  };

  await serial(source.partitions, append);

  const rows = reconcile(input, source);
  const snapshot = makeSnapshot(source, rows, job.created_at);

  return await putObject(
    store.staging,
    candidateKey(job.dataset, job.id),
    snapshot
  );
};

export const markFailed = async (
  store: Store,
  id: string,
  code: string,
  now: number,
  token: string | null = null
) => {
  await store.db
    .prepare(`UPDATE ingestion_jobs SET status = 'failed', failure = ?, updated_at = ?
    WHERE id = ? AND status = 'pending' AND (lease_until <= ? OR lease = ?)`)
    .bind(code, new Date(now).toISOString(), id, now, token)
    .run();
};

export const advanceJob = async (store: Store, source: Source, id: string) => {
  const token = crypto.randomUUID();
  const job = await leaseJob(store.db, id, token, Date.now());

  if (!job) {
    const current = await jobById(store.db, id);

    return current?.status === "pending" ? "busy" : current?.status;
  }

  try {
    approved(source);

    if (job.dataset !== source.dataset.id || job.revision !== source.revision) {
      throw invalid("Job is for another source revision", "quality");
    }

    const partition = source.partitions[job.cursor];

    if (partition) {
      await savePart(store, source, job, partition);

      const { meta } = await store.db
        .prepare(`UPDATE ingestion_jobs SET cursor = cursor + 1, updated_at = ?
        WHERE id = ? AND lease = ?`)
        .bind(nowIso(), id, token)
        .run();

      return meta.changes === 1 ? "pending" : "busy";
    }

    const version = await makeCandidate(store, source, job);

    const { meta } = await store.db
      .prepare(`UPDATE ingestion_jobs SET status = 'ready', version = ?, updated_at = ?
      WHERE id = ? AND lease = ?`)
      .bind(version, nowIso(), id, token)
      .run();

    return meta.changes === 1 ? "ready" : "busy";
  } catch (error) {
    if (!(error instanceof IngestionError) || error.retryable === true) {
      throw error;
    }

    await markFailed(store, id, error.code, Date.now(), token);

    return "failed";
  } finally {
    await releaseLease(store.db, id, token);
  }
};

export const inspectCandidate = async (
  store: Store,
  source: Source,
  job: Job
) => {
  approved(source);
  const { version } = job;

  if (
    job.status !== "ready" ||
    version === null ||
    job.dataset !== source.dataset.id ||
    job.revision !== source.revision
  ) {
    throw invalid("Candidate job is ineligible for promotion", "conflict");
  }

  const { snapshot, bytes } = await verifiedSnapshot(
    store.staging,
    job.dataset,
    version,
    candidateKey(job.dataset, job.id)
  );

  reconcile(partitionRows(snapshot.rows, source, { id: "release" }), source);

  return { release: toRelease(snapshot, version).release, bytes };
};

export const promoteJob = async (
  store: Store,
  source: Source,
  job: Job,
  actor: string
) => {
  const { release, bytes } = await inspectCandidate(store, source, job);
  const { version } = release;
  store.authorizeRelease?.(source, release);
  await putBytes(store.releases, releaseKey(job.dataset, version), bytes);
  await verifiedSnapshot(store.releases, job.dataset, version);
  await store.db
    .prepare(`INSERT OR IGNORE INTO ingestion_releases (dataset, version, revision, job_id)
    VALUES (?, ?, ?, ?)`)
    .bind(job.dataset, version, source.revision, job.id)
    .run();

  return await switchRelease(
    store,
    job.dataset,
    version,
    job.base_generation,
    actor,
    "promote"
  );
};

const switchRelease = async (
  store: Store,
  dataset: string,
  version: string,
  expected: number,
  actor: string,
  action: "promote" | "rollback"
) => {
  const switched = await store.db
    .prepare(`
    INSERT INTO ingestion_active (dataset, version, generation, actor, action, switched_at)
    SELECT ?1, ?2, ?3 + 1, ?4, ?5, ?6
    WHERE COALESCE((SELECT generation FROM ingestion_active WHERE dataset = ?1), 0) = ?3
    ON CONFLICT (dataset) DO UPDATE SET version = excluded.version, generation = excluded.generation,
      actor = excluded.actor, action = excluded.action, switched_at = excluded.switched_at
    WHERE ingestion_active.generation = ?3 AND ingestion_active.version <> ?2
    RETURNING generation
  `)
    .bind(dataset, version, expected, actor, action, new Date().toISOString())
    .first<number>("generation");

  if (switched === null) {
    const current = await store.db
      .prepare(
        "SELECT version, generation FROM ingestion_active WHERE dataset = ?"
      )
      .bind(dataset)
      .first<{ version: string; generation: number }>();

    if (current?.version === version) {
      return current.generation;
    }

    throw invalid("Active release changed", "conflict");
  }

  return switched;
};

export const rollback = async (
  store: Store,
  source: Source,
  version: string,
  expected: number,
  actor: string
) => {
  approved(source);
  const dataset = source.dataset.id;

  const historical = await store.db
    .prepare(`SELECT 1 FROM ingestion_history h
    JOIN ingestion_releases r USING (dataset, version)
    WHERE h.dataset = ? AND h.version = ? AND r.revision = ? LIMIT 1`)
    .bind(dataset, version, source.revision)
    .first();

  if (!historical) {
    throw invalid(
      "Version was never active under this source approval",
      "conflict"
    );
  }

  const { snapshot } = await verifiedSnapshot(store.releases, dataset, version);
  reconcile(partitionRows(snapshot.rows, source, { id: "release" }), source);
  store.authorizeRelease?.(source, toRelease(snapshot, version).release);

  return await switchRelease(
    store,
    dataset,
    version,
    expected,
    actor,
    "rollback"
  );
};
