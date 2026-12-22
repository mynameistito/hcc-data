import { ExternalLink } from "lucide-react";

import type { Query } from "../../../../packages/core/types.ts";
import type { PageData } from "../data.functions.ts";
import { coverage, dateLabel, exclusiveEnd, money, number } from "../model.ts";
import type { Entry, Search, View } from "../model.ts";
import {
  label,
  pageName,
  parkingSite,
  slug,
  topicFor,
  topics,
} from "../topics.ts";
import { Catalogue } from "./catalogue.tsx";
import { Rankings, Trend } from "./charts.tsx";
import { EvidencePanel } from "./evidence.tsx";
import { DeveloperGuides, Notes } from "./guides.tsx";
import { TopicInsights } from "./insights.tsx";
import { MapView } from "./map.tsx";
import { Records } from "./records.tsx";
import { ReleaseContext } from "./release-context.tsx";
import { Controls, DownloadLinks, SourceLink, Status } from "./shared.tsx";

const descriptions = {
  explore:
    "Search Hamilton’s catalogue and filter by publisher, licence, geography or source status.",
  datasets:
    "Browse source definitions, approved release versions and published records.",
  compare:
    "Put two released datasets side by side. Check units and coverage before comparing totals.",
  map: "Explore published Hamilton locations and source layers.",
  downloads:
    "Download the complete approved release for each eligible dataset.",
  developers:
    "Build with HCC-Data through REST, MCP, the CLI or the TypeScript SDK.",
  sources: "Review publisher links, dataset permissions and coverage.",
  status:
    "Check source availability and see which datasets have released records.",
};

export const Page = ({
  data,
  entries,
  path,
  search,
}: {
  data: PageData;
  entries: Entry[];
  path: string;
  search: Search;
}) => {
  const title = data.detail?.dataset.name ?? data.suburb ?? pageName(path);

  const description =
    data.detail?.dataset.description ??
    topicFor(path)?.summary ??
    Object.entries(descriptions).find(([key]) => key === path)?.[1];

  return (
    <div className="page">
      <header className="page-heading">
        <h1>{title}</h1>
        {description !== undefined && <p>{description}</p>}
      </header>
      {data.detail ? (
        <DatasetPage view={data.detail} path={path} search={search} />
      ) : (
        <PageContent
          data={data}
          entries={entries}
          path={path}
          search={search}
        />
      )}
    </div>
  );
};

const PageContent = ({
  data,
  entries,
  path,
  search,
}: {
  data: PageData;
  entries: Entry[];
  path: string;
  search: Search;
}) => {
  if (
    ["explore", "datasets", "downloads", "sources", "status"].includes(path)
  ) {
    return <Catalogue entries={entries} search={search} path={path} />;
  }

  if (path.startsWith("developers")) {
    return <DeveloperGuides path={path} />;
  }

  if (path === "compare") {
    return <Comparison entries={entries} data={data} search={search} />;
  }

  if (path === "map") {
    return (
      <>
        <Controls path={path} search={search} />
        <MapView
          layers={data.layers}
          selected={search.layer}
          viewport={search.viewport}
        />
      </>
    );
  }

  if (data.suburb !== null) {
    return (
      <>
        <a
          className="button"
          href={`/map?q=${encodeURIComponent(data.suburb)}`}
        >
          See on the map
        </a>
        {data.suburbViews.length ? (
          data.suburbViews.map((view) => (
            <section className="panel" key={view.dataset.id}>
              <div className="panel-head">
                <a
                  className="dataset-link"
                  href={`/datasets/${view.dataset.id}?suburb=${slug(data.suburb ?? "")}`}
                >
                  {view.dataset.name}
                </a>
                <strong>
                  {number.format(view.total)} {view.unit}
                </strong>
              </div>
            </section>
          ))
        ) : (
          <EmptySource />
        )}
      </>
    );
  }

  if (topicFor(path)) {
    return (
      <TopicPage data={data} path={path} search={search} entries={entries} />
    );
  }

  return <Notes path={path} />;
};

const share = new Intl.NumberFormat("en-NZ", {
  style: "percent",
  maximumFractionDigits: 1,
});

const Difference = ({
  total,
  baseline,
  title,
}: {
  total: number;
  baseline: number | null;
  title: string;
}) => {
  if (baseline === null) {
    return null;
  }

  const delta = total - baseline;

  return (
    <div>
      <dt>{title}</dt>
      <dd>
        {delta > 0 ? "+" : ""}
        {number.format(delta)}
        <small className="metric-note">
          {baseline
            ? `${share.format(delta / baseline)} from ${number.format(baseline)}`
            : "Percentage undefined at zero baseline"}
        </small>
      </dd>
    </div>
  );
};

