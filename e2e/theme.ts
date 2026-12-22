import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

export const expectTheme = async (
  page: Page,
  theme: "system" | "light" | "dark"
) => {
  await expect
    .poll(
      async () =>
        await page.evaluate(() => document.documentElement.dataset.theme)
    )
    .toBe(theme);
};
