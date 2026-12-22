import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createHccClient } from "../../packages/sdk/index.ts";
import type { HccClientOptions } from "../../packages/sdk/index.ts";
import { boundedFetch } from "./limits.ts";
import { createMcpServer } from "./server.ts";

export const startStdio = async (options: HccClientOptions = {}) => {
  const client = createHccClient({
    ...options,
    fetch: boundedFetch(
      options.fetch ?? (async (request) => await fetch(request))
    ),
  });

  const server = createMcpServer(client);
  await server.connect(new StdioServerTransport());
};

if (import.meta.main) {
  try {
    await startStdio({ origin: process.env.HCC_DATA_ORIGIN });
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Could not start HCC-Data MCP."
    );
    process.exitCode = 1;
  }
}
