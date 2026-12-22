import { once } from "node:events";
import { createServer } from "node:http";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import type { Dataset } from "../../packages/sdk/index.ts";
import { handleMcp } from "./index.ts";

const endpoint = new URL("http://localhost:3000/mcp");
const STDIO_TEST_TIMEOUT_MS = 20_000;
const meta = { version: "test-release", timezone: "Pacific/Auckland" };

const parking = {
  id: "parking",
  name: "Parking",
  category: "parking",
  description: "Published ticket aggregates",
  publisher: "Test publisher",
  sourceUrl: "https://example.com/source",
  endpoint: "https://example.com/source",
  type: "test",
  status: "historical",
  licence: "Test licence",
  attribution: "Test attribution",
  caveats: ["Test coverage"],
  units: "NZD",
  fields: ["date", "amount"],
  privacy: "aggregate",
  permissions: { web: true, api: true, mcp: true, export: true },
} satisfies Dataset;

const forecast = {
  ...parking,
  id: "forecast",
  permissions: { ...parking.permissions, mcp: false },
};

const result = (
  data: Dataset | Dataset[] | { value: number }[],
  responseMeta = meta
) => Response.json({ data, meta: responseMeta });

const dispatch = async (request: Request) => {
  const url = new URL(request.url);

  switch (url.pathname) {
    case "/api/v1/datasets": {
      return result([parking, forecast]);
    }

    case "/api/v1/datasets/parking": {
      return result(parking);
    }

    case "/api/v1/datasets/forecast": {
      return result(forecast);
    }

    case "/api/v1/datasets/parking/records": {
      const secondPage = url.searchParams.get("cursor") === "more";

      return Response.json({
        data: [{ amount: secondPage ? 20 : 10 }],
        meta: { ...meta, nextCursor: secondPage ? null : "more" },
      });
    }

    case "/api/v1/query": {
      z.object({ dataset: z.literal("parking") }).parse(
        await request.clone().json()
      );

      return result([{ value: 30 }]);
    }

    default: {
      return Response.json(
        {
          error: { code: "not_found", message: "Unknown dataset." },
          requestId: "fixture",
        },
        { status: 404 }
      );
    }
  }
};

const clients: Client[] = [];

const createClient = () => {
  const client = new Client({ name: "hcc-data-test", version: "1.0.0" });
  clients.push(client);

  return client;
};

const connect = async (rest = vi.fn(dispatch)) => {
  const client = createClient();

  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: async (input, init) =>
      await handleMcp(new Request(input, init), rest),
  });

  await client.connect(transport);

  return { client, transport, rest };
};

