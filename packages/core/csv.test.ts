import { describe, expect, test } from "vitest";

import { csv } from "./csv.ts";

describe("csv", () => {
  test("exports the union of fields in first-seen order with CRLF and escaped cells", () => {
    expect(
      csv([
        { name: 'River, "North"\nGate', count: -5, active: false },
        { name: null, count: 0, note: "plain text" },
      ])
    ).toBe(
      [
        '"name","count","active","note"',
        '"River, ""North""\nGate","-5","false",""',
        '"","0","","plain text"',
        "",
      ].join("\r\n")
    );
  });

  const spreadsheetValues = [
    "=1+1",
    "+1",
    "-1",
    "@name",
    " \t=1",
    "\rtext",
    "\ttext",
    "＝1",
    "\uFEFF+1",
  ];

  for (const value of spreadsheetValues) {
    const title = `neutralises spreadsheet prefixes in cells and headers for ${JSON.stringify(value)}`;

    test(title, () => {
      const row = Object.fromEntries([[value, value]]);
      const escaped = `"'${value}"`;

      expect(csv([row])).toBe(`${escaped}\r\n${escaped}\r\n`);
    });
  }

  test("excludes reserved field names and reads sparse cells as empty", () => {
    const first = Object.fromEntries([
      ["__proto__", "excluded"],
      ["constructor", "excluded"],
      ["prototype", "excluded"],
      ["toString", "own"],
    ]);

    expect(csv([first, { count: 1 }])).toBe(
      '"toString","count"\r\n"own",""\r\n"","1"\r\n'
    );
    expect(csv([])).toBe("\r\n");
  });
});
