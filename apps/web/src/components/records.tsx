import { useInfiniteQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { defaultRangeExtractor } from "@tanstack/react-virtual";
import { Predicate } from "effect";
import { ArrowDownWideNarrow } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import type { Cell, Row } from "../../../../packages/core/types.ts";
import { recordsSchema } from "../../../../packages/sdk/schema.ts";
import { exclusiveEnd, number } from "../model.ts";
import type { View } from "../model.ts";
import { label } from "../topics.ts";

const features = tableFeatures({});
const builder = createColumnHelper<typeof features, Row>();
const EMPTY_ROWS: Row[] = [];
const rowHeight = 41;
const viewportHeight = 375;

const display = (value: Cell | undefined) => {
  if (Predicate.isNumber(value)) {
    return number.format(value);
  }

  return value === null || value === undefined ? "—" : String(value);
};

const compare = (left: Cell | undefined, right: Cell | undefined) =>
  Predicate.isNumber(left) && Predicate.isNumber(right)
    ? left - right
    : display(left).localeCompare(display(right), "en-NZ");

const sortingDirection = (
  column: string,
  sort: { field: string; descending: boolean }
) => {
  if (sort.field !== column) {
    return "none";
  }

  return sort.descending ? "descending" : "ascending";
};

export const Records = ({ view }: { view: View }) => {
  const [query, setQuery] = useState("");
  const [hide, setHide] = useState<Set<string>>(() => new Set());
  const [sort, setSort] = useState({ field: "", descending: false });
  const [more, setMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const { dataset } = view;
  const useApi = dataset.permissions.api && view.count > view.preview.length;

  const records = useInfiniteQuery({
    queryKey: [
      "dataset-records",
      dataset.id,
      view.release?.version,
      view.start,
      view.end,
    ],
    enabled: more && useApi,
    initialPageParam: "",
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: "100" });

      if (pageParam) {
        params.set("cursor", pageParam);
      }

      if (view.start) {
        params.set("startDate", view.start);
      }

      if (view.end) {
        params.set("endDate", exclusiveEnd(view.end));
      }

      const response = await fetch(
        `/api/v1/datasets/${dataset.id}/records?${params}`,
        { signal }
      );

      if (!response.ok) {
        throw new Error("Unable to load the requested records.");
      }

      const payload: unknown = await response.json();

      return recordsSchema.parse(payload);
    },
    getNextPageParam: (page) => page.meta.nextCursor ?? undefined,
  });

  const columns = useMemo(() => {
    const hidden = hide;

    return dataset.fields.flatMap((field) =>
      hidden.has(field)
        ? []
        : [
            builder.display({
              id: field,
              header: label(field),
              cell: (cell) => display(cell.row.original[field]),
            }),
          ]
    );
  }, [dataset.fields, hide]);

  const data = useMemo(() => {
    const loaded =
      more && records.data
        ? records.data.pages.flatMap((page) => page.data)
        : view.preview;

    const filtered = loaded.filter((row) =>
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(query.toLowerCase())
      )
    );

    if (!sort.field) {
      return filtered;
    }

    return filtered.toSorted(
      (a, b) =>
        compare(a[sort.field], b[sort.field]) * (sort.descending ? -1 : 1)
    );
  }, [more, query, records.data, sort, view.preview]);

  const table = useTable({
    data: data.length ? data : EMPTY_ROWS,
    columns,
    features,
  });

  const { rows } = table.getRowModel();

  const startIndex = Math.min(Math.floor(offset / rowHeight), rows.length);
  const endIndex = Math.ceil((offset + viewportHeight) / rowHeight);

  const indices = defaultRangeExtractor({
    startIndex,
    endIndex,
    overscan: 8,
    count: rows.length,
  });

  const before = (indices[0] ?? 0) * rowHeight;

  const after =
    Math.max(0, rows.length - (indices.at(-1) ?? 0) - 1) * rowHeight;

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Published records</h2>
          <p>
            {number.format(rows.length)} displayed of{" "}
            {number.format(view.count)} selected records
          </p>
        </div>
        <div className="actions">
          <input
            aria-label="Search loaded rows"
            placeholder="Search loaded rows"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              scroll.current?.scrollTo({ top: 0 });
            }}
          />
          <details className="columns">
            <summary>Columns</summary>
            <div>
              {dataset.fields.map((field) => (
                <label key={field}>
                  <input
                    type="checkbox"
                    disabled={
                      !hide.has(field) && dataset.fields.length - hide.size < 2
                    }
                    checked={!hide.has(field)}
                    onChange={() => {
                      setHide(
                        hide.has(field)
                          ? new Set(
                              [...hide].filter((value) => value !== field)
                            )
                          : new Set([...hide, field])
                      );
                    }}
                  />
                  {label(field)}
                </label>
              ))}
            </div>
          </details>
        </div>
      </div>
      <div
        className="scroll-table"
        ref={scroll}
        onScroll={(event) => {
          setOffset(event.currentTarget.scrollTop);
        }}
      >
        <table>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    aria-label={label(header.column.id)}
                    aria-sort={sortingDirection(header.column.id, sort)}
                  >
                    <button
                      className="table-sort"
                      aria-label={`Sort by ${label(header.column.id)}`}
                      type="button"
                      onClick={() => {
                        setSort({
                          field: header.column.id,
                          descending:
                            sort.field === header.column.id && !sort.descending,
                        });
                      }}
                    >
                      <table.FlexRender header={header} />
                      <ArrowDownWideNarrow size={13} />
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length}>No matching loaded records.</td>
              </tr>
            )}
            {before > 0 && (
              <tr aria-hidden="true">
                <td
                  className="spacer-cell"
                  aria-label="Virtual scrolling spacer"
                  colSpan={columns.length}
                  style={{ height: before }}
                />
              </tr>
            )}
            {indices.map((index) => {
              const row = rows[index];

              return (
                row && (
                  <tr key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <td key={cell.id} aria-label={label(cell.column.id)}>
                        <table.FlexRender cell={cell} />
                      </td>
                    ))}
                  </tr>
                )
              );
            })}
            {after > 0 && (
              <tr aria-hidden="true">
                <td
                  className="spacer-cell"
                  aria-label="Virtual scrolling spacer"
                  colSpan={columns.length}
                  style={{
                    height: after,
                  }}
                />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {useApi && (
        <div className="table-footer">
          {!more && (
            <button
              className="button small"
              type="button"
              onClick={() => {
                setMore(true);
              }}
            >
              Browse paged records
            </button>
          )}
          {more && (records.hasNextPage || records.isFetchingNextPage) && (
            <button
              className="button small"
              type="button"
              disabled={records.isFetchingNextPage}
              onClick={() => {
                void records.fetchNextPage();
              }}
            >
              Load next 100 records
            </button>
          )}
          {more && records.isPending && <output>Loading record pages…</output>}
          {records.isError && (
            <p role="alert">
              Records could not be loaded.{" "}
              <button
                className="button small"
                type="button"
                onClick={() => {
                  void records.refetch();
                }}
              >
                Retry
              </button>
            </p>
          )}
        </div>
      )}
    </section>
  );
};