describe("streamable HTTP MCP", () => {
  afterEach(async () => {
    await Promise.all(
      clients.splice(0).map(async (client) => {
        await client.close();
      })
    );
  });

  test("negotiates a stateless protocol and discovers read-only tools", async () => {
    const { client, transport } = await connect();
    const { tools } = await client.listTools();

    expect(transport.protocolVersion).toBe("2025-11-25");
    expect(transport.sessionId).toBeUndefined();
    expect(
      tools.find(({ name }) => name === "query_dataset")?.annotations
        ?.readOnlyHint
    ).toBe(true);
  });

  test("discovers resources, templates and reusable prompts", async () => {
    const { client } = await connect();

    const [resources, templates, prompts, prompt] = await Promise.all([
      client.listResources(),
      client.listResourceTemplates(),
      client.listPrompts(),
      client.getPrompt({ name: "traffic_changes" }),
    ]);

    expect(resources.resources.map(({ uri }) => uri)).toContain(
      "hccdata://status"
    );
    expect(
      templates.resourceTemplates.map(({ uriTemplate }) => uriTemplate)
    ).toContain("hccdata://datasets/{id}");
    expect(prompts.prompts).toHaveLength(6);
    expect(prompt.messages[0]?.content).toMatchObject({ type: "text" });
  });

  test("returns REST-equivalent structured data and metadata to independent clients", async () => {
    const [first, second] = await Promise.all([connect(), connect()]);

    const args = {
      dataset: "parking",
      aggregate: "sum",
      measure: "amount",
      startDate: "2025-11-01",
      endDate: "2025-12-01",
    };

    const request = { name: "query_dataset", arguments: args };

    const directResponse = await dispatch(
      new Request("http://localhost:3000/api/v1/query", {
        method: "POST",
        body: JSON.stringify(args),
      })
    );

    const direct: unknown = await directResponse.json();

    const calls = await Promise.all([
      first.client.callTool(request),
      second.client.callTool(request),
    ]);

    expect(calls.map((call) => call.structuredContent)).toStrictEqual([
      direct,
      direct,
    ]);

    const outgoing = first.rest.mock.calls.find(
      ([internal]) => internal.method === "POST"
    )?.[0];

    expect(outgoing?.url).toBe("http://localhost:3000/api/v1/query");
    await expect(outgoing?.clone().json()).resolves.toStrictEqual({
      ...args,
      limit: 25,
    });
  });

  test("filters discovery, denies reads of unapproved data and validates query input", async () => {
    const { client, rest } = await connect();

    const listing = await client.callTool({ name: "list_datasets" });

    const denied = await client.callTool({
      name: "query_dataset",
      arguments: { dataset: "forecast" },
    });

    const invalid = await client.callTool({
      name: "query_dataset",
      arguments: { dataset: "parking", limit: 101 },
    });

    expect(listing.structuredContent).toStrictEqual({ data: [parking], meta });
    expect(denied.isError).toBe(true);
    expect(invalid.isError).toBe(true);
    expect(
      rest.mock.calls.some(([internal]) => internal.method === "POST")
    ).toBe(false);
  });

  test("applies the same permissions to resources", async () => {
    const { client } = await connect();

    const approved = await client.readResource({
      uri: "hccdata://datasets/parking",
    });

    await expect(
      client.readResource({ uri: "hccdata://datasets/forecast" })
    ).rejects.toThrow("unavailable");
    expect(approved.contents[0]).toMatchObject({
      uri: "hccdata://datasets/parking",
    });
  });

  test("pages records and links to an authorised export", async () => {
    const { client } = await connect();

    const page = await client.callTool({
      name: "get_dataset_records",
      arguments: { dataset: "parking" },
    });

    const nextPage = await client.callTool({
      name: "get_dataset_records",
      arguments: { dataset: "parking", cursor: "more" },
    });

    expect(page.structuredContent).toMatchObject({
      data: [{ amount: 10 }],
      meta: { nextCursor: "more" },
    });
    expect(nextPage.structuredContent).toMatchObject({
      data: [{ amount: 20 }],
      meta: { nextCursor: null },
    });
    await expect(
      client.callTool({
        name: "get_download_url",
        arguments: { dataset: "parking" },
      })
    ).resolves.toMatchObject({
      structuredContent: {
        data: {
          url: "http://localhost:3000/api/v1/datasets/parking/downloads?format=csv",
        },
      },
    });
  });

  test("handles quota and oversized REST responses as tool errors", async () => {
    const rest = vi.fn(async (request: Request) => {
      if (request.method === "POST") {
        return new Response("x".repeat(256 * 1024 + 1));
      }

      if (request.url.endsWith("/datasets")) {
        return new Response(null, {
          status: 429,
          headers: { "retry-after": "30" },
        });
      }

      return await dispatch(request);
    });

    const { client } = await connect(rest);

    await expect(
      client.callTool({
        name: "query_dataset",
        arguments: { dataset: "parking" },
      })
    ).resolves.toMatchObject({
      isError: true,
      content: [
        {
          text: "Result exceeds the response budget. Request fewer rows or fields.",
        },
      ],
    });
    await expect(
      client.callTool({ name: "list_datasets" })
    ).resolves.toMatchObject({
      isError: true,
      content: [
        { text: "The API quota was reached. Retry after the cooldown (30)." },
      ],
    });
  });

  test("checks the Origin header and rejects oversized messages and unsupported transports", async () => {
    const rest = vi.fn(dispatch);

    const denied = await handleMcp(
      new Request(endpoint, { headers: { origin: "https://outside.example" } }),
      rest
    );

    const get = await handleMcp(
      new Request(endpoint, {
        headers: { accept: "text/event-stream", origin: endpoint.origin },
      }),
      rest
    );

    const oversized = await handleMcp(
      new Request(endpoint, {
        method: "POST",
        body: "x".repeat(64 * 1024 + 1),
        headers: { "content-type": "application/json" },
      }),
      rest
    );

    expect(denied.status).toBe(403);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect(oversized.status).toBe(413);
    expect(rest).not.toHaveBeenCalled();
  });

  test("forwards cancellation of an active HTTP request to REST", async () => {
    const started = Promise.withResolvers<AbortSignal>();
    const controller = new AbortController();

    const request = new Request(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_datasets" },
      }),
    });

    const pending = handleMcp(request, async (internal) => {
      const response = Promise.withResolvers<Response>();
      internal.signal.addEventListener(
        "abort",
        () => {
          response.reject(new Error("aborted"));
        },
        { once: true }
      );
      started.resolve(internal.signal);

      return await response.promise;
    });

    const signal = await started.promise;
    controller.abort();

    const response = await pending;
    const message: unknown = await response.json();

    expect(signal.aborted).toBe(true);
    expect(message).toMatchObject({ result: { isError: true } });
  });
});

describe("stdio MCP", () => {
  test(
    "connects the official client to the CLI subprocess",
    { timeout: STDIO_TEST_TIMEOUT_MS },
    async () => {
      const http = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ data: [parking, forecast], meta }));
      });

      http.listen(0, "127.0.0.1");
      await once(http, "listening");

      const address = z.object({ port: z.number() }).parse(http.address());

      const client = new Client({
        name: "hcc-data-stdio-test",
        version: "1.0.0",
      });

      const discover = async () => {
        try {
          await client.connect(
            new StdioClientTransport({
              command: "bun",
              args: ["apps/cli/index.ts", "mcp"],
              env: { HCC_DATA_ORIGIN: `http://127.0.0.1:${address.port}` },
              stderr: "inherit",
            })
          );

          return await client.callTool({ name: "list_datasets" });
        } finally {
          await client.close();
          http.close();
        }
      };

      await expect(discover()).resolves.toMatchObject({
        structuredContent: { data: [parking], meta },
      });
    }
  );
});
