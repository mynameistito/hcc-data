import type { EChartsOption } from "echarts";
import type { EChartsType } from "echarts/core";
import { Download } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import type { Point } from "../model.ts";
import { number } from "../model.ts";
import { useViewportActivation } from "./viewport.ts";

type ChartKind = "line" | "bar" | "area" | "rolling";

type ChartStatus = "loading" | "ready" | "unavailable";

const loadCharts = async () => await import("./echarts.ts");
const axisNumber = new Intl.NumberFormat("en-NZ", { notation: "compact" });
const reducedMotion = "(prefers-reduced-motion: reduce)";
const darkMode = "(prefers-color-scheme: dark)";

const calendarBounds = (period: string, grain: string) => {
  if (grain === "year") {
    return `${period}-01-01`;
  }

  if (grain === "month") {
    return `${period}-01`;
  }

  return period;
};

const advance = (cursor: Date, grain: string) => {
  if (grain === "year") {
    cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
  } else if (grain === "month") {
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  } else {
    cursor.setUTCDate(cursor.getUTCDate() + (grain === "week" ? 7 : 1));
  }
};

interface PeriodAxis {
  dates: string[];
  hasGaps: boolean;
}

const calendar = (data: Point[], grain: string): PeriodAxis => {
  const dates: string[] = [];
  let next = "";
  let gaps = 0;

  for (const { period } of data) {
    if (next !== "" && next < period) {
      gaps += 1;
      dates.push(`Gap ${gaps}`);
    }

    dates.push(period);

    const cursor = new Date(calendarBounds(period, grain));
    advance(cursor, grain);
    next = cursor.toISOString().slice(0, period.length);
  }

  return { dates, hasGaps: gaps > 0 };
};

const plotValues = (data: Point[], dates: string[], kind: ChartKind) => {
  const observed = new Map(data.map(({ period, value }) => [period, value]));
  const recent: number[] = [];

  return dates.map((period) => {
    const value = observed.get(period);

    if (value === undefined) {
      recent.length = 0;

      return null;
    }

    if (kind !== "rolling") {
      return value;
    }

    recent.push(value);

    if (recent.length > 3) {
      recent.shift();
    }

    return recent.reduce((sum, item) => sum + item, 0) / recent.length;
  });
};

const isGap = (value: string) => value.startsWith("Gap ");

const chartOption = (
  node: HTMLElement,
  periods: string[],
  values: (number | null)[],
  kind: ChartKind
): EChartsOption => {
  const styles = getComputedStyle(node);
  const teal = styles.getPropertyValue("--accent").trim() || "#0b5f6b";
  const muted = styles.getPropertyValue("--muted").trim() || "#52635c";
  const border = styles.getPropertyValue("--line").trim() || "#c8d2cd";
  const panel = styles.getPropertyValue("--panel").trim() || "#ffffff";
  const label = { color: muted, hideOverlap: true };

  const stride = Math.max(
    1,
    Math.ceil(periods.length / Math.max(2, Math.floor(node.clientWidth / 120)))
  );

  const keepDate = (index: number) =>
    (index % stride === 0 || index === periods.length - 1) &&
    ![periods[index - 1] ?? "", periods[index + 1] ?? ""].some(isGap);

  return {
    animation: !globalThis.matchMedia(reducedMotion).matches,
    color: [teal],
    textStyle: { fontFamily: "Overpass Variable, sans-serif" },
    grid: { left: 57, right: 23, top: 18, bottom: 34 },
    tooltip: {
      trigger: "axis",
      renderMode: "richText",
      valueFormatter: (value) => {
        if (value === null || value === undefined || value === "-") {
          return "Unavailable";
        }

        return number.format(Number(value));
      },
      textStyle: { color: muted },
      backgroundColor: panel,
      borderColor: border,
      confine: true,
    },
    xAxis: {
      type: "category",
      data: periods,
      boundaryGap: kind === "bar" || periods.length === 1,
      axisLine: { lineStyle: { color: border } },
      axisLabel: {
        ...label,
        interval: (index, value) => isGap(value) || keepDate(index),
        formatter: (value) => (isGap(value) ? "Gap" : value),
      },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      min: ({ min }) => Math.min(0, min),
      max: ({ max }) => (max < 0 ? 0 : undefined),
      axisLabel: {
        ...label,
        formatter: (value) => axisNumber.format(value),
      },
      splitLine: { lineStyle: { color: border } },
    },
    series:
      kind === "bar"
        ? [
            {
              type: "bar",
              data: values,
              barMaxWidth: 34,
            },
          ]
        : [
            {
              type: "line",
              data: values,
              lineStyle: { width: 2.6 },
              showSymbol: values.includes(null) || periods.length < 15,
              connectNulls: false,
              symbolSize: 6,
              areaStyle:
                kind === "area" ? { color: teal, opacity: 0.12 } : undefined,
            },
          ],
  };
};

