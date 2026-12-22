import { Schema } from "effect";
import type { Effect } from "effect";

import type { Dataset, Row } from "../core/types.ts";
import type { JsonObject, IngestionError } from "./upstream.ts";
import { invalid } from "./upstream.ts";

export interface Partition {
  id: string;
  start?: string;
  /** Exclusive Auckland calendar date when dates apply. */
  end?: string;
  /** Reuse a verified checkpoint from the previous release in refresh mode. */
  historical?: boolean;
}

export interface Source {
  dataset: Dataset;
  revision: string;
  approval: {
    licenceEvidence: string;
    privacyEvidence: string;
    redistribution: true;
  };
  partitions: readonly Partition[];
  keys: readonly string[];
  minRows: number;
  maxRows: number;
  completeness: string;
  refreshMinutes?: number;
  autoPromote?: boolean;
  read: (
    partition: Partition
  ) => Effect.Effect<readonly JsonObject[], IngestionError>;
  normalise: (input: JsonObject) => Row | null;
  /** Source-specific count, disclosure, bounds and enumeration checks. */
  verify: (rows: readonly Row[]) => boolean;
}

const nonEmpty = Schema.is(Schema.NonEmptyString);
const safeKeyPattern = /^[a-z0-9][a-z0-9-]{0,95}$/u;
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;

export const safeKey = Schema.is(
  Schema.String.check(Schema.isPattern(safeKeyPattern))
);

export const validDate = (
  value: JsonObject[string] | undefined
): value is string => {
  if (!nonEmpty(value) || !datePattern.test(value)) {
    return false;
  }

  const instant = Date.parse(value);

  return (
    Number.isFinite(instant) &&
    new Date(instant).toISOString().slice(0, 10) === value
  );
};

const hasLicence = ({ dataset, approval }: Source) =>
  nonEmpty(dataset.licence?.trim()) &&
  nonEmpty(dataset.attribution.trim()) &&
  nonEmpty(approval.licenceEvidence.trim()) &&
  approval.redistribution;

const hasReview = ({ dataset, approval }: Source) =>
  nonEmpty(approval.privacyEvidence.trim()) &&
  dataset.privacy !== "restricted" &&
  ["verified", "active", "historical"].includes(dataset.status) &&
  Object.values(dataset.permissions).some(Boolean);

const hasBounds = ({ minRows, maxRows, partitions }: Source) => {
  const numbers = [minRows, maxRows].every(Number.isSafeInteger);
  const limits = minRows >= 1 && maxRows >= minRows && maxRows <= 100_000;
  const count = partitions.length;

  return numbers && limits && count >= 1 && count <= 48;
};

const validPartition = ({ id, start, end }: Partition) => {
  const validStart = start === undefined || validDate(start);
  const validEnd = end === undefined || validDate(end);
  const ordered = start === undefined || end === undefined || start < end;

  return safeKey(id) && validStart && validEnd && ordered;
};

export const approved = (source: Source) => {
  if (!hasLicence(source) || !hasReview(source)) {
    throw invalid("Source registration or approval is incomplete", "quality");
  }

  const { dataset, revision, partitions, keys } = source;

  if (
    !safeKey(dataset.id) ||
    !safeKey(revision) ||
    !nonEmpty(source.completeness.trim())
  ) {
    throw invalid("Source registration is incomplete", "quality");
  }

  const fields = new Set(dataset.fields);

  if (keys.length === 0 || !keys.every((key) => fields.has(key))) {
    throw invalid("Source key fields are invalid", "quality");
  }

  if (
    !hasBounds(source) ||
    !partitions.every(validPartition) ||
    new Set(partitions.map(({ id }) => id)).size !== partitions.length
  ) {
    throw invalid("Source partition budgets or bounds are invalid", "quality");
  }
};

const cell = Schema.Union([
  Schema.Null,
  Schema.Boolean,
  Schema.Finite,
  Schema.String.check(Schema.isMaxLength(10_000)),
]);

const rowSchema = Schema.is(Schema.Record(Schema.String, cell));

const insidePartition = (
  date: Row[string] | undefined,
  { start, end }: Partition
) => {
  if (start === undefined && end === undefined) {
    return true;
  }

  const afterStart = start === undefined || (validDate(date) && date >= start);
  const beforeEnd = end === undefined || (validDate(date) && date < end);

  return afterStart && beforeEnd;
};

export const partitionRows = (
  input: readonly JsonObject[string][],
  source: Source,
  part: Partition
) => {
  if (input.length > source.maxRows) {
    throw invalid("Partition exceeds row budget", "limit");
  }

  const fields = new Set(source.dataset.fields);

  return input.map((row) => {
    if (!rowSchema(row) || !Object.keys(row).every((key) => fields.has(key))) {
      throw invalid("Normalised row violates the public schema", "quality");
    }

    if (
      !source.keys.every((key) => Object.hasOwn(row, key) && row[key] !== null)
    ) {
      throw invalid("Normalised row lacks a public key", "quality");
    }

    if (Object.hasOwn(row, "date") && !validDate(row.date)) {
      throw invalid("Date must use the local calendar format", "quality");
    }

    if (!insidePartition(row.date, part)) {
      throw invalid("Row date is outside its partition", "quality");
    }

    return row;
  });
};

const ordered = (row: Row) =>
  Object.fromEntries(
    Object.entries(row).toSorted(([a], [b]) => (a < b ? -1 : Number(a > b)))
  );

export const reconcile = (input: readonly Row[], source: Source) => {
  const rows = new Map<string, Row>();

  for (const row of input) {
    const id = JSON.stringify(source.keys.map((key) => row[key]));
    const previous = rows.get(id);
    const canonical = ordered(row);

    if (previous && JSON.stringify(previous) !== JSON.stringify(canonical)) {
      throw invalid("Conflicting rows share a public key", "quality");
    }

    rows.set(id, canonical);
  }

  const result = [...rows.entries()]
    .toSorted(([a], [b]) => (a < b ? -1 : Number(a > b)))
    .map(([, row]) => row);

  if (
    result.length < source.minRows ||
    result.length > source.maxRows ||
    !source.verify(result)
  ) {
    throw invalid(
      "Release failed source completeness or disclosure checks",
      "quality"
    );
  }

  return result;
};
