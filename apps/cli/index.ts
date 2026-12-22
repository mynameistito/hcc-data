#!/usr/bin/env bun
import { csv } from "../../packages/core/csv.ts";
import type { Row } from "../../packages/sdk/index.ts";
import { execute, exitCode } from "./commands.ts";

const display = (value: Row[string] | undefined) => {
  if (value === undefined || value === null) {
    return "—";
  }

  // Keep untrusted data on one line, including terminal control characters.
  return Array.from(String(value), (char) => {
    const code = char.codePointAt(0) ?? 0;

    return code < 32 || (code >= 127 && code <= 159) ? " " : char;
  }).join("");
};

const table = (rows: Row[]): string => {
  if (!rows.length) {
    return "No matching rows. Check coverage and the selected filters.\n";
  }

  const columns = [...new Set(rows.flatMap(Object.keys))];

  const lines = [
    columns.map(display),
    ...rows.map((row) => columns.map((key) => display(row[key]))),
  ];

  const widths = columns.map((_column, index) => {
    let maximum = 0;

    for (const line of lines) {
      maximum = Math.max(maximum, line[index]?.length ?? 0);
    }

    return maximum;
  });

  return `${lines
    .map((line) =>
      line
        .map((value, index) => value.padEnd(widths[index] ?? 0))
        .join("  ")
        .trimEnd()
    )
    .join("\n")}\n`;
};

if (import.meta.main) {
  try {
    const result = await execute(
      process.argv.slice(2),
      process.env.HCC_DATA_ORIGIN
    );

    switch (result.format) {
      case "stdio": {
        break;
      }

      case "help":
      case "download": {
        process.stdout.write(result.output);
        break;
      }

      case "json": {
        process.stdout.write(
          `${JSON.stringify(result.output.result, null, 2)}\n`
        );
        break;
      }

      case "csv": {
        process.stdout.write(csv(result.output.rows));
        break;
      }

      case "table": {
        process.stdout.write(table(result.output.rows));
        const meta = result.output.details ?? result.output.result.meta;

        if (Object.keys(meta).length > 0) {
          process.stderr.write(`${JSON.stringify(meta)}\n`);
        }

        break;
      }

      default: {
        throw new Error("Unknown CLI output format.");
      }
    }
  } catch (error) {
    const failure =
      error instanceof Error ? error : new Error("HCC-Data CLI failed.");

    console.error(display(failure.message));
    process.exitCode = exitCode(failure);
  }
}
