import { useForm } from "@tanstack/react-form";
import { ExternalLink } from "lucide-react";

import { grains, ranges } from "../model.ts";
import type { Search } from "../model.ts";

const noGroups: string[] = [];

export const Controls = ({
  path,
  search,
  dates = true,
  groups = noGroups,
}: {
  path: string;
  search: Search;
  dates?: boolean;
  groups?: string[];
}) => {
  const form = useForm({
    defaultValues: {
      start: search.start,
      end: search.end,
      range: search.range,
      grain: search.grain,
      group: search.group,
    },
    onSubmit: ({ value }) => {
      const params = new URLSearchParams(globalThis.location.search);

      for (const [key, item] of Object.entries(value)) {
        if (item) {
          params.set(key, item);
        } else {
          params.delete(key);
        }
      }

      globalThis.location.assign(`/${path}?${params.toString()}`);
    },
  });

  return (
    <form
      className="controls"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {dates && (
        <>
          <form.Field name="range">
            {(field) => (
              <label>
                Reporting period
                <select
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                >
                  {Object.entries(ranges).map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.range}>
            {(range) =>
              range === "custom" && (
                <>
                  <form.Field name="start">
                    {(field) => (
                      <label>
                        From
                        <input
                          type="date"
                          required
                          value={field.state.value}
                          onChange={(event) => {
                            field.handleChange(event.target.value);
                          }}
                        />
                      </label>
                    )}
                  </form.Field>
                  <form.Field name="end">
                    {(field) => (
                      <label>
                        To
                        <input
                          type="date"
                          required
                          value={field.state.value}
                          onChange={(event) => {
                            field.handleChange(event.target.value);
                          }}
                        />
                      </label>
                    )}
                  </form.Field>
                </>
              )
            }
          </form.Subscribe>
        </>
      )}
      {dates && (
        <form.Field name="grain">
          {(field) => (
            <label>
              Granularity
              <select
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                }}
              >
                {Object.entries(grains).map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </form.Field>
      )}
      {groups.length > 0 && (
        <form.Field name="group">
          {(field) => (
            <label>
              Group by
              <select
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                }}
              >
                <option value="">Default</option>
                {groups.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
          )}
        </form.Field>
      )}
      <form.Subscribe selector={(state) => state.values}>
        {(values) => {
          const invalid =
            values.range === "custom" &&
            Boolean(values.start && values.end && values.start > values.end);

          return (
            <>
              <button
                className="button primary"
                type="submit"
                disabled={invalid}
              >
                Apply
              </button>
              {invalid && (
                <small role="alert">
                  The end date must follow the start date.
                </small>
              )}
            </>
          );
        }}
      </form.Subscribe>
    </form>
  );
};

export const Status = ({
  released,
  state,
}: {
  released: boolean;
  state: string;
}) => {
  const label =
    released && state !== "historical" && state !== "degraded"
      ? "Released"
      : state;

  return (
    <span className={released ? "status-tag released" : "status-tag"}>
      {label}
    </span>
  );
};

export const SourceLink = ({
  href,
  label = "Publisher source",
}: {
  href: string;
  label?: string;
}) => {
  if (!/^https?:\/\//iu.test(href)) {
    return null;
  }

  return (
    <a className="source-link" href={href} target="_blank" rel="noreferrer">
      {label}
      <ExternalLink size={13} />
    </a>
  );
};

export const DownloadLinks = ({ id }: { id: string }) => (
  <div className="actions">
    <a
      className="button small"
      href={`/api/v1/datasets/${id}/downloads?format=csv`}
    >
      CSV
    </a>
    <a
      className="button small"
      href={`/api/v1/datasets/${id}/downloads?format=json`}
    >
      JSON
    </a>
  </div>
);
