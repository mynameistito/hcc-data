import type { ManifestEntry, ReleaseManifest } from "./manifest.ts";

interface RecordedDecision {
  name: string;
  date: string;
  evidence: string;
}

export interface Approval {
  datasetId: string;
  digest: string;
  policyVersion: string;
  outputFields: string[];
  permissions: ManifestEntry["permissions"];
  basis: "licence" | "editorial" | "catalogue-only";
  rightsEvidence: string;
  disclosureEvidence: string;
  sourceSteward: RecordedDecision;
  independentReviewer: RecordedDecision;
}

type ApprovalCandidate = Omit<Approval, "basis"> & { basis: string };

const populated = (value: string): boolean => value.trim().length > 0;

const hasDecision = (decision: RecordedDecision): boolean => {
  const date = new Date(decision.date);

  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now()) {
    return false;
  }

  return (
    populated(decision.name) &&
    populated(decision.evidence) &&
    date.toISOString().slice(0, 10) === decision.date
  );
};

const distinctNames = (approval: ApprovalCandidate): boolean => {
  const first = approval.sourceSteward.name.trim().normalize().toLowerCase();

  const second = approval.independentReviewer.name
    .trim()
    .normalize()
    .toLowerCase();

  return first !== second;
};

const sameFields = (actual: string[], approved: string[]): boolean =>
  JSON.stringify(actual.toSorted()) === JSON.stringify(approved.toSorted());

const samePermissions = (
  actual: ManifestEntry["permissions"],
  approved: Approval["permissions"]
): boolean =>
  actual.web === approved.web &&
  actual.api === approved.api &&
  actual.mcp === approved.mcp &&
  actual.export === approved.export;

const compatibleBasis = (entry: ManifestEntry, basis: string): boolean => {
  if (entry.releaseVersion === null) {
    return basis === "catalogue-only";
  }

  if (basis === "licence") {
    return entry.licence !== null && populated(entry.licence);
  }

  return (
    basis === "editorial" &&
    (entry.type === "document-index" || entry.type === "service-notice")
  );
};

const checkApproval = (
  entry: ManifestEntry,
  policyVersion: string,
  approved: ApprovalCandidate
): string[] => {
  const problems: string[] = [];

  if (approved.policyVersion !== policyVersion) {
    problems.push("disclosure policy version differs");
  }

  if (!sameFields(entry.outputFields, approved.outputFields)) {
    problems.push("approved output fields differ");
  }

  if (!samePermissions(entry.permissions, approved.permissions)) {
    problems.push("approved channel permissions differ");
  }

  if (
    !compatibleBasis(entry, approved.basis) ||
    !populated(approved.rightsEvidence)
  ) {
    problems.push("missing applicable rights evidence");
  }

  if (!populated(approved.disclosureEvidence)) {
    problems.push("missing disclosure assessment");
  }

  if (
    !hasDecision(approved.sourceSteward) ||
    !hasDecision(approved.independentReviewer) ||
    !distinctNames(approved)
  ) {
    problems.push(
      "two distinct named reviewers with dated decision evidence are required"
    );
  }

  return problems;
};

export const productionIssues = (
  manifest: ReleaseManifest,
  approvals: readonly ApprovalCandidate[]
): string[] =>
  manifest.entries.flatMap((entry) => {
    const matching = approvals.filter(
      ({ datasetId, digest }) =>
        datasetId === entry.datasetId && digest === entry.digest
    );

    const [approved] = matching;

    if (matching.length !== 1 || approved === undefined) {
      return [
        `${entry.datasetId} ${entry.digest}: expected one recorded approval for this digest`,
      ];
    }

    return checkApproval(entry, manifest.policyVersion, approved).map(
      (problem) => `${entry.datasetId} ${entry.digest}: ${problem}`
    );
  });
