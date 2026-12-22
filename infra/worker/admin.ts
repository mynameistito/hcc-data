import { Schema } from "effect";

import {
  inspectCandidate,
  promoteJob,
  rollback,
} from "../../packages/ingestion/runner.ts";
import { approved, safeKey } from "../../packages/ingestion/source.ts";
import {
  active,
  hashPattern,
  jobById,
  recentJobs,
  recoverJob,
  startJob,
} from "../../packages/ingestion/store.ts";
import type { Job } from "../../packages/ingestion/store.ts";
import {
  decodeJson,
  IngestionError,
  readBytes,
} from "../../packages/ingestion/upstream.ts";
import type { Json } from "../../packages/ingestion/upstream.ts";
import { authorise } from "./access.ts";
import { storage } from "./bindings.ts";
import type { IngestionEnv } from "./bindings.ts";
import { reviewManifest } from "./policy.ts";
import { sources } from "./sources.ts";

const conflict = "job-conflict";

const invalidRequest = "invalid-request";

const launch = Schema.is(
  Schema.Struct({
    id: Schema.String,
    mode: Schema.Literals(["full", "refresh"]),
  })
);

const jobRef = Schema.is(Schema.Struct({ id: Schema.String }));

const rollbackRequest = Schema.is(
  Schema.Struct({
    version: Schema.String.check(Schema.isPattern(hashPattern)),
    generation: Schema.Int.check(Schema.isGreaterThan(0)),
  })
);

const reply = (value: Json, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });

const sameOrigin = (request: Request) => {
  const origin = request.headers.get("origin");

  return origin === null || origin === new URL(request.url).origin;
};

const acceptedPost = (request: Request) =>
  request.method === "POST" &&
  request.headers.get("x-hcc-admin") === "1" &&
  request.headers.get("content-type")?.split(";")[0] === "application/json" &&
  sameOrigin(request);

const readBody = async (request: Request) =>
  decodeJson(await readBytes(new Response(request.body), 4096));

const sendJob = async (env: IngestionEnv, job: Job) => {
  await env.REFRESH.send({ id: job.id });

  return reply({ id: job.id, status: "pending" }, 202);
};

const replay = async (env: IngestionEnv, job: Job) => {
  if (job.status === "pending") {
    return await sendJob(env, job);
  }

  if (
    job.status === "failed" &&
    (await recoverJob(env.DB, job.id, Date.now())) !== null
  ) {
    return await sendJob(env, job);
  }

  return reply({ error: conflict }, 409);
};

const mutate = async (
  env: IngestionEnv,
  actor: string,
  dataset: string,
  action: string,
  body: Json
) => {
  const store = storage(env);
  const source = sources.get(dataset);

  if (!source) {
    return reply({ error: "unknown-source" }, 404);
  }

  approved(source);

  if (action === "rollback") {
    if (!rollbackRequest(body)) {
      return reply({ error: invalidRequest }, 400);
    }

    return reply({
      generation: await rollback(
        store,
        source,
        body.version,
        body.generation,
        actor
      ),
    });
  }

  if (!jobRef(body) || !safeKey(body.id)) {
    return reply({ error: invalidRequest }, 400);
  }

  if (action === "start") {
    if (!launch(body)) {
      return reply({ error: invalidRequest }, 400);
    }

    await startJob(
      store.db,
      source,
      body.id,
      body.mode,
      new Date().toISOString()
    );
  }

  const job = await jobById(store.db, body.id);

  if (!job || job.dataset !== dataset || job.revision !== source.revision) {
    return reply({ error: conflict }, 409);
  }

  switch (action) {
    case "start": {
      if (!launch(body) || job.mode !== body.mode) {
        return reply({ error: conflict }, 409);
      }

      return job.status === "pending"
        ? await sendJob(env, job)
        : reply({ id: job.id, status: job.status }, 202);
    }

    case "replay": {
      return await replay(env, job);
    }

    case "review": {
      const { release } = await inspectCandidate(store, source, job);
      const manifest = reviewManifest(source, release);

      return reply({
        ...manifest,
        entries: manifest.entries.map((entry) => ({ ...entry })),
      });
    }

    case "promote": {
      return reply({ generation: await promoteJob(store, source, job, actor) });
    }

    default: {
      return reply({ error: "unknown-action" }, 404);
    }
  }
};

const perform = async (
  request: Request,
  env: IngestionEnv,
  actor: string,
  dataset: string,
  action: string
) => {
  if (!sources.has(dataset)) {
    return reply({ error: "unknown-source" }, 404);
  }

  if (request.method === "GET" && action === "status") {
    const [current, jobs] = await Promise.all([
      active(env.DB, dataset),
      recentJobs(env.DB, dataset),
    ]);

    return reply({ current, jobs: jobs.results });
  }

  if (!acceptedPost(request)) {
    return reply({ error: "operation-not-allowed" }, 403);
  }

  let body: Json;

  try {
    body = await readBody(request);
  } catch {
    return reply({ error: invalidRequest }, 400);
  }

  return await mutate(env, actor, dataset, action, body);
};

export const admin = async (request: Request, env: IngestionEnv) => {
  const match =
    /^\/v1\/sources\/(?<dataset>[a-z0-9-]+)\/(?<action>[a-z-]+)$/u.exec(
      new URL(request.url).pathname
    );

  const { dataset, action } = match?.groups ?? {};

  if (dataset === undefined || action === undefined) {
    return reply({ error: "not-found" }, 404);
  }

  const actor = await authorise(request, env);

  if (actor === null) {
    return reply({ error: "permission-denied" }, 403);
  }

  try {
    return await perform(request, env, actor, dataset, action);
  } catch (error) {
    if (error instanceof IngestionError) {
      return reply(
        { error: error.code },
        error.code === "conflict" ? 409 : 422
      );
    }

    return reply({ error: "storage" }, 503);
  }
};
