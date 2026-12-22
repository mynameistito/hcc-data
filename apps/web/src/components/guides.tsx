import { useQuery } from "@tanstack/react-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { repository } from "../topics.ts";

const siteOrigin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => window.location.origin);

const guidesFor = (origin: string) => ({
  api: {
    title: "REST API",
    detail:
      "Read the source catalogue, inspect dataset schema and record coverage, then query published rows.",
    code: `curl "${origin}/api/v1/datasets/cycling-count/records?limit=5"`,
    resource: "/openapi.json",
    label: "OpenAPI specification",
  },
  mcp: {
    title: "Model Context Protocol",
    detail:
      "Connect a Streamable HTTP MCP client and call list_datasets to discover approved sources.",
    code: JSON.stringify(
      { mcpServers: { "hcc-data": { url: `${origin}/mcp` } } },
      null,
      2
    ),
    resource:
      "https://modelcontextprotocol.io/specification/2025-11-25/basic/transports",
    label: "Streamable HTTP transport",
  },
  cli: {
    title: "Command line",
    detail:
      "From a checkout with Bun dependencies installed, use the CLI with your running HCC-Data origin.",
    code: `bun apps/cli/index.ts --origin "${origin}" datasets list`,
    resource: repository,
    label: "Source repository",
  },
  sdk: {
    title: "TypeScript SDK",
    detail:
      "Use the shared SDK in the workspace. The client validates response envelopes and preserves release metadata.",
    code: `import { createHccClient } from "./packages/sdk/index.ts";\n\nconst client = createHccClient({ origin: "${origin}" });\nconst catalogue = await client.listDatasets();`,
    resource: `${repository}/tree/main/packages/sdk`,
    label: "SDK source",
  },
});

