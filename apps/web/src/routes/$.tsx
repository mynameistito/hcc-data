import {
  createFileRoute,
  getRouteApi,
  notFound,
  stripSearchParams,
} from "@tanstack/react-router";

import { Page } from "../components/page.tsx";
import { getPage } from "../data.functions.ts";
import { parseSearch } from "../model.ts";
import { pageHead } from "../seo.ts";
import { pageName, pages, topicFor } from "../topics.ts";
import { Route as Root } from "./__root.tsx";

const publicRoute = getRouteApi("/$");

const RoutePage = () => {
  const view = publicRoute.useLoaderData();
  const entries = Root.useLoaderData();
  const search = publicRoute.useSearch();

  return (
    <Page data={view.data} entries={entries} path={view.path} search={search} />
  );
};

export const Route = createFileRoute("/$")({
  validateSearch: parseSearch,
  search: { middlewares: [stripSearchParams(parseSearch({}))] },
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ params, deps: { search } }) => {
    const path = params._splat?.replace(/\/$/u, "") ?? "";

    if (!(
      Object.hasOwn(pages, path) ||
      /^(?:datasets|suburbs)\/[a-z0-9-]+$/u.test(path)
    )) {
      throw Object.assign(new Error("Page not found"), notFound());
    }

    const data = await getPage({ data: { path, search } });

    if (
      (path.startsWith("datasets/") && !data.detail) ||
      (path.startsWith("suburbs/") && data.suburb === null)
    ) {
      throw Object.assign(new Error("Page not found"), notFound());
    }

    return { data, path };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {};
    }

    const { path, data } = loaderData;
    const title = data.detail?.dataset.name ?? data.suburb ?? pageName(path);
    const summary = data.detail?.dataset.description ?? topicFor(path)?.summary;

    return pageHead(path, title, summary, data.detail?.dataset);
  },
  component: RoutePage,
});
