import { Effect } from "effect";
import ExcelJS from "exceljs";
import { describe, expect, test, vi } from "vitest";

import { readArcGis } from "./arcgis.ts";
import { pdfTable, worksheet } from "./documents.ts";
import { readDownload } from "./download.ts";
import { createUpstream } from "./upstream.ts";

const origin = "https://publisher.example";

const layer = {
  url: `${origin}/FeatureServer/0`,
  fields: { Name: "esriFieldTypeString" },
  maxRows: 10,
  pageSize: 1,
};

const metadata = {
  maxRecordCount: 100,
  objectIdField: "FID",
  editingInfo: { lastEditDate: 100 },
  fields: [
    { name: "FID", type: "esriFieldTypeOID" },
    { name: "Name", type: "esriFieldTypeString" },
  ],
};

const where = { where: "1=1" };

const onePagePdf = () => {
  const stream = "BT /F1 12 Tf 36 150 Td (Fixture total 42) Tj ET\n";

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];

  let document = "%PDF-1.4\n";

  const offsets = objects.map((object, index) => {
    const offset = document.length;
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;

    return offset.toString().padStart(10, "0");
  });

  const xref = document.length;
  const entries = offsets.map((offset) => `${offset} 00000 n \n`).join("");
  const tail = `xref\n0 6\n0000000000 65535 f \n${entries}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return new TextEncoder().encode(document + tail);
};

const mockArcGis = (fault?: "duplicate" | "truncate" | "drift") => {
  const payload =
    fault === "drift"
      ? { ...metadata, fields: metadata.fields.slice(0, 1) }
      : metadata;

  const objectIds = { objectIds: [2, 1] };

  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(payload))
    .mockResolvedValueOnce(Response.json({ count: 2 }))
    .mockResolvedValueOnce(Response.json(objectIds))
    .mockResolvedValueOnce(
      Response.json({
        exceededTransferLimit: fault === "truncate",
        features: [{ attributes: { FID: 1, Name: "Fixture" } }],
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        features: [
          {
            attributes: { FID: fault === "duplicate" ? 1 : 2, Name: "Fixture" },
          },
        ],
      })
    )
    .mockResolvedValueOnce(Response.json(objectIds))
    .mockResolvedValueOnce(Response.json(payload));

  return createUpstream(origin, { spacingMs: 0, fetch: fetcher });
};

describe("arcGIS adapter", () => {
  test("retrieves all rows with ordered ID batches", async () => {
    const rows = await Effect.runPromise(
      readArcGis(mockArcGis(), layer, where)
    );

    expect(rows).toStrictEqual([
      { attributes: { FID: 1, Name: "Fixture" } },
      { attributes: { FID: 2, Name: "Fixture" } },
    ]);
  });

  test("rejects duplicates, incomplete pages and schema drift", async () => {
    const faults = ["duplicate", "truncate", "drift"] as const;

    const results = await Promise.all(
      faults.map(
        async (fault) =>
          await Effect.runPromise(
            Effect.result(readArcGis(mockArcGis(fault), layer, where))
          )
      )
    );

    const failure = { _tag: "Failure", failure: { code: "quality" } };

    expect(results).toMatchObject([failure, failure, failure]);
  });
});

describe("download adapter", () => {
  test("preserves CSV zeroes, leading zeroes and quoted fields", async () => {
    const upstream = createUpstream(origin, {
      fetch: vi
        .fn()
        .mockResolvedValue(
          new Response('Id,Name,Count\r\n001,"Hamilton, NZ",0\r\n')
        ),
    });

    const result = await Effect.runPromise(
      readDownload(upstream, {
        format: "csv",
        url: origin,
        maxRows: 1,
        headers: ["Id", "Name", "Count"],
      })
    );

    expect(result).toStrictEqual([
      { Id: "001", Name: "Hamilton, NZ", Count: "0" },
    ]);
  });

  test("rejects malformed JSON and HTML error pages", async () => {
    const bodies = ["<html>Bad gateway</html>", "{", '{"unexpected":[]}'];

    const results = await Promise.all(
      bodies.map(async (body) => {
        const upstream = createUpstream(origin, {
          fetch: vi.fn().mockResolvedValue(new Response(body)),
        });

        return await Effect.runPromise(
          Effect.result(
            readDownload(upstream, { format: "json", url: origin, maxRows: 1 })
          )
        );
      })
    );

    const failure = { _tag: "Failure", failure: { code: "quality" } };

    expect(results).toMatchObject([failure, failure, failure]);
  });

  test("defers a retry-after value beyond the request budget", async () => {
    const upstream = createUpstream(origin, {
      fetch: vi
        .fn()
        .mockResolvedValue(
          new Response(null, { status: 429, headers: { "retry-after": "120" } })
        ),
    });

    const result = await Effect.runPromise(
      Effect.result(upstream.bytes(new URL(origin)))
    );

    expect(result).toMatchObject({
      _tag: "Failure",
      failure: { retryAfterMs: 120_000 },
    });
  });

  test("reads a reviewed Excel worksheet and rejects a changed header", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Report");
    sheet.addRow(["Date", "Count"]);
    sheet.addRow(["2026-01-01", 4]);

    const bytes = new Uint8Array(await book.xlsx.writeBuffer());
    const decoder = worksheet("Report", ["Date", "Count"]);

    await expect(decoder(bytes, 1)).resolves.toStrictEqual([
      { Date: "2026-01-01", Count: 4 },
    ]);
    await expect(
      worksheet("Report", ["Date", "Total"])(bytes, 1)
    ).rejects.toMatchObject({ code: "quality" });
  });

  test("extracts a PDF text item with its original page and position", async () => {
    const decode = pdfTable([1], (pages) =>
      pages.flatMap(({ page, items }) =>
        items.map((item) => ({ page, ...item }))
      )
    );

    const rows = await decode(onePagePdf(), 10);

    expect(rows).toMatchObject([
      { page: 1, text: "Fixture total 42", x: 36, y: 150 },
    ]);
  });
});
