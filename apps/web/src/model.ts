import { Option, Predicate, Schema } from "effect";

import type { Dataset, Row } from "../../../packages/core/types.ts";

export interface Point {
  period: string;
  value: number;
}

interface ReleaseInfo {
  version: string;
  updatedAt: string;
  startDate: string | null;
  endDate: string | null;
  completeness: string;
}

export interface Entry {
  dataset: Dataset;
  release: ReleaseInfo | null;
}

export interface View extends Entry {
  count: number;
  total: number;
  amount: number | null;
  prior: number | null;
  yearAgo: number | null;
  unit: string;
  start: string;
  end: string;
  trend: Point[];
  observed: number;
  period: string;
  annual: boolean;
  breakdown: Point[];
  by: string;
  preview: Row[];
}

export interface Location {
  name: string;
  longitude: number;
  latitude: number;
  suburb: string;
  layer: string;
  value: number;
  date: string;
}

export interface MapLayer {
  id: string;
  name: string;
  attribution: string;
  count: number;
  locations: Location[];
  exportable: boolean;
}

export const number = new Intl.NumberFormat("en-NZ", {
  maximumFractionDigits: 2,
});

export const money = new Intl.NumberFormat("en-NZ", {
  style: "currency",
  currency: "NZD",
  maximumFractionDigits: 2,
});

const dateFormat = new Intl.DateTimeFormat("en-NZ", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Pacific/Auckland",
});

export const dateLabel = (date: string | null | undefined) => {
  if (
    date === null ||
    date === undefined ||
    date === "" ||
    !Number.isFinite(Date.parse(date))
  ) {
    return "Unspecified";
  }

  return dateFormat.format(new Date(date));
};

export const coverage = (
  start: string | null | undefined,
  end: string | null | undefined
) => {
  if (start === end) {
    return start !== null && start !== undefined && start !== ""
      ? dateLabel(start)
      : "Undated release";
  }

  return `${dateLabel(start)} – ${dateLabel(end)}`;
};

type RouterSearch = Record<
  string,
  import("../../../packages/core/types.ts").Cell | undefined
>;

const param = (search: RouterSearch, key: string) => {
  const value: unknown = search[key];

  if (Predicate.isNumber(value)) {
    return String(value);
  }

  return Predicate.isString(value) ? value.slice(0, 160) : "";
};

const dateParam = (search: RouterSearch, key: string) => {
  const value = param(search, key);

  return /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
    ? value
    : "";
};

export const ranges = {
  release: "Full release",
  today: "Today",
  yesterday: "Yesterday",
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
  year: "This calendar year",
  previous: "Previous calendar year",
  financial: "This financial year",
  custom: "Custom dates",
};

export const grains = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  year: "Annual",
};

const parseParams = Schema.decodeUnknownOption(
  Schema.Record(
    Schema.String,
    Schema.Union([
      Schema.String,
      Schema.Number,
      Schema.Boolean,
      Schema.Null,
      Schema.Undefined,
    ])
  )
);

export const parseSearch = (input: Parameters<typeof parseParams>[0]) => {
  const search = Option.getOrElse(parseParams(input), () => ({}));
  const range = param(search, "range");
  const grain = param(search, "grain");

  return {
    start: dateParam(search, "start"),
    end: dateParam(search, "end"),
    range: Object.hasOwn(ranges, range) ? range : "release",
    grain: Object.hasOwn(grains, grain) ? grain : "day",
    q: param(search, "q"),
    category: param(search, "category"),
    publisher: param(search, "publisher"),
    licence: param(search, "licence"),
    geo: param(search, "geo"),
    status: param(search, "status"),
    dataset: param(search, "dataset"),
    left: param(search, "left"),
    right: param(search, "right"),
    leftSuburb: param(search, "leftSuburb"),
    rightSuburb: param(search, "rightSuburb"),
    group: param(search, "group"),
    suburb: param(search, "suburb"),
    layer: param(search, "layer"),
    viewport: param(search, "viewport"),
    display: param(search, "display"),
  };
};

export type Search = ReturnType<typeof parseSearch>;

export const exclusiveEnd = (date: string) =>
  new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
