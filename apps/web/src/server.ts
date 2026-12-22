import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";

import { datasets } from "../../../packages/core/index.ts";
import { withPublication } from "../../../packages/core/published.ts";
import type { ReleaseBindings } from "../../../packages/core/published.ts";
import { createQuota, handleApi } from "../../api/index.ts";
import { handleMcp } from "../../mcp/index.ts";
import { discovery } from "./discovery.ts";

const render = createStartHandler(defaultStreamHandler);
const admit = createQuota(60);

const route = async (request: Request) => {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === "/mcp") {
    const key = request.headers.get("cf-connecting-ip") ?? "local";

    if (!admit(key)) {
      return new Response("Retry next minute.", {
        status: 429,
        headers: { "retry-after": "60" },
      });
    }

    return await handleMcp(request, async (internal) => {
      const headers = new Headers(internal.headers);
      headers.set("cf-connecting-ip", key);

      return await handleApi(new Request(internal, { headers }));
    });
  }

  if (
    pathname === "/api/v1" ||
    pathname.startsWith("/api/v1/") ||
    pathname === "/openapi.json"
  ) {
    return await handleApi(request);
  }

  return await (discovery(url) ?? render(request));
};

const fetch = async (request: Request, env?: ReleaseBindings) => {
  const response = await withPublication(
    env ?? {},
    new URL(request.url).pathname,
    datasets,
    async () => await route(request)
  );

  const headers = new Headers(response.headers);

  if (env?.LIVE_DATASET !== undefined) {
    headers.set("cache-control", "no-store");
  }

  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(self)"
  );
  headers.set("x-frame-options", "DENY");

  if (import.meta.env.PROD) {
    headers.set(
      "content-security-policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://tile.openstreetmap.org; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    );
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
};

export default { fetch };
