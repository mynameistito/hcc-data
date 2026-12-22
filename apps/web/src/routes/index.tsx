import {
  createFileRoute,
  getRouteApi,
  stripSearchParams,
} from "@tanstack/react-router";

import { Home } from "../components/home.tsx";
import { getPage } from "../data.functions.ts";
import { parseSearch } from "../model.ts";
import { pageHead } from "../seo.ts";
import { Route as Root } from "./__root.tsx";

const indexRoute = getRouteApi("/");

const Dashboard = () => (
  <Home
    data={indexRoute.useLoaderData()}
    search={indexRoute.useSearch()}
    entries={Root.useLoaderData()}
  />
);

export const Route = createFileRoute("/")({
  validateSearch: parseSearch,
  search: { middlewares: [stripSearchParams(parseSearch({}))] },
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ deps: { search } }) =>
    await getPage({ data: { path: "", search } }),
  head: () => pageHead(""),
  component: Dashboard,
});
