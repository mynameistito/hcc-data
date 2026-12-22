export type Cell = string | number | boolean | null;

export type Row = Record<string, Cell>;

export type Status =
  | "discovered"
  | "documented"
  | "verified"
  | "active"
  | "historical"
  | "degraded"
  | "unavailable"
  | "superseded"
  | "restricted"
  | "excluded";

export interface Dataset {
  id: string;
  name: string;
  category: string;
  description: string;
  publisher: string;
  sourceUrl: string;
  endpoint: string;
  type: string;
  status: Status;
  licence: string | null;
  attribution: string;
  caveats: string[];
  units: string;
  fields: string[];
  privacy: "public" | "aggregate" | "restricted";
  permissions: { web: boolean; api: boolean; mcp: boolean; export: boolean };
  geography?: string;
  itemId?: string;
  layer?: number;
  editTime?: string | null;
  lastAttempt?: string | null;
  lastSuccess?: string | null;
  expectedInterval?: string | null;
  count?: number | null;
  keys?: string[];
  crs?: string;
  schemaVersion?: string;
  completeness?: string | null;
  coverageEnd?: string | null;
  coverageStart?: string | null;
  sourceCount?: number | null;
  licenceEvidenceUrl?: string;
  licenceEvidence?: string;
  licenceUrl?: string | null;
  publisherTable?: string;
  references?: string[];
  sourceKeys?: string[];
  sensitiveFields?: string[];
}

export interface Release {
  id: string;
  version: string;
  updatedAt: string;
  startDate: string | null;
  endDate: string | null;
  completeness: string;
  rows: Row[];
}

type Aggregate = "count" | "sum" | "mean" | "min" | "max";

export interface Query {
  dataset: string;
  startDate?: string;
  endDate?: string;
  fields?: string[];
  filters?: Record<string, Cell>;
  groupBy?: string[];
  measure?: string;
  aggregate?: Aggregate;
  sort?: string;
  order?: "asc" | "desc";
  limit?: number;
  cursor?: string;
}
