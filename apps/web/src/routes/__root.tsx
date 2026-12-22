import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
  useLoaderData,
} from "@tanstack/react-router";
import { useMemo } from "react";
import type { ReactNode } from "react";
import "@fontsource-variable/overpass";

import "../styles.css";
import { Site } from "../components/site.tsx";
import { getCatalogue } from "../data.functions.ts";
import { parseSearch } from "../model.ts";

const Document = ({ children }: { children: ReactNode }) => {
  const queryClient = useMemo(() => new QueryClient(), []);
  const entries = useLoaderData({ from: "__root__" });

  return (
    <html lang="en-NZ">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <Site entries={entries ?? []}>{children}</Site>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
};

export const Route = createRootRoute({
  loader: async () => await getCatalogue(),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      // OpenStreetMap blocks tile requests without a referrer. Cloudflare can replace the response header.
      { name: "referrer", content: "strict-origin-when-cross-origin" },
      { title: "HCC-Data · Hamilton public data" },
      {
        name: "description",
        content:
          "Explore Hamilton’s public data. Find verified releases, city maps, source notes and downloads.",
      },
      { name: "theme-color", content: "#ffcb1f" },
    ],
    links: [{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
  }),
  shellComponent: Document,
  notFoundComponent: () => (
    <section className="panel empty">
      <h1>Page not found</h1>
      <p>Look for a source or subject in the public dataset catalogue.</p>
      <Link
        className="button primary"
        to="/$"
        params={{ _splat: "datasets" }}
        search={parseSearch({})}
      >
        Browse datasets
      </Link>
    </section>
  ),
  errorComponent: ({ reset }) => (
    <section className="panel empty">
      <h1>Couldn’t load this page</h1>
      <p>Check your connection and try again.</p>
      <button className="button" type="button" onClick={reset}>
        Try again
      </button>
    </section>
  ),
  pendingComponent: () => (
    <output className="panel skeleton">Loading data…</output>
  ),
});
