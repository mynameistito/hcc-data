import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{packages,apps,infra,tests,scripts}/**/*.test.ts"],
    maxWorkers: 4,
  },
});
