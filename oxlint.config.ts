import { defineConfig } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import playwrightJsPlugins from "ultracite/oxlint/playwright/js-plugins";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";
import tanstackJsPlugins from "ultracite/oxlint/tanstack/js-plugins";
import turborepo from "ultracite/oxlint/turborepo";

const jsPlugins = selectJsPlugins(["github", "sonarjs", "react-doctor"]);

export default defineConfig({
  env: core.env,
  extends: [
    core,
    react,
    tanstack,
    turborepo,
    jsPlugins,
    tanstackJsPlugins,
    playwrightJsPlugins,
    antiSlop,
  ],
  ignorePatterns: core.ignorePatterns,
  jsPlugins: [...jsPlugins.jsPlugins, ...playwrightJsPlugins.jsPlugins],
  settings: jsPluginSettings,
  options: { typeAware: true },
});
