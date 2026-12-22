import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import Papa from "papaparse";

import { expectTheme } from "./theme.ts";

const cycling = "Cycling counts";
const cyclingPath = "/datasets/cycling-count";
const noMatch = "hcc-e2e-no-matching-record";

test.describe("public data workflows", () => {
  test("searches for a dataset and opens its publisher-backed detail page", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "How Hamilton is changing",
      })
    ).toBeVisible();
    await expectTheme(page, "system");
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Search HCC-Data" });

    const search = dialog.getByRole("textbox", {
      name: "Search pages and datasets",
    });

    await search.fill(noMatch);
    await expect(dialog.getByText("No pages or datasets match.")).toBeVisible();
    await search.fill("datasets/cycling-count");
    await dialog
      .getByRole("link", {
        name: /^Cycling counts\s*Hamilton City Council$/u,
      })
      .click();
    await expect(page).toHaveURL((url) => url.pathname === cyclingPath);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { level: 1, name: cycling })
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Publisher source" })
    ).toHaveAttribute("href", /^https?:\/\//u);
  });

  test("filters the explorer and restores the filter from the URL", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Explore data", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Data explorer" })
    ).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Search" });
    const topic = page.getByRole("combobox", { name: "Topic" });
    const filter = page.getByRole("button", { name: "Filter", exact: true });
    await search.fill(cycling);
    await topic.selectOption("cycling");
    await filter.click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/explore" &&
        url.searchParams.get("q") === cycling &&
        url.searchParams.get("category") === "cycling"
    );
    await page.reload();
    await expect(search).toHaveValue(cycling);
    await expect(topic).toHaveValue("cycling");
    await expect(
      page.getByRole("main").getByRole("link", { name: cycling, exact: true })
    ).toBeVisible();
  });

  test("clears filters after an empty catalogue search", async ({ page }) => {
    await page.goto(`/explore?q=${noMatch}&category=cycling`);
    await expect(
      page.getByRole("heading", { name: "No matching datasets" })
    ).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue(
      ""
    );
    await expect(page.getByRole("combobox", { name: "Topic" })).toHaveValue("");
  });

  test("prevents an inverted custom date range", async ({ page }) => {
    await page.goto("/");
    await expectTheme(page, "system");
    const period = page.getByRole("combobox", { name: "Reporting period" });
    const apply = page.getByRole("button", { name: "Apply", exact: true });
    await period.selectOption("custom");
    await page.getByLabel("From", { exact: true }).fill("2000-01-02");
    const end = page.getByLabel("To", { exact: true });
    await end.fill("2000-01-01");
    await expect(page.getByRole("alert")).toHaveText(
      "The end date must follow the start date."
    );
    await expect(apply).toBeDisabled();
  });

  test("preserves the selected period and granularity", async ({ page }) => {
    await page.goto("/");
    await expectTheme(page, "system");
    const period = page.getByRole("combobox", { name: "Reporting period" });
    const granularity = page.getByRole("combobox", { name: "Granularity" });
    const apply = page.getByRole("button", { name: "Apply", exact: true });
    await period.selectOption("custom");
    await page.getByLabel("From", { exact: true }).fill("2000-01-02");
    await page.getByLabel("To", { exact: true }).fill("2000-01-03");
    await granularity.selectOption("month");
    await apply.click();
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get("range") === "custom" &&
        url.searchParams.get("grain") === "month" &&
        url.searchParams.get("start") === "2000-01-02" &&
        url.searchParams.get("end") === "2000-01-03"
    );
    await page.reload();
    await expect(period).toHaveValue("custom");
    await expect(granularity).toHaveValue("month");
    await expect(
      page.getByRole("heading", { name: "No time series in this selection" })
    ).toBeVisible();
  });

  test("shows chart values and supports sorting and searching published records", async ({
    page,
  }) => {
    await page.goto(cyclingPath);
    await expectTheme(page, "system");
    await page.getByText("View chart data", { exact: true }).click();

    const chart = page.getByRole("table").filter({
      has: page.getByRole("columnheader", { name: "Period", exact: true }),
    });

    await expect
      .poll(
        async () =>
          await chart
            .getByRole("rowheader", { name: /^\d{4}-\d{2}-\d{2}$/u })
            .count()
      )
      .toBeGreaterThan(0);

    const records = page.getByRole("table").filter({
      has: page.getByRole("columnheader", { name: "Date", exact: true }),
    });

    const date = records.getByRole("columnheader", {
      name: "Date",
      exact: true,
    });

    await date.getByRole("button").click();
    await expect(date).toHaveAttribute("aria-sort", "ascending");
    await date.getByRole("button").click();
    await expect(date).toHaveAttribute("aria-sort", "descending");
    await page
      .getByRole("textbox", { name: "Search loaded rows" })
      .fill(noMatch);
    await expect(
      records.getByRole("cell", { name: "No matching loaded records." })
    ).toBeVisible();
  });

  test("downloads an approved CSV with a header and data rows", async ({
    page,
  }) => {
    await page.goto(cyclingPath);
    const downloadEvent = page.waitForEvent("download");
    await page
      .getByRole("main")
      .getByRole("link", { name: "CSV", exact: true })
      .click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe("cycling-count.csv");
    const csv = await readFile(await download.path(), "utf-8");

    const { data, errors } = Papa.parse<Record<string, string>>(csv, {
      header: true,
      skipEmptyLines: true,
    });

    expect(errors).toStrictEqual([]);
    expect(data[0]?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(Number(data[0]?.count)).toBeGreaterThan(0);
  });

  test("searches the map's location list and retains a shared layer", async ({
    page,
  }) => {
    await page.goto("/map?layer=playgrounds");
    await expectTheme(page, "system");
    const layer = page.getByRole("checkbox", { name: /^Playgrounds\b/u });
    await expect(layer).toBeChecked();
    await page
      .getByText("Browse locations without the map", { exact: true })
      .click();

    const location = page
      .getByRole("listitem")
      .getByText("Tauhara Park", { exact: true });

    const search = page.getByRole("searchbox", {
      name: "Find mapped locations",
    });

    await search.fill("Tauhara");
    await expect(location).toBeVisible();
    await layer.uncheck();
    await expect(location).toBeHidden();
    await layer.check();
    await expect(location).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Link to current map viewport" })
    ).toHaveAttribute("href", /[?&]layer=playgrounds(?:&|$)/u);
  });

  test("identifies the site to the map tile server when a proxy replaces the referrer header", async ({
    page,
  }) => {
    await page.route("**/map", async (route) => {
      const response = await route.fetch();

      await route.fulfill({
        response,
        headers: { ...response.headers(), "referrer-policy": "same-origin" },
      });
    });
    await page.route("https://tile.openstreetmap.org/**", async (route) => {
      await route.abort();
    });

    const tileRequest = page.waitForRequest(
      "https://tile.openstreetmap.org/**"
    );

    await page.goto("/map");
    const tile = await tileRequest;

    const { referer } = await tile.allHeaders();
    expect(referer).toBe(new URL("/", page.url()).href);
  });

  test("persists explicit theme choices across navigations", async ({
    page,
  }) => {
    await page.goto("/");
    await expectTheme(page, "system");
    await page
      .getByRole("button", { name: "Theme: system. Change theme" })
      .click();
    await expectTheme(page, "light");
    await page
      .getByRole("button", { name: "Theme: light. Change theme" })
      .click();
    await expectTheme(page, "dark");
    await page.reload();
    await expectTheme(page, "dark");

    const darkToggle = page.getByRole("button", {
      name: "Theme: dark. Change theme",
    });

    await expect(darkToggle).toBeVisible();
    await darkToggle.click();
    await expectTheme(page, "system");
    await expect(
      page.getByRole("button", { name: "Theme: system. Change theme" })
    ).toBeVisible();
  });

  test("recovers from an unknown route using the dataset catalogue", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-hcc-e2e-page");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "Page not found" })
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Browse datasets", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Datasets" })
    ).toBeVisible();
  });

  test("compares two released datasets and preserves both choices in the URL", async ({
    page,
  }) => {
    await page.goto("/compare");
    const first = page.getByRole("combobox", { name: "First dataset" });
    const second = page.getByRole("combobox", { name: "Second dataset" });
    await first.selectOption("cycling-count");
    await second.selectOption("playgrounds");
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/compare" &&
        url.searchParams.get("left") === "cycling-count" &&
        url.searchParams.get("right") === "playgrounds"
    );
    await expect(
      page.getByRole("heading", { level: 2, name: cycling, exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Playgrounds", exact: true })
    ).toBeVisible();
    await expect(
      page.getByText("Review dates, units and source coverage", {
        exact: false,
      })
    ).toBeVisible();
    await page.reload();
    await expect(second).toHaveValue("playgrounds");
  });

  test("distinguishes historical releases from unavailable sources", async ({
    page,
  }) => {
    await page.goto("/status");

    const historical = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: "Playgrounds", exact: true }),
    });

    const unavailable = page.getByRole("listitem").filter({
      has: page.getByRole("link", {
        name: "Traffic route travel times",
        exact: true,
      }),
    });

    await expect(historical.getByText(/^historical$/iu)).toBeVisible();
    await expect(historical.getByText(/^Released /u)).toBeVisible();
    await expect(
      unavailable.getByText("unavailable", { exact: true })
    ).toBeVisible();
    await unavailable
      .getByRole("link", { name: "Traffic route travel times", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "No approved records for this view" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Source and coverage" })
    ).toBeVisible();
  });

  test("shows OpenAPI and executes the REST guide's example", async ({
    page,
    request,
  }) => {
    await page.goto("/developers");
    await page.getByRole("link", { name: /REST API/u }).click();
    await expectTheme(page, "system");
    const spec = page.getByRole("link", { name: "OpenAPI specification" });
    await expect(spec).toHaveAttribute("href", "/openapi.json");
    const response = await request.get("/openapi.json");
    await expect(response).toBeOK();
    expect(await response.json()).toMatchObject({
      paths: { "/api/v1/datasets": expect.any(Object) },
    });

    await page
      .getByRole("combobox", { name: "Example endpoint" })
      .selectOption({ label: "Five cycling rows" });

    const records = page.waitForResponse(
      (result) =>
        new URL(result.url()).pathname ===
        "/api/v1/datasets/cycling-count/records"
    );

    await page.getByRole("button", { name: "Send request" }).click();
    const recordsResponse = await records;
    expect(recordsResponse.ok()).toBe(true);
    await expect(page.getByText(/"data":\s*\[/u)).toBeVisible();
  });

  test("shows copyable MCP connection instructions", async ({ page }) => {
    await page.goto("/developers");
    await page.getByRole("link", { name: /Model Context Protocol/u }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/developers/mcp");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { level: 1, name: "MCP", exact: true })
    ).toBeVisible();

    const configuration = main.getByRole("code").filter({
      hasText: '"mcpServers"',
    });

    await expect(configuration).toBeVisible();
    const snippet = (await configuration.textContent()) ?? "";
    expect(JSON.parse(snippet)).toMatchObject({
      mcpServers: {
        "hcc-data": { url: new URL("/mcp", page.url()).href },
      },
    });
  });
});
