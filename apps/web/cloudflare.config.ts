import { defineConfig } from "cf/config";

// Deploying makes the site public. Run `bun run release:production` first.
export default defineConfig({
  worker: {
    name: "hcc-data",
    entrypoint: "./src/server.ts",
    compatibilityDate: "2026-10-30",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["hcc-data.mynameistito.com", "hcc-data.honetito.com"],
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      headSamplingRate: 0.01,
      logs: { invocationLogs: false },
    },
  },
});