const AnnualMetrics = ({ view }: { view: View }) => {
  const latest = view.trend.at(-1);
  const previous = view.trend.at(-2);

  // First years are often partial, so the long comparison looks back a decade.
  const decade = view.trend.find(
    ({ period }) => Number(period) === Number(latest?.period) - 10
  );

  if (!(latest && previous)) {
    return null;
  }

  return (
    <dl className="metrics panel">
      <div>
        <dt>
          {view.unit} in {latest.period}
        </dt>
        <dd>{number.format(latest.value)}</dd>
      </div>
      <Difference
        total={latest.value}
        baseline={previous.value}
        title={`Change since ${previous.period}`}
      />
      {decade && (
        <Difference
          total={latest.value}
          baseline={decade.value}
          title={`Change since ${decade.period}`}
        />
      )}
    </dl>
  );
};

const ViewMetrics = ({
  view,
  compare = true,
}: {
  view: View;
  compare?: boolean;
}) => {
  if (view.annual && view.unit !== "records" && view.trend.length > 1) {
    return <AnnualMetrics view={view} />;
  }

  return <PeriodMetrics compare={compare} view={view} />;
};

const PeriodMetrics = ({ view, compare }: { view: View; compare: boolean }) => (
  <dl className="metrics panel">
    <div>
      <dt>{view.unit}</dt>
      <dd>
        {view.count ? number.format(view.total) : "—"}
        <small className="metric-note">
          {coverage(view.start, view.end)}
          {view.observed > 0 && (
            <>
              <br />
              {number.format(view.observed)} {view.period}
            </>
          )}
        </small>
      </dd>
    </div>
    {view.amount !== null && (
      <div>
        <dt>Fines issued</dt>
        <dd>
          {money.format(view.amount)}
          <small className="metric-note">
            {view.total
              ? `${money.format(view.amount / view.total)} mean issued amount`
              : "NZD"}
          </small>
        </dd>
      </div>
    )}
    {view.unit !== "records" && (
      <div>
        <dt>Published records</dt>
        <dd>
          {number.format(view.count)}
          <small className="metric-note">Matching the selection</small>
        </dd>
      </div>
    )}
    {compare && view.count > 0 && (
      <>
        <Difference
          total={view.total}
          baseline={view.prior}
          title="Prior period change"
        />
        <Difference
          total={view.total}
          baseline={view.yearAgo}
          title="Year-on-year change"
        />
      </>
    )}
  </dl>
);

const DatasetPage = ({
  view,
  path,
  search,
}: {
  view: View;
  path: string;
  search: Search;
}) => {
  const { dataset, release } = view;

  const hasDates = dataset.fields.includes("date");

  const groups = dataset.fields.filter(
    (field) => !["count", "amount", "latitude", "longitude"].includes(field)
  );

  const hasControls = hasDates || groups.length > 0;
  const { by } = view;

  const download = dataset.permissions.export ? (
    <DownloadLinks id={dataset.id} />
  ) : null;

  const analytics = (
    <>
      {hasControls && (
        <Controls
          path={path}
          search={search}
          groups={groups}
          dates={hasDates}
        />
      )}
      <ViewMetrics view={view} />
      {hasDates && (
        <Trend
          grain={view.annual ? "year" : search.grain}
          title={`${dataset.name} over time`}
          unit={view.unit}
          data={view.trend}
          source={`${dataset.publisher}, ${view.observed} ${view.period}`}
        />
      )}
      {by !== "" && (
        <Rankings
          data={view.breakdown}
          unit={view.unit}
          title={`Breakdown by ${label(by).toLowerCase()}`}
        />
      )}
    </>
  );

  return (
    <>
      {release && (
        <>
          <div className="actions release-tools">
            {dataset.status === "historical" && (
              <Status released state={dataset.status} />
            )}
            <span>Released {dateLabel(release.updatedAt)}</span>
            {download}
          </div>
          {analytics}
          <Records view={view} />
        </>
      )}
      {!release && <EmptySource />}
      <section className="panel prose-panel">
        <h2>Source and coverage</h2>
        <dl className="provenance">
          <div>
            <dt>Publisher</dt>
            <dd>{dataset.publisher}</dd>
          </div>
          <div>
            <dt>Licence</dt>
            <dd>{dataset.licence ?? "Under review"}</dd>
          </div>
          <div>
            <dt>Geography</dt>
            <dd>{dataset.geography ?? "See publisher"}</dd>
          </div>
          <div>
            <dt>Units</dt>
            <dd>{dataset.units}</dd>
          </div>
          <div>
            <dt>Release</dt>
            <dd>{release?.version ?? "Awaiting approval"}</dd>
          </div>
          <div>
            <dt>Latest observation</dt>
            <dd>{dateLabel(release?.endDate)}</dd>
          </div>
        </dl>
        <p>{dataset.attribution}</p>
        {dataset.caveats.length > 0 && (
          <ul>
            {dataset.caveats.map((caveat) => (
              <li key={caveat}>{caveat}</li>
            ))}
          </ul>
        )}
        <SourceLink href={dataset.sourceUrl} />
        {release && (
          <ReleaseContext
            version={release.version}
            details={release.completeness}
          />
        )}
      </section>
      {release && (
        <section className="panel prose-panel">
          <h2>Schema and integration</h2>
          <p>{dataset.fields.map(label).join(", ")}</p>
          {dataset.permissions.api && (
            <>
              <div className="actions">
                <a
                  className="button small"
                  href={`/api/v1/datasets/${dataset.id}/schema`}
                >
                  Field schema
                </a>
                <a
                  className="button small"
                  href={`/api/v1/datasets/${dataset.id}/versions`}
                >
                  Version history
                </a>
              </div>
              <pre>
                <code>{queryExample(view)}</code>
              </pre>
            </>
          )}
          {dataset.permissions.mcp && (
            <pre>
              <code>
                {JSON.stringify(
                  { name: "query_dataset", arguments: queryArgs(view) },
                  null,
                  2
                )}
              </code>
            </pre>
          )}
        </section>
      )}
    </>
  );
};

