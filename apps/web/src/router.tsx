import { createRouter } from "@tanstack/react-router";
import { config } from "zod";

import { routeTree } from "./routeTree.gen.ts";

// Keep browser response validation compatible with the Worker script policy.
config({ jitless: true });

// Hydration otherwise scrolls to the top, even when the visitor has already
// scrolled the server-rendered page, and that can cancel a click.
const keepEarlyScroll = () => {
  let firstRender = true;

  return () => {
    const alreadyScrolled = firstRender && globalThis.scrollY > 0;
    firstRender = false;

    return !alreadyScrolled;
  };
};

export const getRouter = () =>
  createRouter({
    routeTree,
    defaultPreload: "intent",
    scrollRestoration: keepEarlyScroll(),
  });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
