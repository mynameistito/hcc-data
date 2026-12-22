import type { Change, Insights } from "../insights.ts";
import { number } from "../model.ts";
import type { Point } from "../model.ts";

const signedPercent = new Intl.NumberFormat("en-NZ", {
  style: "percent",
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
});

const percent = new Intl.NumberFormat("en-NZ", {
  style: "percent",
  maximumFractionDigits: 0,
});

const rate = new Intl.NumberFormat("en-NZ", { maximumFractionDigits: 0 });

const relative = ({ before, after }: Change) => after / before - 1;

const ChangeTable = ({
  caption,
  from,
  to,
  rows,
}: {
  caption: string;
  from: string;
  to: string;
  rows: Change[];
}) => (
  <table className="changes">
    <caption>{caption}</caption>
    <thead>
      <tr>
        <th scope="col">
          <span className="sr-only">Measure</span>
        </th>
        <th scope="col">{from}</th>
        <th scope="col">{to}</th>
        <th scope="col">Change</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((row) => (
        <tr key={row.name}>
          <th scope="row">{row.name}</th>
          <td>{number.format(row.before)}</td>
          <td>{number.format(row.after)}</td>
          <td>
            <strong>{signedPercent.format(relative(row))}</strong>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

const perHome = (people: number, homes: number) => (people / homes).toFixed(2);

const Growth = ({ growth }: { growth: NonNullable<Insights["growth"]> }) => {
  const [people, homes] = growth.rows;

  if (!(people && homes)) {
    return null;
  }

  const homesLed = relative(homes) > relative(people);

  return (
    <section className="insight growth">
      <div>
        <h2>
          {homesLed
            ? "Homes grew faster than people"
            : "People grew faster than homes"}
        </h2>
        <p>
          Hamilton went from {perHome(people.before, homes.before)} people per
          occupied home in {growth.from} to {perHome(people.after, homes.after)}{" "}
          in {growth.to}. Unoccupied homes include those whose residents were
          away on census night.
        </p>
        <a href="/housing">See housing data</a>
      </div>
      <ChangeTable
        caption="Census counts for Hamilton City"
        from={growth.from}
        rows={growth.rows}
        to={growth.to}
      />
    </section>
  );
};

const TrafficShift = ({
  traffic,
}: {
  traffic: NonNullable<Insights["traffic"]>;
}) => {
  const { from, to, busier, quieter } = traffic;
  const [top] = busier;

  return (
    <section className="insight">
      <h2>
        {top
          ? `${top.name} took on the most extra traffic`
          : "Where traffic changed"}
      </h2>
      <p>
        At {number.format(traffic.sites)} places counted in both {from} and {to}
        , the typical change was {signedPercent.format(traffic.typical)}. The
        population grew {percent.format(traffic.population)} over the same
        years. Figures are estimated vehicles on an average day, at the site on
        each road that changed most.
      </p>
      <div className="insight-pair">
        <ChangeTable caption="Got busier" from={from} rows={busier} to={to} />
        <ChangeTable caption="Got quieter" from={from} rows={quieter} to={to} />
      </div>
      <a href="/datasets/traffic-counts">See every traffic count</a>
    </section>
  );
};

const chartWidth = 1200;
const chartHeight = 300;

const RateColumns = ({ data }: { data: Point[] }) => {
  const max = Math.max(...data.map(({ value }) => value));
  const step = chartWidth / data.length;
  const [first] = data;
  const last = data.at(-1);

  if (!(first && last)) {
    return null;
  }

  const values = data
    .map(({ period, value }) => `${period}: ${rate.format(value)}`)
    .join(", ");

  return (
    <figure className="dog-years">
      <svg
        aria-label={`Impoundings per 100 registered dogs, ${first.period} to ${last.period}. ${values}.`}
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
      >
        {data.map(({ period, value }, index) => {
          const height = (chartHeight * value) / max;

          return (
            <rect
              className={period === last.period ? "latest" : undefined}
              height={height}
              key={period}
              width={step * 0.78}
              x={index * step}
              y={chartHeight - height}
            >
              <title>{`${period}: ${rate.format(value)} per 100 dogs`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption>
        <span>
          {first.period}: {rate.format(first.value)} per 100 dogs
        </span>
        <span>
          {last.period}: {rate.format(last.value)} per 100 dogs
        </span>
      </figcaption>
    </figure>
  );
};

const DogRates = ({ dogs }: { dogs: NonNullable<Insights["dogs"]> }) => {
  const [first] = dogs.impounded;
  const last = dogs.impounded.at(-1);
  const [firstComplaints] = dogs.complaints;
  const lastComplaints = dogs.complaints.at(-1);

  if (!(first && last)) {
    return null;
  }

  const change = last.value / first.value - 1;

  return (
    <section className="dogs">
      <div className="dogs-copy">
        <h2>
          Dog impoundings are {change < 0 ? "down" : "up"}{" "}
          {percent.format(Math.abs(change))} since {first.period}
        </h2>
        <p>
          That is measured per 100 registered dogs, so it allows for the growing
          number of dogs.
          {firstComplaints &&
            lastComplaints &&
            ` Complaints went from ${rate.format(firstComplaints.value)} to ${rate.format(lastComplaints.value)} per 100 dogs.`}{" "}
          One dog can be impounded more than once.
        </p>
        <a href="/datasets/dog-impoundings">See impounding records</a>
      </div>
      <RateColumns data={dogs.impounded} />
    </section>
  );
};

export const TopicInsights = ({
  insights: { growth, traffic, dogs },
}: {
  insights: Insights;
}) => (
  <>
    {growth && <Growth growth={growth} />}
    {traffic && <TrafficShift traffic={traffic} />}
    {dogs && <DogRates dogs={dogs} />}
  </>
);
