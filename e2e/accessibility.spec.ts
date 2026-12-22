import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectTheme } from "./theme.ts";

const axePages = [
  { path: "/", heading: "How Hamilton is changing" },
  { path: "/explore", heading: "Data explorer" },
  { path: "/datasets/parking", heading: "Parking infringements" },
];

test.describe("accessibility", () => {
  test.describe("axe WCAG A/AA smoke checks", () => {
    for (const { path, heading } of axePages) {
      test(heading, async ({ page }, testInfo) => {
        await page.goto(path);
        await expect(
          page.getByRole("heading", { level: 1, name: heading, exact: true })
        ).toBeVisible();
        await expectTheme(page, "system");

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();

        const violations = results.violations.map(
          ({ id, impact, nodes, helpUrl }) => ({
            id,
            impact,
            helpUrl,
            nodes: nodes.map(({ target, failureSummary }) => ({
              target,
              failureSummary,
            })),
          })
        );

        await testInfo.attach("axe-violations.json", {
          body: JSON.stringify(violations, null, 2),
          contentType: "application/json",
        });
        expect(violations).toStrictEqual([]);
      });
    }
  });

  test("moves keyboard focus to the main content using the skip link", async ({
    page,
  }) => {
    await page.goto("/");
    const skip = page.getByRole("link", { name: "Skip to content" });
    const main = page.getByRole("main");
    await expectTheme(page, "system");
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(main).toBeFocused();
  });

  test("focuses search on the keyboard shortcut and restores focus on Escape", async ({
    page,
  }) => {
    await page.goto("/");
    await expectTheme(page, "system");

    const theme = page.getByRole("button", {
      name: "Theme: system. Change theme",
    });

    const dialog = page.getByRole("dialog", { name: "Search HCC-Data" });

    const search = dialog.getByRole("textbox", {
      name: "Search pages and datasets",
    });

    await theme.focus();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(dialog).toBeVisible();
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(theme).toBeFocused();
  });

  test("tabs to a search result and follows it with Enter", async ({
    page,
  }) => {
    await page.goto("/");
    await expectTheme(page, "system");

    const dialog = page.getByRole("dialog", { name: "Search HCC-Data" });
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("developers/mcp");
    const result = dialog.getByRole("link", { name: /^MCP\b/u });
    await expect(result).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("button", { name: "Close search" })
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(result).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === "/developers/mcp");
  });
});
