import { describe, expect, test } from "vitest";

import { dateRange, execute, UsageError } from "./commands.ts";

describe("hCC-Data CLI", () => {
  test("counts complete Hamilton calendar days across daylight saving", () => {
    const date = new Date("2026-09-27T11:30:00Z");
    expect(dateRange("2d", date)).toStrictEqual({
      startDate: "2026-09-26",
      endDate: "2026-09-28",
    });
  });

  test("validates arguments before contacting REST", async () => {
    await expect(execute(["--help"])).resolves.toMatchObject({
      format: "help",
    });
    await expect(execute(["datasets", "inspect"])).rejects.toThrow(UsageError);
    await expect(
      execute(["cycling", "summary", "--period", "0d"])
    ).rejects.toThrow("3,660 days");
    await expect(
      execute(["export", "cycling-count", "--format", "table"])
    ).rejects.toThrow("Use --format csv");
  });
});
