import { Schema } from "effect";
import ExcelJS from "exceljs";

import type { DocumentDecoder } from "./download.ts";
import type { JsonObject } from "./upstream.ts";
import { invalid, serial } from "./upstream.ts";

/** Decode only publisher-reviewed workbooks in a memory-bounded local process. */
const scalar = Schema.is(
  Schema.Union([Schema.String, Schema.Boolean, Schema.Finite, Schema.Null])
);

export const worksheet =
  (name: string, headers: readonly string[]): DocumentDecoder =>
  async (bytes, maxRows) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(new Uint8Array(bytes).buffer);
    const sheet = workbook.getWorksheet(name);

    if (
      !sheet ||
      sheet.rowCount > maxRows + 1 ||
      sheet.columnCount !== headers.length ||
      headers.some(
        (header, index) => header !== sheet.getRow(1).getCell(index + 1).value
      )
    ) {
      throw invalid("Workbook sheet or dimensions changed", "quality");
    }

    if (new Set(headers).size !== headers.length) {
      throw invalid("Workbook headers are duplicated", "quality");
    }

    const rows: JsonObject[] = [];

    for (let index = 2; index <= sheet.rowCount; index += 1) {
      const row = sheet.getRow(index);

      if (!row.hasValues) {
        continue;
      }

      rows.push(
        Object.fromEntries(
          headers.map((header, column) => {
            const { value } = row.getCell(column + 1);

            if (scalar(value)) {
              return [header, value];
            }

            if (value instanceof Date) {
              return [header, value.toISOString()];
            }

            throw invalid("Workbook has an unsupported cell type", "quality");
          })
        )
      );
    }

    return rows;
  };

export interface PdfPage {
  page: number;
  items: { text: string; x: number; y: number; endOfLine: boolean }[];
}

/** Extract text with positions for a source-specific reviewer and table parser. */
export const pdfTable =
  (
    pages: readonly number[],
    extract: (pages: PdfPage[]) => readonly JsonObject[]
  ): DocumentDecoder =>
  async (bytes, maxRows) => {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");

    const task = getDocument({
      data: new Uint8Array(bytes),
      stopAtErrors: true,
      useSystemFonts: false,
    });

    try {
      const document = await task.promise;
      const result: PdfPage[] = [];

      if (
        pages.length === 0 ||
        pages.length > 20 ||
        new Set(pages).size !== pages.length
      ) {
        throw invalid("Invalid PDF page selection");
      }

      const readPage = async (page: number) => {
        const pdfPage = await document.getPage(page);
        const content = await pdfPage.getTextContent();

        const items = content.items.flatMap((item) =>
          "str" in item
            ? [
                {
                  text: item.str,
                  x: Number(item.transform[4] ?? 0),
                  y: Number(item.transform[5] ?? 0),
                  endOfLine: item.hasEOL,
                },
              ]
            : []
        );

        if (!items.some((item) => item.text.trim()) || items.length > 10_000) {
          throw invalid(
            "PDF page is scanned, empty or exceeds the text limit",
            "quality"
          );
        }

        result.push({ page, items });
      };

      await serial(pages, readPage);

      const rows = extract(result);

      if (rows.length === 0 || rows.length > maxRows) {
        throw invalid(
          "PDF extraction count outside the approved limits",
          "quality"
        );
      }

      return rows;
    } finally {
      await task.destroy();
    }
  };
