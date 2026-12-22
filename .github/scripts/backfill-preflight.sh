#!/usr/bin/env bash
set -euo pipefail

if [[ ! "$DATASET" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Enter a dataset ID from the catalogue." >&2
  exit 1
fi

for day in "$START_DATE" "$END_DATE"; do
  if [[ ! "$day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] ||
    [[ "$(date -u --date="$day" +%F 2>/dev/null)" != "$day" ]]; then
    echo "Enter valid start and end dates in YYYY-MM-DD format." >&2
    exit 1
  fi
done

if [[ "$START_DATE" > "$END_DATE" ]]; then
  echo "The start date must be on or before the end date." >&2
  exit 1
fi

bun -e '
  import { findDataset } from "./packages/core/index.ts";

  const dataset = findDataset(process.env.DATASET ?? "");
  if (!dataset?.licence ||
      dataset.privacy === "restricted" ||
      ["restricted", "excluded", "superseded"].includes(dataset.status) ||
      !Object.values(dataset.permissions).some(Boolean)) {
    throw new Error("The dataset needs current licence and publication approval before backfill review.");
  }
'

printf 'Backfill scope for `%s` is %s through %s, inclusive (Pacific/Auckland).\n' \
  "$DATASET" "$START_DATE" "$END_DATE" >> "$GITHUB_STEP_SUMMARY"
