import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { createHccClient, HccError } from "../../packages/sdk/index.ts";
import { boundedFetch, MAX_REQUEST_BYTES, readText } from "./limits.ts";
import { createMcpServer } from "./server.ts";

type Dispatch = (request: Request) => Promise<Response>;

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

const errorResponse = (status: number, code: number, message: string) =>
  Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status }
  );

const acceptsOrigin = (
  request: Request,
  url: URL,
  allowedOrigins: readonly string[]
) => {
  const origin = request.headers.get("origin");

  return (
    origin === null ||
    allowedOrigins.includes(origin) ||
    (origin === url.origin && loopback.has(url.hostname))
  );
};

const handlePost = async (
  request: Request,
  transport: WebStandardStreamableHTTPServerTransport
) => {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return errorResponse(415, -32_600, "Send Content-Type: application/json.");
  }

  const deadline = AbortSignal.timeout(10_000);

  try {
    const body = await readText(
      request.body,
      MAX_REQUEST_BYTES,
      AbortSignal.any([request.signal, deadline])
    );

    const parsedBody: unknown = JSON.parse(body);

    if (Array.isArray(parsedBody)) {
      return errorResponse(400, -32_600, "Send a single JSON-RPC message.");
    }

    return await transport.handleRequest(request, { parsedBody });
  } catch (error) {
    if (error instanceof HccError && error.code === "PAYLOAD_TOO_LARGE") {
      return errorResponse(413, -32_600, "MCP request exceeds 64 KiB.");
    }

    if (deadline.aborted) {
      return errorResponse(408, -32_600, "MCP request body timed out.");
    }

    return errorResponse(400, -32_700, "Invalid JSON-RPC request body.");
  }
};

export const handleMcp = async (
  request: Request,
  dispatch: Dispatch,
  allowedOrigins: readonly string[] = []
) => {
  const url = new URL(request.url);

  if (url.pathname !== "/mcp") {
    return new Response("Not found", { status: 404 });
  }

  if (!acceptsOrigin(request, url, allowedOrigins)) {
    return errorResponse(403, -32_000, "Origin is not allowed.");
  }

  if (request.method !== "POST") {
    const response = errorResponse(
      405,
      -32_000,
      "Use POST for this MCP endpoint."
    );

    response.headers.set("allow", "POST");

    return response;
  }

  const client = createHccClient({
    origin: url.origin,
    fetch: boundedFetch(dispatch),
  });

  const server = createMcpServer(client, request.signal);

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });

  await server.connect(transport);

  try {
    return await handlePost(request, transport);
  } finally {
    await server.close();
  }
};
