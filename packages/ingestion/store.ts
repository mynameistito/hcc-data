import type { D1Database } from "@cloudflare/workers-types";

import type { Release } from "../core/types.ts";
import type { Source } from "./source.ts";
import type { Json } from "./upstream.ts";
import { decodeJson, invalid } from "./upstream.ts";

export type Registry = Pick<D1Database, "prepare">;

export type Mode = "full" | "refresh";

export interface Job {
  id: string;
  dataset: string;
  revision: string;
  base_generation: number;
  base_version: string | null;
  mode: Mode;
  cursor: number;
  status: "pending" | "ready" | "failed";
  version: string | null;
  failure: string | null;
  created_at: string;
  updated_at: string;
}

export interface Bucket {
  head: (key: string) => Promise<object | null>;
  get: (key: string) => Promise<{
    size: number;
    customMetadata?: Record<string, string>;
    arrayBuffer: () => Promise<ArrayBuffer>;
  } | null>;
  put: (
    key: string,
    body: Uint8Array<ArrayBuffer> | string,
    options?: {
      onlyIf: { etagDoesNotMatch: string };
      customMetadata: { sha256: string };
      httpMetadata: { contentType: string };
    }
  ) => Promise<object | null>;
}

export interface Store {
  db: Registry;
  staging: Bucket;
  releases: Bucket;
  authorizeRelease?: (source: Source, release: Release) => void;
}

export const hashPattern = /^[a-f0-9]{64}$/u;
const maxObjectBytes = 12 * 1024 * 1024;

export const digest = async (bytes: Uint8Array<ArrayBuffer>) => {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  );
};

export const getObject = async (
  bucket: Bucket,
  key: string,
  expected?: string
) => {
  const object = await bucket.get(key);

  if (!object || object.size > maxObjectBytes) {
    throw invalid("Snapshot missing or outside storage bounds", "storage");
  }

  const recorded = object.customMetadata?.sha256;
  const bytes = new Uint8Array(await object.arrayBuffer());

  if (
    recorded === undefined ||
    (expected !== undefined && expected !== recorded) ||
    recorded !== (await digest(bytes))
  ) {
    throw invalid("Snapshot checksum mismatch", "storage");
  }

  return {
    sha256: recorded,
    size: bytes.byteLength,
    value: decodeJson(bytes),
    bytes,
  };
};

export const putBytes = async (
  bucket: Bucket,
  key: string,
  bytes: Uint8Array<ArrayBuffer>
) => {
  if (bytes.byteLength > maxObjectBytes) {
    throw invalid("Snapshot exceeds storage byte budget", "limit");
  }

  const sha256 = await digest(bytes);

  const stored = await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    customMetadata: { sha256 },
    httpMetadata: { contentType: "application/json" },
  });

  if (!stored) {
    await getObject(bucket, key, sha256);
  }

  return sha256;
};

export const putObject = async (bucket: Bucket, key: string, value: Json) =>
  await putBytes(bucket, key, new TextEncoder().encode(JSON.stringify(value)));

export const jobById = async (db: Registry, id: string) =>
  await db
    .prepare("SELECT * FROM ingestion_jobs WHERE id = ?")
    .bind(id)
    .first<Job>();

export const recentJobs = async (db: Registry, dataset: string) =>
  await db
    .prepare(`SELECT id, status, cursor, version, failure, created_at, updated_at
    FROM ingestion_jobs WHERE dataset = ? ORDER BY created_at DESC LIMIT 20`)
    .bind(dataset)
    .all<
      Pick<
        Job,
        | "id"
        | "status"
        | "cursor"
        | "version"
        | "failure"
        | "created_at"
        | "updated_at"
      >
    >();

export const active = async (db: Registry, dataset: string) =>
  await db
    .prepare(
      `SELECT version, generation, switched_at FROM ingestion_active WHERE dataset = ?`
    )
    .bind(dataset)
    .first<{ version: string; generation: number; switched_at: string }>();

export const latestAttempt = async (db: Registry, dataset: string) =>
  await db
    .prepare(`SELECT status, created_at FROM ingestion_jobs WHERE dataset = ?
    ORDER BY created_at DESC LIMIT 1`)
    .bind(dataset)
    .first<Pick<Job, "status" | "created_at">>();

export const startJob = async (
  db: Registry,
  source: Source,
  id: string,
  mode: Mode,
  now: string
) => {
  const result = await db
    .prepare(`
    INSERT OR IGNORE INTO ingestion_jobs
      (id, dataset, revision, mode, base_generation, base_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, COALESCE((SELECT generation FROM ingestion_active WHERE dataset = ?), 0),
      (SELECT version FROM ingestion_active WHERE dataset = ?), ?, ?)
  `)
    .bind(
      id,
      source.dataset.id,
      source.revision,
      mode,
      source.dataset.id,
      source.dataset.id,
      now,
      now
    )
    .run();

  return result.meta.changes === 1;
};

export const leaseJob = async (
  db: Registry,
  id: string,
  token: string,
  now: number
) =>
  await db
    .prepare(`UPDATE ingestion_jobs SET lease = ?, lease_until = ?
    WHERE id = ? AND status = 'pending' AND lease_until <= ? RETURNING *`)
    .bind(token, now + 180_000, id, now)
    .first<Job>();

export const releaseLease = async (db: Registry, id: string, token: string) =>
  await db
    .prepare(
      "UPDATE ingestion_jobs SET lease = NULL, lease_until = 0 WHERE id = ? AND lease = ?"
    )
    .bind(id, token)
    .run();

export const recoverJob = async (db: Registry, id: string, now: number) =>
  await db
    .prepare(`UPDATE OR IGNORE ingestion_jobs SET status = 'pending', failure = NULL
    WHERE id = ? AND status = 'failed' AND lease_until <= ? RETURNING id`)
    .bind(id, now)
    .first();