const changeKind = (value: string): ChartKind => {
  switch (value) {
    case "bar":
    case "line":
    case "rolling": {
      return value;
    }

    default: {
      return "area";
    }
  }
};

const repaint = (
  instance: EChartsType,
  option: EChartsOption,
  onError: () => void
) => {
  try {
    instance.setOption(option, { notMerge: true });
  } catch {
    onError();
  }
};

const observeChart = (
  instance: EChartsType,
  node: HTMLElement,
  paint: () => void
) => {
  const resize = new ResizeObserver(() => {
    instance.resize();
    paint();
  });

  const theme = new MutationObserver(paint);
  const colourPreference = globalThis.matchMedia(darkMode);
  const motionPreference = globalThis.matchMedia(reducedMotion);
  resize.observe(node);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  colourPreference.addEventListener("change", paint);
  motionPreference.addEventListener("change", paint);

  return () => {
    resize.disconnect();
    theme.disconnect();
    colourPreference.removeEventListener("change", paint);
    motionPreference.removeEventListener("change", paint);
  };
};

export const Trend = ({
  title,
  unit,
  data,
  source,
  grain,
  compact = false,
  deferUntilVisible = false,
}: {
  title: string;
  unit: string;
  data: Point[];
  source: string;
  grain: string;
  compact?: boolean;
  deferUntilVisible?: boolean;
}) => {
  const root = useRef<HTMLDivElement>(null);

  const { ref: slot, active: inView } =
    useViewportActivation(deferUntilVisible);

  const chart = useRef<EChartsType | null>(null);
  const [status, setStatus] = useState<ChartStatus>("loading");
  const [exportError, setExportError] = useState(false);
  const [kind, setKind] = useState<ChartKind | null>(null);

  const validData = useMemo(
    () => data.filter((point) => Number.isFinite(point.value)),
    [data]
  );

  const { dates: periods, hasGaps } = useMemo(
    () => calendar(validData, grain),
    [validData, grain]
  );

  const defaultKind = hasGaps ? "bar" : "area";
  const displayKind = compact ? defaultKind : (kind ?? defaultKind);

  const values = useMemo(
    () => plotValues(validData, periods, displayKind),
    [validData, periods, displayKind]
  );

  const hasData = validData.length > 0;

  const paint = useEffectEvent((instance: EChartsType, node: HTMLElement) => {
    instance.setOption(chartOption(node, periods, values, displayKind), {
      notMerge: true,
    });
  });

  useEffect(() => {
    const node = root.current;
    let active = true;
    let instance: EChartsType | null = null;
    let stopObserving: (() => void) | undefined;

    const start = async () => {
      if (!(node && hasData && inView)) {
        return;
      }

      try {
        const { init } = await loadCharts();

        if (!active) {
          return;
        }

        const current = init(node);
        instance = current;
        chart.current = current;
        paint(current, node);
        stopObserving = observeChart(current, node, () => {
          try {
            paint(current, node);
            setStatus("ready");
          } catch {
            setStatus("unavailable");
          }
        });
        setStatus("ready");
      } catch {
        if (active) {
          instance?.dispose();

          instance = null;
          chart.current = null;
          setStatus("unavailable");
        }
      }
    };

    void start();

    return () => {
      active = false;
      stopObserving?.();
      instance?.dispose();
      chart.current = null;
    };
  }, [hasData, inView]);

  useEffect(() => {
    if (chart.current && root.current) {
      repaint(
        chart.current,
        chartOption(root.current, periods, values, displayKind),
        () => {
          setStatus("unavailable");
        }
      );
    }
  }, [displayKind, periods, values]);

  if (!hasData) {
    return (
      <section className="panel chart-panel">
        <div className="panel-head">
          <h2>{title}</h2>
        </div>
        <div className="empty">
          <p>No dated values are available for this selection.</p>
        </div>
      </section>
    );
  }

  const [firstObservation] = validData;
  const lastObservation = validData.at(-1);

  const axisCoverage =
    firstObservation && lastObservation
      ? [firstObservation.period, lastObservation.period].join(" – ")
      : "";

  const saveChart = () => {
    const instance = chart.current;
    const node = root.current;

    if (!(instance && node)) {
      return;
    }

    try {
      const backgroundColor =
        getComputedStyle(node).getPropertyValue("--panel").trim() || "#ffffff";

      const url = instance.getDataURL({
        backgroundColor,
        type: "png",
        pixelRatio: 2,
      });

      if (!url.startsWith("data:image/png")) {
        setExportError(true);

        return;
      }

      const link = document.createElement("a");
      link.download = "hcc-data-chart.png";
      link.href = url;
      link.click();
      setExportError(false);
    } catch {
      setExportError(true);
    }
  };

  return (
    <section className="panel chart-panel">
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          <p>
            {unit}, {axisCoverage}
          </p>
        </div>
        <div className="actions">
          {!compact && (
            <select
              aria-label="Chart type"
              value={displayKind}
              onChange={(event) => {
                setKind(changeKind(event.currentTarget.value));
              }}
            >
              <option value="area">Area</option>
              <option value="line">Line</option>
              <option value="bar">Bar</option>
              <option value="rolling">3-period average</option>
            </select>
          )}
          {status === "ready" && (
            <button
              className="icon-button"
              type="button"
              onClick={saveChart}
              aria-label="Download chart image"
            >
              <Download aria-hidden="true" size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="chart-slot" ref={slot}>
        {status === "loading" && (
          <output className="chart-loading">
            {inView ? "Loading chart…" : "Chart loads when in view."}
          </output>
        )}
        <div
          aria-hidden="true"
          className="canvas-chart"
          ref={root}
          style={{
            visibility: status === "ready" ? "visible" : "hidden",
          }}
        />
      </div>
      <div className="chart-notes">
        {status === "unavailable" && (
          <output>
            Chart unavailable. Open the chart data table to see the values.
          </output>
        )}
        {exportError && (
          <output>The chart image could not be downloaded.</output>
        )}
        <span>
          {source}. Gap marks one or more periods without released observations.
          The horizontal spacing shows categories, not elapsed time.
        </span>
        <details>
          <summary>View chart data</summary>
          {displayKind === "rolling" && (
            <p>
              The moving average uses up to three consecutive observed periods.
              A gap resets the calculation.
            </p>
          )}
          <table aria-label={`${title} data`}>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">
                  {displayKind === "rolling"
                    ? `${unit} (3-period average)`
                    : unit}
                </th>
              </tr>
            </thead>
            <tbody>
              {periods.flatMap((period, index) => {
                const value = values[index];

                return value === null || value === undefined
                  ? []
                  : [
                      <tr key={period}>
                        <th scope="row">{period}</th>
                        <td>{number.format(value)}</td>
                      </tr>,
                    ];
              })}
            </tbody>
          </table>
        </details>
      </div>
    </section>
  );
};

export const Rankings = ({
  data,
  unit,
  title,
}: {
  data: Point[];
  unit: string;
  title: string;
}) => {
  const validData = data.filter((point) => Number.isFinite(point.value));

  if (!validData.length) {
    return (
      <p className="panel empty">No released values for this breakdown.</p>
    );
  }

  let min = 0;
  let max = 0;

  for (const { value } of validData) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          <p>Ranked by {unit}</p>
        </div>
      </div>
      <ol className="ranking">
        {validData.map((point) => (
          <li key={point.period}>
            <div>
              <span>{point.period}</span>
              <strong>{number.format(point.value)}</strong>
            </div>
            {min === 0 && (
              <progress
                value={point.value}
                max={Math.max(max, Number.EPSILON)}
                aria-hidden="true"
                aria-label={point.period}
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};
