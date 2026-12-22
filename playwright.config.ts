import { defineConfig } from "@playwright/test";

const baseURL = "http://localhost:3000";
const desktop = { width: 1440, height: 900 };

const viewports = [
  { name: "desktop", viewport: desktop },
  { name: "tablet", viewport: { width: 768, height: 1024 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
];

const browsers = ["chromium", "firefox", "webkit"] as const;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "test-results",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "en-NZ",
    timezoneId: "Pacific/Auckland",
    colorScheme: "light",
    reducedMotion: "reduce",
    viewport: desktop,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    ...browsers.flatMap((browserName) =>
      viewports.map(({ name, viewport }) => ({
        name: `${browserName}-${name}`,
        testMatch: ["functional.spec.ts", "accessibility.spec.ts"],
        use: { browserName, viewport },
      }))
    ),
    {
      name: "release",
      testMatch: "release.spec.ts",
      use: { browserName: "chromium" },
    },
    {
      name: "responsive",
      testMatch: "responsive.spec.ts",
      use: { browserName: "chromium" },
    },
    {
      name: "measurements",
      testMatch: "measurements.spec.ts",
      use: { browserName: "chromium" },
    },
  ],
  webServer: {
    command: "bun run --cwd apps/web preview",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
