import { useState } from "react";

import type { PageData } from "../data.functions.ts";
import { dateLabel, number } from "../model.ts";
import type { Entry, Search } from "../model.ts";
import type { CityStories } from "../stories.ts";
import { topicFor } from "../topics.ts";
import { Trend } from "./charts.tsx";
import { CityMap } from "./city-map.tsx";
import { TopicInsights } from "./insights.tsx";
import { Controls } from "./shared.tsx";

const percent = new Intl.NumberFormat("en-NZ", {
  style: "percent",
  maximumFractionDigits: 0,
});

const moreTopics = [
  "population",
  "housing",
  "economy",
  "micromobility",
  "facilities",
  "environment",
  "planning",
  "infrastructure",
].flatMap((path) => {
  const topic = topicFor(path);

  return topic ? [{ path, title: topic.title }] : [];
});

const weekday = new Intl.DateTimeFormat("en-NZ", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Pacific/Auckland",
});

const dayName = (date: string) => weekday.format(new Date(date));

const BinChanges = ({ bins }: { bins: CityStories["bins"] }) => {
  const [next] = bins;

  if (!next) {
    return null;
  }

  return (
    <aside className="bins" aria-label="Kerbside collection changes">
      <h2>Bin days are changing for the holidays</h2>
      <ul>
        {bins.map(({ usual, replacement }) => (
          <li key={usual}>
            {dayName(usual)} moves to <strong>{dayName(replacement)}</strong>
          </li>
        ))}
      </ul>
      <p>
        Put bins out by 7 am. <a href={next.source}>Read the council notice</a>{" "}
        or <a href="/waste/collection">check your bin day</a>.
      </p>
    </aside>
  );
};

type Suburb = CityStories["suburbs"][number];