export const DeveloperGuides = ({ path }: { path: string }) => {
  const [, section] = path.split("/");
  const guides = guidesFor(siteOrigin());
  const guide = Object.entries(guides).find(([id]) => id === section)?.[1];

  if (guide) {
    return (
      <section className="panel prose-panel">
        <h2>{guide.title}</h2>
        <p>{guide.detail}</p>
        <pre>
          <code>{guide.code}</code>
        </pre>
        <a className="button" href={guide.resource}>
          {guide.label} <ExternalLink size={15} />
        </a>
        {section === "api" && <ApiDemo />}
      </section>
    );
  }

  return (
    <dl className="developer-list">
      {Object.entries(guides).map(([id, item]) => (
        <div key={id}>
          <dt>
            <a href={`/developers/${id}`}>{item.title}</a>
          </dt>
          <dd>{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
};

const ApiDemo = () => {
  const [path, setPath] = useState("/api/v1/datasets/cycling-count");
  const [attempt, setAttempt] = useState(0);

  const result = useQuery({
    queryKey: ["api-demo", path, attempt],
    enabled: attempt > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(path, { signal });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      return await response.text();
    },
  });

  return (
    <div className="api-demo">
      <h3>Try a request</h3>
      <div className="actions">
        <select
          aria-label="Example endpoint"
          value={path}
          onChange={(event) => {
            setAttempt(0);
            setPath(event.target.value);
          }}
        >
          <option value="/api/v1/datasets/cycling-count">
            Cycling dataset metadata
          </option>
          <option value="/api/v1/datasets/cycling-count/records?limit=5">
            Five cycling rows
          </option>
          <option value="/api/v1/health">API health</option>
        </select>
        <button
          className="button primary"
          type="button"
          onClick={() => {
            setAttempt(attempt + 1);
          }}
        >
          Send request
        </button>
      </div>
      {attempt > 0 && result.isPending && (
        <output>Waiting for a response…</output>
      )}
      {result.isError && <p role="alert">{result.error.message}</p>}
      {Boolean(result.data) && (
        <pre>
          <code>{result.data}</code>
        </pre>
      )}
    </div>
  );
};

const notes = {
  methodology: {
    intro:
      "HCC-Data tracks where records came from, which version is shown and which comparisons the evidence supports.",
    details: [
      [
        "Reporting dates",
        "Record dates follow Pacific/Auckland where the publisher defines local observation dates. Reporting dates and release publication times serve different purposes. Use each dataset’s source page for its date semantics.",
      ],
      [
        "Counts and totals",
        "The dashboard sums a published count field for count datasets. For traffic survey estimates and other records without additive counts, it shows the number of observations. Repeated detections may occur. The dashboard shows issued amounts in NZ dollars.",
      ],
      [
        "Missing observations",
        "A gap or empty selection means there is no released observation available to chart. Comparisons use the available release and show no delta when a baseline is absent. Compare coverage, counters and reporting units before drawing conclusions.",
      ],
      [
        "Release review",
        "The catalogue includes documented and restricted sources. Data appears on the website after a release passes licensing, validation and privacy checks. Source notes describe geographic scope and known caveats.",
      ],
    ],
  },
  about: {
    intro:
      "HCC-Data is an independent, open-source civic data project for Kirikiriroa Hamilton.",
    details: [
      [
        "Who it serves",
        "Explore public information about the city, trace figures to their publisher and download approved datasets for further analysis.",
      ],
      [
        "Publication and attribution",
        "The source registry credits Hamilton City Council, Stats NZ and other publishers. Each dataset page records its own licence, provenance and conditions.",
      ],
      [
        "Contribute",
        "Use the public repository to report issues, suggest sources or contribute code. Cite the dataset and release version when reporting a data issue.",
      ],
    ],
  },
  privacy: {
    intro:
      "The public dashboard is available without an account. The theme selector stores your preference on your device.",
    details: [
      [
        "Public records",
        "The catalogue records which datasets may be published in each interface. Household addresses and device-level journeys are excluded from public analytics and downloads.",
      ],
      [
        "Maps",
        "Interactive maps use tiles from OpenStreetMap. The browser requests the visible tiles while you use the map. Collection lookup links open the existing Hamilton Bin Day service.",
      ],
    ],
  },
  terms: {
    intro:
      "Use each dataset under its recorded licence and retain the attribution shown on the release page.",
    details: [
      [
        "Independent service",
        "HCC-Data presents public evidence for research and civic use. Follow the publisher’s current information for legal, planning and operational decisions.",
      ],
      [
        "Availability",
        "Source coverage and release availability can change. Pin the version and include your query and source when reusing figures.",
      ],
    ],
  },
  accessibility: {
    intro:
      "HCC-Data provides keyboard navigation, readable themes, and tabular alternatives for charts and geographic data.",
    details: [
      [
        "Navigation",
        "Use the skip link to reach the main content. Press Ctrl+K or Command+K to open search and Escape to return to the current page.",
      ],
      [
        "Charts and maps",
        "Use View chart data for numerical trends or Browse locations without the map for labelled coordinates. Reporting controls and tables are keyboard accessible.",
      ],
      [
        "Report a barrier",
        "Describe the page, action, browser and assistive technology in a repository issue.",
      ],
    ],
  },
  changelog: {
    intro:
      "Release dates and versions come from the dataset registry. Older versions appear when a verified copy is available.",
    details: [
      [
        "Dataset releases",
        "The source status page lists release dates where available. Dataset pages include the release identifier and coverage.",
      ],
      [
        "Software history",
        "The source repository records code changes and release notes.",
      ],
    ],
  },
};

export const Notes = ({ path }: { path: string }) => {
  const note = Object.entries(notes).find(([key]) => key === path)?.[1];

  if (!note) {
    return null;
  }

  return (
    <section className="panel prose-panel">
      <p className="lead">{note.intro}</p>
      {note.details.map(([title, copy]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{copy}</p>
        </section>
      ))}
      <div className="actions">
        <a className="button" href="/sources">
          Source registry
        </a>
        <a className="button" href={repository}>
          Source repository <ExternalLink size={15} />
        </a>
      </div>
    </section>
  );
};
