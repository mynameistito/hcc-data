import { currentDatasets, findRelease } from "../../../packages/core/index.ts";
import { pages, topics, slug } from "./topics.ts";

const sitePaths = () => {
  const suburbs =
    findRelease("suburbs")?.rows.map(
      (row) => `suburbs/${slug(String(row.name ?? row.suburb))}`
    ) ?? [];

  return new Set([
    "",
    ...Object.keys(topics),
    ...Object.keys(pages),
    ...currentDatasets().map((d) => `datasets/${d.id}`),
    ...suburbs,
  ]);
};

const plain = (body: string, contentType = "text/plain") =>
  new Response(body, {
    headers: {
      "content-type": `${contentType}; charset=utf-8`,
      "cache-control": "public, max-age=300",
    },
  });

const safe = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export const discovery = ({ origin, pathname }: URL) => {
  switch (pathname) {
    case "/robots.txt": {
      return plain(
        `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /mcp\nSitemap: ${origin}/sitemap.xml\n`
      );
    }

    case "/sitemap.xml": {
      const links = Array.from(
        sitePaths(),
        (path) => `<url><loc>${safe([origin, path].join("/"))}</loc></url>`
      ).join("");

      return plain(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links}</urlset>`,
        "application/xml"
      );
    }

    case "/llms.txt":
    case "/llms-full.txt": {
      const lines = [
        "# HCC-Data",
        "> Independent public data for Hamilton, New Zealand. Use Pacific/Auckland dates, an exclusive query end and NZD. Missing periods are unknown.",
        "",
        `- [Catalogue](${origin}/api/v1/datasets)`,
        `- [Source health](${origin}/api/v1/status)`,
        `- [OpenAPI](${origin}/openapi.json)`,
        `- [MCP instructions](${origin}/developers/mcp)`,
      ];

      if (pathname === "/llms-full.txt") {
        for (const dataset of currentDatasets()) {
          lines.push(
            `- [${dataset.name}](${origin}/datasets/${dataset.id}) — ${dataset.status}. ${dataset.description} ${dataset.caveats.join(" ")} Source: ${dataset.sourceUrl}`
          );
        }
      }

      return plain(lines.join("\n"));
    }

    default: {
      return null;
    }
  }
};
