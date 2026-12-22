import { fileURLToPath } from "node:url";

import * as Cloudflare from "@alchemy.run/cloudflare";
import { RemovalPolicy, Stack, Stage } from "alchemy";
import { Config, Effect } from "effect";

const supportedStages = new Set([
  "local",
  "test",
  "preview",
  "staging",
  "production",
]);

export default Stack(
  "hcc-data-platform",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* platform() {
    const stage = yield* Stage;

    if (!supportedStages.has(stage)) {
      return yield* Effect.die(
        new Error("Choose local, test, preview, staging or production")
      );
    }

    const prefix = `hcc-data-${stage}`;

    const retain = RemovalPolicy.retain(
      stage === "production" || stage === "staging"
    );

    const db = yield* Cloudflare.D1.Database("Registry", {
      name: `${prefix}-registry`,
      migrations: fileURLToPath(new URL("migrations", import.meta.url)),
    }).pipe(retain);

    const staging = yield* Cloudflare.R2.Bucket("Staging", {
      name: `${prefix}-staging`,
      publicAccess: false,
    }).pipe(retain);

    const releases = yield* Cloudflare.R2.Bucket("Releases", {
      name: `${prefix}-releases`,
      publicAccess: false,
    }).pipe(retain);

    const queue = yield* Cloudflare.Queues.Queue("Refresh", {
      name: `${prefix}-refresh`,
    });

    const dead = yield* Cloudflare.Queues.Queue("DeadLetter", {
      name: `${prefix}-dead-letter`,
    });

    const [host, team, emails, subjects, pause] = yield* Config.all([
      Config.String("HCC_ADMIN_HOST").pipe(Config.withDefault("")),
      Config.String("HCC_ACCESS_TEAM").pipe(Config.withDefault("")),
      Config.String("HCC_ACCESS_EMAILS").pipe(Config.withDefault("")),
      Config.String("HCC_ADMIN_SUBJECTS").pipe(Config.withDefault("")),
      Config.String("HCC_PAUSE_REFRESH").pipe(Config.withDefault("true")),
    ]);

    const admin = [host, team, emails, subjects].every((value) => value !== "")
      ? yield* Cloudflare.Access.Application("IngestionAccess", {
          name: `${prefix}-ingestion`,
          type: "self_hosted",
          sessionDuration: "1h",
          policies: [
            {
              name: "Ingestion operators",
              decision: "allow",
              include: emails
                .split(",")
                .map((email) => ({ email: email.trim() })),
            },
          ],
        })
      : undefined;

    const common = {
      workersDev: false,
      compatibility: { date: "2026-12-17", flags: ["nodejs_compat"] },
      tags: ["project=hcc-data"],
      observability: {
        logs: { enabled: true, invocationLogs: false, headSamplingRate: 0.1 },
      },
    };

    const ingestion = yield* Cloudflare.Worker("Ingestion", {
      ...common,
      name: `${prefix}-ingestion`,
      main: fileURLToPath(new URL("worker/ingestion.ts", import.meta.url)),
      access: admin,
      domain: admin ? host : undefined,
      crons: pause === "false" ? ["*/15 * * * *"] : [],
      env: {
        DB: db,
        STAGING: staging,
        RELEASES: releases,
        REFRESH: queue,
        DEAD_LETTER: dead.queueName,
        ACCESS_TEAM: team,
        ACCESS_AUDIENCE: admin?.aud ?? "",
        ADMIN_HOST: host,
        ADMIN_SUBJECTS: subjects,
        PAUSE_REFRESH: pause,
        STAGE: stage,
      },
    });

    yield* Cloudflare.Queues.Consumer("RefreshConsumer", {
      queueId: queue.queueId,
      scriptName: ingestion.workerName,
      deadLetterQueue: dead.queueName,
      settings: { batchSize: 1, maxConcurrency: 1, maxRetries: 4 },
    });
    yield* Cloudflare.Queues.Consumer("DeadLetterConsumer", {
      queueId: dead.queueId,
      scriptName: ingestion.workerName,
      settings: { batchSize: 1, maxConcurrency: 1, maxRetries: 4 },
    });

    const published = yield* Cloudflare.Worker("PublishedReader", {
      ...common,
      name: `${prefix}-published`,
      main: fileURLToPath(new URL("worker/published.ts", import.meta.url)),
      env: { DB: db, RELEASES: releases },
    });

    return { ingestion: ingestion.workerName, published: published.workerName };
  })
);
