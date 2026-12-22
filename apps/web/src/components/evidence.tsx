import { Download, ExternalLink, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";

import { searchEvidence } from "../../../../packages/evidence/documents.ts";
import type { ConfirmedCollection } from "../../../../packages/evidence/waste.ts";
import {
  binsByWeek,
  createKerbsideCalendar,
  findKerbsideHolidayChange,
  wasteLinks,
  wasteSnapshot,
} from "../../../../packages/evidence/waste.ts";
import { dateLabel } from "../model.ts";

import "./evidence.css";

const subjects = [
  "council",
  "housing",
  "economy",
  "environment",
  "waste",
] as const;

type Subject = (typeof subjects)[number];

const councilQueries = new Map([
  ["spending", "spending"],
  ["procurement", "procurement"],
  ["attendance", "attendance"],
  ["remuneration", "remuneration"],
  ["decisions", "decisions"],
  ["official-information", "official information"],
]);

const documentKinds = {
  index: "Source page",
  lookup: "Lookup",
  notice: "Notice",
  plan: "Plan",
  report: "Report",
};

const ReviewedDocuments = ({
  subject,
  initialQuery,
}: {
  subject: Subject;
  initialQuery: string;
}) => {
  const titleId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState("");

  const kinds = [
    ...new Set(searchEvidence("", subject).map((item) => item.kind)),
  ];

  const documents = searchEvidence(query, subject).filter(
    (item) => !kind || item.kind === kind
  );

  return (
    <section
      aria-labelledby={titleId}
      className="panel prose-panel evidence-index"
    >
      <h2 id={titleId}>Reviewed documents and sources</h2>
      <div className="controls catalogue-controls">
        <label>
          Search reviewed documents
          <input
            ref={searchInput}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
            }}
          />
        </label>
        {kinds.length > 1 && (
          <label>
            Document type
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.currentTarget.value);
              }}
            >
              <option value="">All types</option>
              {kinds.map((value) => (
                <option key={value} value={value}>
                  {documentKinds[value]}
                </option>
              ))}
            </select>
          </label>
        )}
        {(query || kind) && (
          <button
            className="button"
            type="button"
            onClick={() => {
              searchInput.current?.focus();
              setQuery("");
              setKind("");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <output className="evidence-message">
        {documents.length === 0
          ? "No matching documents. Try another search or clear the filters."
          : `${documents.length} ${documents.length === 1 ? "source" : "sources"} found`}
      </output>
      {documents.length > 0 && (
        <ul className="evidence-documents">
          {documents.map((item) => (
            <li key={item.id}>
              <h3>
                <a className="dataset-link" href={item.sourceUrl}>
                  {item.name}
                </a>
              </h3>
              <p>{item.description}</p>
              <dl className="provenance evidence-provenance">
                <div>
                  <dt>Publisher</dt>
                  <dd>{item.publisher}</dd>
                </div>
                <div>
                  <dt>Geography</dt>
                  <dd>{item.geography}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{documentKinds[item.kind]}</dd>
                </div>
                {item.period !== null && (
                  <div>
                    <dt>Reporting period</dt>
                    <dd>{item.period}</dd>
                  </div>
                )}
                {item.publishedOn !== null && (
                  <div>
                    <dt>Published</dt>
                    <dd>
                      <time dateTime={item.publishedOn}>
                        {dateLabel(item.publishedOn)}
                      </time>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Reviewed</dt>
                  <dd>
                    <time dateTime={item.reviewedOn}>
                      {dateLabel(item.reviewedOn)}
                    </time>
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

type CalendarRow = Omit<ConfirmedCollection, "week"> & {
  id: number;
  week: ConfirmedCollection["week"] | "";
};

const weekLabels = { red: "Red week", yellow: "Yellow week" } as const;

const CalendarDownload = () => {
  const titleId = useId();
  const instructionsId = useId();
  const nextId = useRef(1);
  const focusRow = useRef<number | null>(null);

  const [rows, setRows] = useState<CalendarRow[]>([
    { id: 0, date: "", week: "" },
  ]);

  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");

  const updateRows = (updated: CalendarRow[]) => {
    setRows(updated);
    setConfirmed(false);
    setMessage("");
  };

  const updateRow = (row: CalendarRow) => {
    updateRows(rows.map((current) => (current.id === row.id ? row : current)));
  };

  const download = () => {
    const collections = rows.flatMap(({ date, week }) =>
      date && week ? [{ date, week }] : []
    );

    if (!confirmed || collections.length !== rows.length) {
      setMessage("Enter and confirm a date and bin week for every collection.");

      return;
    }

    try {
      const calendar = createKerbsideCalendar(collections);

      const url = URL.createObjectURL(
        new Blob([calendar], { type: "text/calendar;charset=utf-8" })
      );

      const link = document.createElement("a");
      link.href = url;
      link.download = "hamilton-bin-collections.ics";
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      link.click();
      setMessage("Calendar download started.");
    } catch {
      setMessage("Check that each date is valid and has only one bin week.");
    }
  };

  return (
    <section aria-labelledby={titleId} className="panel prose-panel">
      <div>
        <h2 id={titleId}>Download a bin collection calendar</h2>
        <p id={instructionsId}>
          Enter the dates and bin weeks shown by your lookup, including any
          holiday changes. Your browser creates an all-day calendar file from
          these entries without sending them to HCC-Data.
        </p>
      </div>
      <form
        aria-describedby={instructionsId}
        aria-labelledby={titleId}
        className="evidence-calendar"
        onSubmit={(event) => {
          event.preventDefault();
          download();
        }}
      >
        {rows.map((row, index) => (
          <fieldset className="controls evidence-collection" key={row.id}>
            <legend>Collection {index + 1}</legend>
            <label>
              Collection date
              <input
                ref={(input) => {
                  if (input && focusRow.current === row.id) {
                    focusRow.current = null;
                    input.focus();
                  }
                }}
                type="date"
                required
                value={row.date}
                onChange={(event) => {
                  updateRow({ ...row, date: event.currentTarget.value });
                }}
              />
            </label>
            <label>
              Bin week
              <select
                required
                value={row.week}
                onChange={(event) => {
                  const { value } = event.currentTarget;
                  updateRow({
                    ...row,
                    week: value === "red" || value === "yellow" ? value : "",
                  });
                }}
              >
                <option value="">Choose a bin week</option>
                <option value="red">{weekLabels.red}</option>
                <option value="yellow">{weekLabels.yellow}</option>
              </select>
            </label>
            {rows.length > 1 && (
              <button
                aria-label={`Remove collection ${index + 1}`}
                className="button"
                type="button"
                onClick={() => {
                  focusRow.current =
                    (rows[index + 1] ?? rows[index - 1])?.id ?? null;
                  updateRows(rows.filter(({ id }) => id !== row.id));
                }}
              >
                Remove
              </button>
            )}
          </fieldset>
        ))}
        <div>
          <button
            className="button"
            type="button"
            onClick={() => {
              const id = nextId.current;
              nextId.current += 1;
              focusRow.current = id;
              updateRows([...rows, { id, date: "", week: "" }]);
            }}
          >
            <Plus aria-hidden="true" size={16} /> Add another collection
          </button>
        </div>
        <label className="evidence-confirmation">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(event) => {
              setConfirmed(event.currentTarget.checked);
              setMessage("");
            }}
          />
          I confirmed these dates and bin weeks with my collection lookup.
        </label>
        <div>
          <button className="button primary" type="submit">
            <Download aria-hidden="true" size={16} /> Download calendar (.ics)
          </button>
        </div>
        <output className="evidence-message">{message}</output>
      </form>
    </section>
  );
};

const holidayChanges = wasteSnapshot.release.rows.flatMap(({ date }) => {
  const change =
    date === undefined ? undefined : findKerbsideHolidayChange(date);

  return change ? [change] : [];
});

const WasteCollection = () => (
  <>
    <section className="panel prose-panel">
      <div>
        <h2>Find your collection day</h2>
        <p>
          Check property eligibility, dates and bin weeks with an address
          lookup.
        </p>
      </div>
      <div className="actions">
        <a className="button primary" href={wasteLinks.councilLookup}>
          Council bin day lookup <ExternalLink aria-hidden="true" size={15} />
        </a>
        <a className="button" href={wasteLinks.binDay}>
          Hamilton Bin Day <ExternalLink aria-hidden="true" size={15} />
        </a>
        <a className="button" href={wasteLinks.binSorter}>
          Council bin sorter <ExternalLink aria-hidden="true" size={15} />
        </a>
      </div>
      <p>
        Hamilton Bin Day is an independent lookup. Enter your address on the
        lookup site you choose.
      </p>
      <dl className="evidence-bin-weeks">
        <div>
          <dt>{weekLabels.red}</dt>
          <dd>{binsByWeek.red.join(", ")}</dd>
        </div>
        <div>
          <dt>{weekLabels.yellow}</dt>
          <dd>{binsByWeek.yellow.join(", ")}</dd>
        </div>
      </dl>
    </section>
    <section className="panel prose-panel">
      <div>
        <h2>Christmas and New Year collection changes</h2>
        <p>
          For affected properties, put bins out by 7 am on the replacement day.
          Check your lookup for the dates that apply to your address.
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Usual date</th>
            <th scope="col">Replacement date</th>
          </tr>
        </thead>
        <tbody>
          {holidayChanges.map(({ date, collectionDate }) => (
            <tr key={date}>
              <td>
                <time dateTime={date}>{dateLabel(date)}</time>
              </td>
              <td>
                <time dateTime={collectionDate}>
                  {dateLabel(collectionDate)}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <a className="text-link" href={wasteSnapshot.dataset.sourceUrl}>
        Read the Council holiday notice{" "}
        <ExternalLink aria-hidden="true" size={15} />
      </a>
    </section>
    <CalendarDownload />
  </>
);

export const EvidencePanel = ({ path }: { path: string }) => {
  const [category, topic] = path.split("/");
  const subject = subjects.find((value) => value === category);

  if (!subject) {
    return null;
  }

  return (
    <>
      {subject === "waste" && <WasteCollection />}
      <ReviewedDocuments
        key={path}
        subject={subject}
        initialQuery={
          subject === "council" ? (councilQueries.get(topic ?? "") ?? "") : ""
        }
      />
    </>
  );
};
