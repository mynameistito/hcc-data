import { describe, expect, test, vi } from "vitest";

import { createHccClient } from "./index.ts";

describe("hCC-Data SDK", () => {
  test("preserves the requested range and comparison provenance", async () => {
    const page = { data: [{ value: 30 }], meta: { version: "test-release" } };

    const send = vi.fn(async (request: Request) => {
      const body = await request.clone().text();

      if (request.url.endsWith("/compare")) {
        return Response.json({ data: [page, page], meta: {} });
      }

      return body.length > 0
        ? Response.json(page)
        : new Response(null, { status: 400 });
    });

    const client = createHccClient({
      origin: "https://example.com",
      fetch: send,
    });

    const range = { startDate: "2026-01-01", endDate: "2026-02-01" };

    await expect(client.cycling.summary(range)).resolves.toStrictEqual(page);

    const summary = send.mock.calls[0]?.[0];
    expect(summary).toMatchObject({
      url: "https://example.com/api/v1/query",
      redirect: "manual",
    });
    await expect(summary?.json()).resolves.toStrictEqual({
      ...range,
      dataset: "cycling-count",
      aggregate: "sum",
      measure: "count",
    });

    const query = { dataset: "parking", ...range };
    await expect(client.compare([query, query])).resolves.toStrictEqual({
      data: [page, page],
      meta: {},
    });
  });

  test("iterates cursors and rejects a repeated cursor", async () => {
    const send = vi
      .fn<(request: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        Response.json({ data: [], meta: { nextCursor: "x&y=z" } })
      )
      .mockResolvedValueOnce(
        Response.json({ data: [], meta: { nextCursor: "x&y=z" } })
      );

    const client = createHccClient({ fetch: send });

    const pages = client.recordPages("parking")[Symbol.asyncIterator]();

    await expect(pages.next()).resolves.toMatchObject({ done: false });
    await expect(pages.next()).resolves.toMatchObject({ done: false });
    await expect(pages.next()).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
    expect(send.mock.calls).toHaveLength(2);
    expect(send.mock.calls[1]?.[0].url).toContain("cursor=x%26y%3Dz");
  });

  test("keeps API error details and rejects invalid envelopes", async () => {
    const unavailable = createHccClient({
      fetch: vi.fn().mockResolvedValue(
        Response.json(
          {
            error: { code: "no_public_release", message: "No approved data." },
            requestId: "req-1",
          },
          { status: 422 }
        )
      ),
    });

    const malformed = createHccClient({
      fetch: vi.fn().mockResolvedValue(Response.json({ data: "not rows" })),
    });

    await expect(
      unavailable.query({ dataset: "parking" })
    ).rejects.toMatchObject({
      code: "no_public_release",
      requestId: "req-1",
      status: 422,
    });
    await expect(malformed.query({ dataset: "parking" })).rejects.toMatchObject(
      { code: "INVALID_RESPONSE" }
    );
  });

  test("cancels requests and distinguishes timeouts", async () => {
    const send = vi.fn(async (request: Request) => {
      const deferred = Promise.withResolvers<Response>();
      request.signal.addEventListener(
        "abort",
        () => {
          deferred.reject(new Error("aborted"));
        },
        { once: true }
      );

      return await deferred.promise;
    });

    const client = createHccClient({ fetch: send, timeoutMs: 50 });
    const controller = new AbortController();
    const pending = client.listDatasets({ signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
    await expect(client.listDatasets()).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  test("uses the fixed export route and preserves downloaded bytes", async () => {
    const client = createHccClient({
      fetch: vi.fn().mockResolvedValue(new Response("name\r\nA\r\n")),
    });

    const result = await client.download("cycling-count", "csv");

    expect(client.downloadUrl("cycling-count", "csv").href).toBe(
      "http://localhost:3000/api/v1/datasets/cycling-count/downloads?format=csv"
    );
    expect(new TextDecoder().decode(result)).toBe("name\r\nA\r\n");
    expect(() => client.downloadUrl("../parking", "csv")).toThrow("catalogue");
  });
});
