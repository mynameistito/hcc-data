import { expect, test } from "@playwright/test";

import { expectTheme } from "./theme.ts";

const sizes = [
  { label: "360px", width: 360, height: 800 },
  { label: "390px", width: 390, height: 844 },
  { label: "768px", width: 768, height: 1024 },
  { label: "1024px", width: 1024, height: 768 },
  { label: "1440px", width: 1440, height: 900 },
  { label: "1920px", width: 1920, height: 1080 },
];

const themes = ["light", "dark"] as const;

const pages = [
  { path: "/", name: "overview", heading: "How Hamilton is changing" },
  {
    path: "/datasets/parking",
    name: "parking",
    heading: "Parking infringements",
  },
];

test.describe("responsive layout", () => {
  for (const { label, width, height } of sizes) {
    test.describe(label, () => {
      for (const theme of themes) {
        test.describe(theme, () => {
          for (const { path, name, heading } of pages) {
            test(name, async ({ page }, testInfo) => {
              await page.setViewportSize({ width, height });
              await page.emulateMedia({ colorScheme: theme });
              await page.addInitScript((value) => {
                localStorage.setItem("hcc-data-theme", value);
              }, theme);
              await page.route(
                "https://tile.openstreetmap.org/**",
                async (route) => {
                  await route.abort();
                }
              );
              await page.goto(path);
              await expect(
                page.getByRole("heading", {
                  level: 1,
                  name: heading,
                  exact: true,
                })
              ).toBeVisible();
              await expectTheme(page, theme);
              await page
                .getByText("View chart data", { exact: true })
                .scrollIntoViewIfNeeded();
              await expect(
                page.getByRole("button", { name: "Download chart image" })
              ).toBeVisible();

              const maps = await page
                .getByRole("group", { name: "Map layers" })
                .all();

              await Promise.all(
                maps.map(async (map) => {
                  await map.scrollIntoViewIfNeeded();
                })
              );

              await expect(
                page.getByText("Loading Hamilton map…", { exact: true })
              ).toBeHidden();
              await page.evaluate(async () => {
                await document.fonts.ready;
                window.scrollTo(0, 0);
              });

              const filename = `${name}-${width}-${theme}.png`;

              const screenshot = await page.screenshot({
                path: testInfo.outputPath(filename),
                fullPage: true,
                animations: "disabled",
                scale: "css",
              });

              await testInfo.attach(filename, {
                body: screenshot,
                contentType: "image/png",
              });

              const overflow = await page.evaluate(
                () =>
                  document.documentElement.scrollWidth -
                  document.documentElement.clientWidth
              );

              expect(
                overflow,
                "Page-level horizontal overflow in CSS pixels"
              ).toBeLessThanOrEqual(1);
            });
          }
        });
      }
    });
  }

  test("opens and closes navigation at a phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expectTheme(page, "system");
    const menu = page.getByRole("button", { name: "Open menu" });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.click();
    const close = page.getByRole("button", { name: "Close menu" });
    await expect(close).toHaveAttribute("aria-expanded", "true");
    await close.click();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.click();
    await page
      .getByRole("link", { name: "Data explorer", exact: true })
      .click();
    await expect(page).toHaveURL((url) => url.pathname === "/explore");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
  });
});