const kilometres = new Intl.NumberFormat("en-NZ", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const suburbOrders = {
  name: {
    title: "A to Z",
    compare: (a: Suburb, b: Suburb) => a.name.localeCompare(b.name, "en-NZ"),
  },
  playground: {
    title: "Fewest playgrounds",
    compare: (a: Suburb, b: Suburb) =>
      a.playgrounds - b.playgrounds ||
      b.nearestPlayground - a.nearestPlayground,
  },
  reserve: {
    title: "Least reserve land",
    compare: (a: Suburb, b: Suburb) => a.reserveShare - b.reserveShare,
  },
};

const playgroundNote = ({ playgrounds, nearestPlayground }: Suburb) => {
  if (playgrounds === 0) {
    return `No playground, nearest ${kilometres.format(nearestPlayground)} km`;
  }

  return playgrounds === 1 ? "1 playground" : `${playgrounds} playgrounds`;
};

const Suburbs = ({ suburbs }: Pick<CityStories, "suburbs">) => {
  const [order, setOrder] = useState<keyof typeof suburbOrders>("playground");
  const without = suburbs.filter(({ playgrounds }) => playgrounds === 0).length;

  return (
    <section className="suburbs">
      <h2>{without} suburbs have no playground</h2>
      <p>
        That was in the council’s July 2022 list. Some are mostly industrial or
        still being built. Distances run in a straight line from the middle of
        the suburb. Reserve land is a share of the area inside the city.
      </p>
      <label>
        Sort suburbs
        <select
          value={order}
          onChange={(event) => {
            const { value } = event.currentTarget;

            if (value === "name" || value === "reserve") {
              setOrder(value);
            } else {
              setOrder("playground");
            }
          }}
        >
          {Object.entries(suburbOrders).map(([id, { title }]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <ol>
        {suburbs.toSorted(suburbOrders[order].compare).map((suburb) => (
          <li key={suburb.slug}>
            <a href={`/suburbs/${suburb.slug}`}>{suburb.name}</a>
            <span>{playgroundNote(suburb)}</span>
            <span>{percent.format(suburb.reserveShare)} reserve land</span>
          </li>
        ))}
      </ol>
    </section>
  );
};

const PeriodExplorer = ({
  data,
  search,
}: {
  data: PageData;
  search: Search;
}) => {
  const series = data.listed.filter(
    (item) =>
      item.release !== null && item.trend.length > 0 && item.unit !== "records"
  );

  // The longest record says more than a sampled week.
  const [longest] = series.toSorted((a, b) => b.observed - a.observed);

  const [selected, setSelected] = useState(
    search.dataset || (longest?.dataset.id ?? "")
  );

  const current =
    series.find((item) => item.dataset.id === selected) ?? longest;

  const share = new URLSearchParams({
    dataset: selected,
    range: search.range,
    grain: search.grain,
    start: search.start,
    end: search.end,
  });

  return (
    <section className="periods">
      <h2>Chart a dataset</h2>
      <p>
        Some sources cover decades and others only sampled weeks, so check the
        dates before comparing.
      </p>
      <Controls path="" search={search} />
      <div className="periods-chart">
        {current ? (
          <>
            <div className="actions">
              <label htmlFor="activity-series">Chart</label>
              <select
                id="activity-series"
                value={current.dataset.id}
                onChange={(event) => {
                  setSelected(event.target.value);
                }}
              >
                {series.map((item) => (
                  <option key={item.dataset.id} value={item.dataset.id}>
                    {item.dataset.name}
                  </option>
                ))}
              </select>
              <a className="text-link" href={`/?${share}`}>
                Link to this chart
              </a>
            </div>
            <Trend
              compact
              deferUntilVisible
              key={current.dataset.id}
              title={current.dataset.name}
              unit={current.unit}
              data={current.trend}
              grain={current.annual ? "year" : search.grain}
              source={`${current.dataset.publisher}, ${current.observed} ${current.period}`}
            />
          </>
        ) : (
          <div className="empty">
            <h3>No time series in this selection</h3>
            <p>Choose the full release to see every recorded date.</p>
          </div>
        )}
      </div>
    </section>
  );
};

const MoreTopics = () => (
  <section className="more-topics">
    <h2>More about the city</h2>
    <ul>
      {moreTopics.map(({ path, title }) => (
        <li key={path}>
          <a href={`/${path}`}>{title}</a>
        </li>
      ))}
    </ul>
  </section>
);

const TakeTheData = ({ entries }: { entries: Entry[] }) => {
  const released = entries.filter((entry) => entry.release);

  const [latest] = released
    .flatMap(({ release }) => (release ? [release.updatedAt] : []))
    .toSorted((a, b) => b.localeCompare(a));

  return (
    <section className="take">
      <h2>Take the data with you</h2>
      <p>
        {number.format(released.length)} datasets have published records. The
        latest release was on {dateLabel(latest)}.
      </p>
      <dl>
        <div>
          <dt>
            <a href="/downloads">Download files</a>
          </dt>
          <dd>Complete datasets as CSV or JSON.</dd>
        </div>
        <div>
          <dt>
            <a href="/developers">Use the API</a>
          </dt>
          <dd>REST, TypeScript, a command line tool and MCP.</dd>
        </div>
        <div>
          <dt>
            <a href="/status">Check the sources</a>
          </dt>
          <dd>Who published each dataset, and when.</dd>
        </div>
      </dl>
    </section>
  );
};

export const Home = ({
  data,
  entries,
  search,
}: {
  data: PageData;
  entries: Entry[];
  search: Search;
}) => {
  const { stories } = data;

  return (
    <div className="home">
      {stories && (
        <>
          <CityMap stories={stories} />
          <BinChanges bins={stories.bins} />
        </>
      )}
      <TopicInsights insights={data.insights} />
      {stories && <Suburbs suburbs={stories.suburbs} />}
      <PeriodExplorer data={data} search={search} />
      <MoreTopics />
      <TakeTheData entries={entries} />
    </div>
  );
};
