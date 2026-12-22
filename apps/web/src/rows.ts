import { Predicate } from "effect";

import { findDataset, findRelease } from "../../../packages/core/index.ts";
import type { Row } from "../../../packages/core/types.ts";

export const publicRows = (id: string): Row[] => {
  const dataset = findDataset(id);

  return dataset?.permissions.web === true && dataset.privacy !== "restricted"
    ? (findRelease(id)?.rows ?? [])
    : [];
};

export const numeric = (row: Row, field: string) => {
  const value = row[field];

  return Predicate.isNumber(value) ? value : 0;
};

export const text = (row: Row, field: string) => {
  const value = row[field];

  return Predicate.isString(value) ? value : "";
};
