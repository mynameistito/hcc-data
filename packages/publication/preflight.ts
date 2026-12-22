import { datasets, releases } from "../core/index.ts";
import { productionIssues } from "./approval.ts";
import approvals from "./approvals.json";
import { createManifest, verifyManifest } from "./manifest.ts";
import { withdrawnDatasetIds } from "./withdrawals.ts";

const manifestPath = new URL("release-manifest.json", import.meta.url);
const [requested] = process.argv.slice(2);
const command = requested ?? "";
const computed = createManifest(datasets, releases, withdrawnDatasetIds);

switch (command) {
  case "write-manifest": {
    await Bun.write(manifestPath, `${JSON.stringify(computed, null, 2)}\n`);
    process.stdout.write(
      `Recorded ${computed.entries.length} candidate artefact digests.\n`
    );
    break;
  }

  case "verify":
  case "production": {
    const file = Bun.file(manifestPath);

    if (!(await file.exists())) {
      throw new Error(
        "Publication manifest is missing. Run write-manifest first."
      );
    }

    verifyManifest(computed, await file.text());

    if (command === "production") {
      const issues = productionIssues(computed, approvals);

      if (issues.length > 0) {
        process.stderr.write(`Publication blocked\n${issues.join("\n")}\n`);
        process.exitCode = 1;
        break;
      }
    }

    process.stdout.write(
      `Verified ${computed.entries.length} artefact digests.\n`
    );
    break;
  }

  default: {
    process.stderr.write(
      "Usage: bun packages/publication/preflight.ts write-manifest|verify|production\n"
    );
    process.exitCode = 1;
  }
}
