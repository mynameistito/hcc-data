import { describe, expect, test } from "vitest";

import type { Dataset, Release } from "../core/types.ts";
import { productionIssues } from "./approval.ts";
import type { Approval } from "./approval.ts";
import { createManifest, verifyManifest } from "./manifest.ts";

const sampleDataset = (): Dataset => ({
  id: "example-counters",
  name: "Example counters",
  category: "pedestrians",
  description: "Synthetic aggregate fixture",
  publisher: "Example",
  sourceUrl: "https://example.org/public",
  endpoint: "https://example.org/public/query",
  type: "reference-data",
  status: "historical",
  licence: "CC BY 4.0",
  attribution: "Example, CC BY 4.0",
  caveats: [],
  units: "counter observations",
  fields: ["count"],
  privacy: "aggregate",
  permissions: { web: true, api: true, mcp: false, export: false },
});

const sampleRelease = (): Release => ({
  id: "example-counters",
  version: "test-r1",
  startDate: null,
  endDate: null,
  updatedAt: "2020-01-01",
  completeness: "synthetic",
  rows: [{ count: 10 }, { count: 20 }],
});

const sampleManifest = (dataset = sampleDataset(), release = sampleRelease()) =>
  createManifest([dataset], [release], new Set());

const approvedFixture = (): Approval => {
  const manifest = sampleManifest();
  const [entry] = manifest.entries;

  if (entry === undefined) {
    throw new Error("Missing manifest fixture");
  }

  return {
    datasetId: entry.datasetId,
    digest: entry.digest,
    policyVersion: manifest.policyVersion,
    outputFields: entry.outputFields,
    permissions: entry.permissions,
    basis: "licence",
    rightsEvidence: "Synthetic fixture rights evidence",
    disclosureEvidence: "Synthetic fixture contributor and suppression review",
    sourceSteward: {
      name: "Fixture Steward",
      date: "2020-01-01",
      evidence: "Synthetic steward decision",
    },
    independentReviewer: {
      name: "Fixture Reviewer",
      date: "2020-01-02",
      evidence: "Synthetic independent decision",
    },
  };
};

describe("bundled publication manifest", () => {
  test("row changes, reordering and permission changes invalidate prior approval", () => {
    const approved = approvedFixture();
    const release = sampleRelease();
    const modified = { ...release, rows: [{ count: 15 }, { count: 20 }] };
    const reordered = { ...release, rows: release.rows.toReversed() };
    const dataset = sampleDataset();

    const channels = {
      ...dataset,
      permissions: { ...dataset.permissions, export: true },
    };

    expect(productionIssues(sampleManifest(), [approved])).toStrictEqual([]);
    expect(
      productionIssues(sampleManifest(dataset, modified), [approved])
    ).toHaveLength(1);
    expect(
      productionIssues(sampleManifest(dataset, reordered), [approved])
    ).toHaveLength(1);
    expect(
      productionIssues(sampleManifest(channels, release), [approved])
    ).toHaveLength(1);
  });

  test("rejects an unexpected output field or a withdrawn dataset", () => {
    const dataset = sampleDataset();

    const release = {
      ...sampleRelease(),
      rows: [{ count: 10, internalReference: "synthetic" }],
    };

    expect(() => sampleManifest(dataset, release)).toThrow(
      "undeclared output field: internalReference"
    );
    expect(() =>
      createManifest([dataset], [sampleRelease()], new Set([dataset.id]))
    ).toThrow("Withdrawn dataset");
  });

  test("rejects absent or repeated reviewers and incomplete approval data", () => {
    const approved = approvedFixture();

    const noReviewer = {
      ...approved,
      independentReviewer: { ...approved.independentReviewer, name: "" },
    };

    const sameReviewer = {
      ...approved,
      independentReviewer: approved.sourceSteward,
    };

    const alteredDecision = {
      ...approved,
      policyVersion: "previous",
      outputFields: [],
      disclosureEvidence: "",
    };

    const manifest = sampleManifest();

    expect(productionIssues(manifest, [])).toHaveLength(1);
    expect(productionIssues(manifest, [approved, approved])).toHaveLength(1);
    expect(productionIssues(manifest, [noReviewer])).toHaveLength(1);
    expect(productionIssues(manifest, [sameReviewer])).toHaveLength(1);
    expect(productionIssues(manifest, [alteredDecision])).toHaveLength(3);
  });

  test("requires an explicit catalogue-only approval for entries without a release", () => {
    const manifest = createManifest([sampleDataset()], [], new Set());
    const [entry] = manifest.entries;
    const approved = { ...approvedFixture(), digest: entry?.digest ?? "" };

    expect(productionIssues(manifest, [approved])).toHaveLength(1);
    expect(
      productionIssues(manifest, [{ ...approved, basis: "catalogue-only" }])
    ).toStrictEqual([]);
  });

  test("verifies recorded manifest JSON against the current artefacts", () => {
    const current = sampleManifest();

    const updated = sampleManifest({
      ...sampleDataset(),
      caveats: ["Synthetic changed caveat"],
    });

    expect(() => {
      verifyManifest(current, JSON.stringify(current, null, 2));
    }).not.toThrow();
    expect(() => {
      verifyManifest(current, JSON.stringify(updated));
    }).toThrow("differs from bundled artefacts");
  });
});
