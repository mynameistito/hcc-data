import { Schema } from "effect";

import { fieldsOf, readCell } from "./query.ts";
import type { Cell, Row } from "./types.ts";

const formula = /^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+@＝＋＠－-])/u;
const isString = Schema.is(Schema.String);

const quote = (value: Cell | undefined) => {
  const safe =
    isString(value) && formula.test(value) ? `'${value}` : String(value ?? "");

  return `"${safe.replaceAll('"', '""')}"`;
};

export const csv = (rows: Row[]) => {
  const keys = fieldsOf(rows);

  const header = keys.map(quote).join(",");

  const lines = rows.map((row) =>
    keys.map((key) => quote(readCell(row, key))).join(",")
  );

  return `${[header, ...lines].join("\r\n")}\r\n`;
};
