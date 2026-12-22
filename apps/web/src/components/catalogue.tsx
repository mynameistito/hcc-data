import type { Entry, Search } from "../model.ts";
import { dateLabel, number } from "../model.ts";
import { label } from "../topics.ts";
import { DownloadLinks, SourceLink, Status } from "./shared.tsx";

const filterValues = (values: (string | null | undefined)[]) =>
  [
    ...new Set(values.filter((value): value is string => Boolean(value))),
  ].toSorted();

const sourceDate = ({ dataset, release }: Entry) => {
  if (release) {
    return `Released ${dateLabel(release.updatedAt)}`;
  }

  const checked = dataset.lastAttempt;

  return checked === null || checked === undefined
    ? "No public release"
    : `Checked ${dateLabel(checked)}`;
};

export const Catalogue = ({
  entries,
  search,
  path,
}: {
  entries: Entry[];
  search: Search;
  path: string;
}) => {
  const term = search.q.toLowerCase().trim();

  const filtered = entries.filter(({ dataset, release }) => {
    if (path === "downloads" && !(release && dataset.permissions.export)) {
      return false;
    }

    const searchable =
      `${dataset.name} ${dataset.description} ${dataset.id} ${dataset.category}`.toLowerCase();

    const facets = [
      [search.category, dataset.category],
      [search.publisher, dataset.publisher],
      [search.licence, dataset.licence],
      [search.geo, dataset.geography],
      [search.status, dataset.status],
    ];

    return (
      searchable.includes(term) &&
      facets.every(([filter, value]) => filter === "" || value === filter)
    );
  });

  const open = filtered.filter((item) => item.release).length;

  return (
    <>
      {path !== "downloads" && (
        <form
          className="controls catalogue-controls"
          method="get"
          action={`/${path}`}
        >
          <label className="search-field">
            Search
            <input
              name="q"
              type="search"
              placeholder="Search datasets"
              defaultValue={search.q}
            />
          </label>
          <Filter
            name="category"
            title="Topic"
            active={search.category}
            values={filterValues(entries.map((item) => item.dataset.category))}
          />
          <Filter
            name="publisher"
            title="Publisher"
            active={search.publisher}
            values={filterValues(entries.map((item) => item.dataset.publisher))}
          />
          <Filter
            name="licence"
            title="Licence"
            active={search.licence}
            values={filterValues(entries.map((item) => item.dataset.licence))}
          />
          <Filter
            name="geo"
            title="Geography"
            active={search.geo}
            values={filterValues(entries.map((item) => item.dataset.geography))}
          />
          <Filter
            name="status"
            title="Status"
            active={search.status}
            values={filterValues(entries.map((item) => item.dataset.status))}
          />
          <button className="button primary" type="submit">
            Filter
          </button>
        </form>
      )}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              {number.format(filtered.length)}{" "}
              {path === "downloads" ? "downloadable datasets" : "datasets"}
            </h2>
            <p>{number.format(open)} with approved web releases</p>
          </div>
        </div>
        {filtered.length === 0 && (
          <div className="empty">
            <h3>No matching datasets</h3>
            <p>Change or clear the current filters.</p>
            <a className="button" href={`/${path}`}>
              Clear filters
            </a>
          </div>
        )}
        <ul className="catalogue-list">
          {filtered.map((item) => (
            <li key={item.dataset.id}>
              <div>
                <a
                  className="dataset-link"
                  href={`/datasets/${item.dataset.id}`}
                >
                  {item.dataset.name}
                </a>
                <p>{item.dataset.description}</p>
                <small>
                  {item.dataset.publisher}, {label(item.dataset.category)}
                  {item.dataset.licence === null
                    ? ""
                    : `, ${item.dataset.licence}`}
                </small>
              </div>
              <div className="catalogue-meta">
                <Status
                  released={Boolean(item.release)}
                  state={item.dataset.status}
                />
                {path === "downloads" && <DownloadLinks id={item.dataset.id} />}
                {(path === "sources" || path === "status") && (
                  <>
                    <SourceLink href={item.dataset.sourceUrl} />
                    <small>{sourceDate(item)}</small>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
};

const Filter = ({
  name,
  title,
  active,
  values,
}: {
  name: string;
  title: string;
  active: string;
  values: string[];
}) => (
  <label>
    {title}
    <select name={name} defaultValue={active}>
      <option value="">Any</option>
      {values.map((value) => (
        <option key={value} value={value}>
          {label(value)}
        </option>
      ))}
    </select>
  </label>
);