const queryArgs = (view: View) => {
  const query: Query = { dataset: view.dataset.id, limit: 25 };

  if (view.start) {
    query.startDate = view.start;
  }

  if (view.end) {
    query.endDate = exclusiveEnd(view.end);
  }

  if (view.by) {
    query.groupBy = [view.by];
    query.aggregate = view.unit === "records" ? "count" : "sum";

    if (view.unit !== "records") {
      query.measure = "count";
    }
  }

  return query;
};

const queryExample = (view: View) =>
  `POST /api/v1/query\nContent-Type: application/json\n\n${JSON.stringify(queryArgs(view), null, 2)}`;

const TopicPage = ({
  data,
  path,
  search,
  entries,
}: {
  data: PageData;
  path: string;
  search: Search;
  entries: Entry[];
}) => {
  const top = path.split("/")[0] ?? "";

  const siblings = Object.entries(topics).filter(([key]) =>
    key.startsWith(`${top}/`)
  );

  const topicsShare = path === "waste" || path === "waste/collection";
  const havingData = data.listed.filter((item) => item.release);
  const mapped = topicFor(path)?.map === true && data.layers.length > 0;
  const knownSources = data.listed.map(({ dataset }) => dataset);

  const fallback = entries.flatMap(({ dataset }) =>
    dataset.category === top || dataset.id === top ? [dataset] : []
  );

  const sources = knownSources.length > 0 ? knownSources : fallback;

  return (
    <>
      {siblings.length > 0 && (
        <nav className="topic-nav" aria-label="Related pages">
          <a href={`/${top}`} aria-current={top === path ? "page" : undefined}>
            Overview
          </a>
          {siblings.map(([key, topic]) => (
            <a
              href={`/${key}`}
              key={key}
              aria-current={key === path ? "page" : undefined}
            >
              {topic.title}
            </a>
          ))}
        </nav>
      )}
      {topicsShare && (
        <section className="panel prose-panel">
          <h2>Check your next bin day</h2>
          <p>
            Use Hamilton Bin Day to look up the usual collection schedule for an
            address.
          </p>
          <a
            className="button primary"
            href="https://bin-day.mynameistito.com/"
          >
            Open Hamilton Bin Day <ExternalLink size={15} />
          </a>
        </section>
      )}
      {path === "parking" && (
        <a className="button" href={parkingSite}>
          Open the original parking dashboard <ExternalLink size={15} />
        </a>
      )}
      {path === "suburbs" && data.city.length > 0 && (
        <section className="panel prose-panel">
          <h2>Suburb profiles</h2>
          <div className="topic-links">
            {data.city.map((name) => (
              <a key={name} href={`/suburbs/${slug(name)}`}>
                {name}
              </a>
            ))}
          </div>
        </section>
      )}
      {(havingData.some((item) => item.dataset.fields.includes("date")) ||
        mapped) && <Controls path={path} search={search} />}
      {mapped && (
        <MapView
          layers={data.layers}
          selected={search.layer}
          viewport={search.viewport}
        />
      )}
      <TopicInsights insights={data.insights} />
      {havingData.length > 0 ? (
        havingData.map((item) => (
          <section className="topic-dataset" key={item.dataset.id}>
            <div className="section-head">
              <h2>{item.dataset.name}</h2>
              <a className="text-link" href={`/datasets/${item.dataset.id}`}>
                Explore dataset
              </a>
            </div>
            {item.unit === "records" ? (
              <p>
                {number.format(item.count)} records
                {item.start && `, ${coverage(item.start, item.end)}`}
              </p>
            ) : (
              <ViewMetrics view={item} compare={item.trend.length > 0} />
            )}
            {topicFor(path)?.breakdown !== undefined && (
              <Rankings
                data={item.breakdown}
                unit={item.unit}
                title={`By ${label(topicFor(path)?.breakdown ?? "")}`}
              />
            )}
            {item.trend.length > 2 && item.unit !== "records" && (
              <Trend
                grain={item.annual ? "year" : search.grain}
                title={`${item.dataset.name} over time`}
                unit={item.unit}
                data={item.trend}
                source={`${item.dataset.publisher}, ${item.observed} ${item.period}`}
              />
            )}
          </section>
        ))
      ) : (
        <EmptySource />
      )}
      <EvidencePanel path={path} />
      <section className="panel prose-panel">
        <h2>Sources and limitations</h2>
        {sources.length > 0 ? (
          <ul className="simple-list">
            {sources.map((source) => (
              <li key={source.id}>
                <a href={`/datasets/${source.id}`}>{source.name}</a>
                <span>{source.caveats[0] ?? source.description}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Track related publisher evidence and availability in the source
            registry.
          </p>
        )}
        <a className="text-link" href="/sources">
          Search sources
        </a>
      </section>
    </>
  );
};

const EmptySource = () => (
  <section className="panel empty">
    <h2>No approved records for this view</h2>
    <p>
      Browse the source notes for coverage, access, licence and review status.
    </p>
  </section>
);

const Comparison = ({
  data,
  entries,
  search,
}: {
  data: PageData;
  entries: Entry[];
  search: Search;
}) => {
  const released = entries.filter((entry) => entry.release);
  const [left, right] = data.comparisons;

  const bothPresent =
    left !== null &&
    left !== undefined &&
    right !== null &&
    right !== undefined;

  const comparable =
    bothPresent &&
    left.dataset.id === right.dataset.id &&
    left.count > 0 &&
    right.count > 0;

  const aligned =
    comparable && left.start === right.start && left.end === right.end;

  const options = data.city.map((name) => (
    <option key={name} value={slug(name)}>
      {name}
    </option>
  ));

  return (
    <>
      <form className="controls" action="/compare" method="get">
        <label>
          First dataset
          <select name="left" defaultValue={search.left || left?.dataset.id}>
            {released.map(({ dataset }) => (
              <option value={dataset.id} key={dataset.id}>
                {dataset.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Second dataset
          <select name="right" defaultValue={search.right || right?.dataset.id}>
            {released.map(({ dataset }) => (
              <option value={dataset.id} key={dataset.id}>
                {dataset.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          First suburb
          <select name="leftSuburb" defaultValue={search.leftSuburb}>
            <option value="">All areas</option>
            {options}
          </select>
        </label>
        <label>
          Second suburb
          <select name="rightSuburb" defaultValue={search.rightSuburb}>
            <option value="">All areas</option>
            {options}
          </select>
        </label>
        <input type="hidden" name="range" value={search.range} />
        <input type="hidden" name="start" value={search.start} />
        <input type="hidden" name="end" value={search.end} />
        <input type="hidden" name="grain" value={search.grain} />
        <button className="button primary" type="submit">
          Compare
        </button>
      </form>
      <Controls path="compare" search={search} />
      <div className="compare-grid">
        {data.comparisons.map((item, index) =>
          item ? (
            <section
              key={index === 0 ? "first" : "second"}
              className="topic-dataset"
            >
              <h2>{item.dataset.name}</h2>
              <ViewMetrics compare={false} view={item} />
              {item.trend.length > 0 && (
                <Trend
                  grain={item.annual ? "year" : search.grain}
                  title={`${item.dataset.name} over time`}
                  unit={item.unit}
                  data={item.trend}
                  source={`${item.dataset.publisher}, ${item.observed} ${item.period}`}
                />
              )}
            </section>
          ) : (
            <EmptySource key={index === 0 ? "first" : "second"} />
          )
        )}
      </div>
      <div className="panel prose-panel">
        {aligned ? (
          <p>The selected dataset and reporting period match.</p>
        ) : (
          <p>
            Review dates, units and source coverage on each panel. A numeric
            difference requires the same measure and aligned observations.
          </p>
        )}
      </div>
    </>
  );
};
