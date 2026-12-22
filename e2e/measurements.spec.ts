import { expect, test } from "@playwright/test";

import { expectTheme } from "./theme.ts";

interface PaintMetrics {
  largestContentfulPaintMs: number | null;
  layoutShift: number | null;
  themeInteractionMs: number | null;
}

declare global {
  interface Window {
    readHccLabMetrics: () => PaintMetrics;
  }
}

const observeLabMetrics = () => {
  const observations = new Map<string, PerformanceEntry[]>();
  const observers: PerformanceObserver[] = [];

  for (const type of ["largest-contentful-paint", "layout-shift", "event"]) {
    if (PerformanceObserver.supportedEntryTypes.includes(type)) {
      const entries: PerformanceEntry[] = [];

      const observer = new PerformanceObserver((list) => {
        entries.push(...list.getEntries());
      });

      const options = {
        type,
        buffered: true,
        durationThreshold: type === "event" ? 16 : undefined,
      };

      observer.observe(options);
      observations.set(type, entries);
      observers.push(observer);
    }
  }

  window.readHccLabMetrics = () => {
    for (const observer of observers) {
      for (const entry of observer.takeRecords()) {
        observations.get(entry.entryType)?.push(entry);
      }
    }

    const shifts = observations.get("layout-shift");
    let maxShift = 0;
    let sessionShift = 0;
    let sessionStart = Number.NEGATIVE_INFINITY;
    let previousShift = Number.NEGATIVE_INFINITY;

    for (const entry of shifts ?? []) {
      if (!(
        "value" in entry &&
        "hadRecentInput" in entry &&
        entry.hadRecentInput === false
      )) {
        continue;
      }

      const { startTime, value } = entry;

      if (
        startTime - previousShift >= 1000 ||
        startTime - sessionStart >= 5000
      ) {
        sessionStart = startTime;
        sessionShift = 0;
      }

      sessionShift += Number(value);
      previousShift = startTime;
      maxShift = Math.max(maxShift, sessionShift);
    }

    const events = observations.get("event") ?? [];

    const interaction = events
      .filter(
        (entry) =>
          entry instanceof PerformanceEventTiming && entry.interactionId > 0
      )
      .map((entry) => entry.duration);

    return {
      largestContentfulPaintMs:
        observations.get("largest-contentful-paint")?.at(-1)?.startTime ?? null,
      layoutShift: shifts ? maxShift : null,
      themeInteractionMs: interaction.length ? Math.max(...interaction) : null,
    };
  };
};

const samples = [
  { path: "/", heading: "How Hamilton is changing" },
  { path: "/explore", heading: "Data explorer" },
  { path: "/datasets/parking", heading: "Parking infringements" },
];

test.describe("local performance measurements", () => {
  for (const { name, width, height } of [
    { name: "390px", width: 390, height: 844 },
    { name: "1440px", width: 1440, height: 900 },
  ]) {
    test.describe(name, () => {
      for (const { path, heading } of samples) {
        test(heading, async ({ page }, testInfo) => {
          const viewport = { width, height };
          await page.setViewportSize(viewport);
          await page.addInitScript(observeLabMetrics);
          const response = await page.goto(path, { waitUntil: "load" });
          expect(response?.status()).toBe(200);
          await expect(
            page.getByRole("heading", { level: 1, name: heading, exact: true })
          ).toBeVisible();
          await expectTheme(page, "system");
          await page.evaluate(async () => {
            await document.fonts.ready;
          });
          await page
            .getByRole("button", { name: "Theme: system. Change theme" })
            .click();
          await expectTheme(page, "light");

          const report = await page.evaluate(async () => {
            const frame = Promise.withResolvers<number>();
            requestAnimationFrame(() => {
              requestAnimationFrame((stamp) => {
                frame.resolve(stamp);
              });
            });
            await frame.promise;

            const navigation = performance
              .getEntriesByType("navigation")
              .find((entry) => entry instanceof PerformanceNavigationTiming);

            const resources = performance
              .getEntriesByType("resource")
              .filter(
                (entry): entry is PerformanceResourceTiming =>
                  entry instanceof PerformanceResourceTiming &&
                  new URL(entry.name).origin === location.origin
              );

            return {
              ...window.readHccLabMetrics(),
              ttfbMs: navigation?.responseStart ?? null,
              domContentLoadedMs: navigation?.domContentLoadedEventEnd ?? null,
              loadMs: navigation?.loadEventEnd ?? null,
              htmlTransferBytes: navigation?.transferSize ?? null,
              sameOriginResourceCount: resources.length,
              sameOriginResourceTransferBytes: resources.reduce(
                (sum, entry) => sum + entry.transferSize,
                0
              ),
            };
          });

          const result = {
            path,
            viewport,
            conditions:
              "Single local Chromium sample, cold browser context, no artificial throttling",
            ...report,
            targets: { largestContentfulPaintMs: 2500, layoutShift: 0.1 },
            interactionNote:
              "Single theme-button interaction. Event Timing entries below the 16 ms reporting threshold may be absent. This sample does not measure INP.",
          };

          await testInfo.attach("lab-measurements.json", {
            body: JSON.stringify(result, null, 2),
            contentType: "application/json",
          });
          expect(report.loadMs).toBeGreaterThan(0);
          expect(report.largestContentfulPaintMs).toBeGreaterThan(0);
          expect(report.layoutShift).not.toBeNull();
        });
      }
    });
  }
});
