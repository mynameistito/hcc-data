import type {
  Message,
  MessageBatch,
  ScheduledController,
} from "@cloudflare/workers-types";

import {
  advanceJob,
  markFailed,
  promoteJob,
} from "../../packages/ingestion/runner.ts";
import type { Source } from "../../packages/ingestion/source.ts";
import { approved, safeKey } from "../../packages/ingestion/source.ts";
import { digest, jobById, startJob } from "../../packages/ingestion/store.ts";
import { IngestionError, record } from "../../packages/ingestion/upstream.ts";
import { admin } from "./admin.ts";
import { storage } from "./bindings.ts";
import type { IngestionEnv } from "./bindings.ts";
import { sources } from "./sources.ts";

const resendAfterMinutes = 15;

const enqueue = async (
  source: Source,
  env: IngestionEnv,
  timestamp: number
) => {
  const interval = source.refreshMinutes;

  if (
    interval === undefined ||
    !Number.isSafeInteger(interval) ||
    interval < 15
  ) {
    return;
  }

  approved(source);

  const latest =
    await env.DB.prepare(`SELECT created_at, updated_at, status FROM ingestion_jobs
    WHERE dataset = ? ORDER BY created_at DESC LIMIT 1`)
      .bind(source.dataset.id)
      .first<{ created_at: string; updated_at: string; status: string }>();

  const wait = interval * 60_000 * (latest?.status === "failed" ? 2 : 1);

  const since =
    latest?.status === "failed" ? latest.updated_at : latest?.created_at;

  if (
    latest?.status === "pending" ||
    (since !== undefined && Date.parse(since) + wait > timestamp)
  ) {
    return;
  }

  const slot = Math.floor(timestamp / (interval * 60_000));

  const hash = await digest(
    new TextEncoder().encode(`${source.dataset.id}/${slot}`)
  );

  const id = `refresh-${hash}`;

  if (
    await startJob(
      env.DB,
      source,
      id,
      "refresh",
      new Date(timestamp).toISOString()
    )
  ) {
    await env.REFRESH.send({ id });
  }
};

const schedule = async (env: IngestionEnv, timestamp: number) => {
  if (env.PAUSE_REFRESH !== "false") {
    return;
  }

  const retryTime = new Date(
    timestamp - resendAfterMinutes * 60_000
  ).toISOString();

  const { results: stranded } =
    await env.DB.prepare(`SELECT id FROM ingestion_jobs
    WHERE status = 'pending' AND lease_until <= ? AND updated_at < ? ORDER BY updated_at LIMIT 8`)
      .bind(timestamp, retryTime)
      .all<{ id: string }>();

  if (stranded.length > 0) {
    await env.REFRESH.sendBatch(stranded.map(({ id }) => ({ body: { id } })));
  }

  const scheduled = [...sources.values()];

  if (scheduled.length === 0) {
    return;
  }

  const offset = Math.floor(timestamp / (15 * 60_000)) % scheduled.length;

  const rotating = [
    ...scheduled.slice(offset),
    ...scheduled.slice(0, offset),
  ].slice(0, 8);

  await Promise.all(
    rotating.map(async (source) => {
      await enqueue(source, env, timestamp);
    })
  );
};

const dispatch = async (id: string, env: IngestionEnv) => {
  const job = await jobById(env.DB, id);

  if (!job) {
    return false;
  }

  const store = storage(env);
  const source = sources.get(job.dataset);

  if (!source) {
    await markFailed(store, id, "source-unavailable", Date.now());

    return false;
  }

  const status = await advanceJob(store, source, id);

  if (status === "busy") {
    return true;
  }

  if (status === "pending") {
    await env.REFRESH.send({ id });
  }

  if (
    status === "ready" &&
    source.autoPromote === true &&
    job.mode === "refresh" &&
    env.PAUSE_REFRESH === "false"
  ) {
    const candidate = await jobById(env.DB, id);

    if (candidate) {
      try {
        await promoteJob(store, source, candidate, "scheduled");
      } catch (error) {
        if (!(error instanceof IngestionError) || error.code !== "conflict") {
          throw error;
        }

        console.warn({ event: "ingestion-promotion-conflict", id });
      }
    }
  }

  return false;
};

const consumeMessage = async (
  message: Message,
  queue: string,
  env: IngestionEnv
) => {
  if (!record(message.body) || !safeKey(message.body.id)) {
    message.ack();

    return;
  }

  const { id } = message.body;

  try {
    if (queue === env.DEAD_LETTER) {
      await markFailed(storage(env), id, "retry-exhausted", Date.now());
      console.warn({ event: "ingestion-dead-letter", id });
    } else if (await dispatch(id, env)) {
      message.retry({ delaySeconds: 181 });

      return;
    }

    message.ack();
  } catch (error) {
    const seconds =
      error instanceof IngestionError ? (error.retryAfterMs ?? 0) / 1000 : 0;

    console.warn({ event: "ingestion-delivery-retry", id });
    message.retry({
      delaySeconds: Math.min(43_200, Math.max(60, Math.ceil(seconds))),
    });
  }
};

const consume = async (batch: MessageBatch, env: IngestionEnv) => {
  await Promise.all(
    batch.messages.map(async (message) => {
      await consumeMessage(message, batch.queue, env);
    })
  );
};

export default {
  fetch: admin,
  scheduled: async (controller: ScheduledController, env: IngestionEnv) => {
    await schedule(env, controller.scheduledTime);
  },
  queue: consume,
};
