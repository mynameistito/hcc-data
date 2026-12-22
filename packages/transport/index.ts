import type { Dataset, Release, Status } from "../core/types.ts";
import cyclingReleases from "./data/cycling-count.json" with { type: "json" };
import hireReleases from "./data/hire-trips.json" with { type: "json" };
import parkingReleases from "./data/parking.json" with { type: "json" };
import pedestrianReleases from "./data/pedestrian-count.json" with { type: "json" };
import detectorReleases from "./data/traffic-detectors.json" with { type: "json" };
import { reviewedSources, sources } from "./sources.ts";

type SourceId = keyof typeof sources;

interface TransportDataset extends Dataset {
  completeness: string | null;
  coverageEnd: string | null;
  coverageStart: string | null;
  licenceEvidence: string;
  licenceUrl: string;
  publisherTable: string;
}

type SourceMetadata = Pick<
  Dataset,
  "category" | "name" | "description" | "units" | "caveats"
> & {
  readonly status?: Status;
  readonly keys?: string[];
  readonly sourceKeys?: string[];
  readonly references?: string[];
  readonly sensitiveFields?: string[];
};

const metadata: Record<SourceId, SourceMetadata> = {
  "cycling-count": {
    category: "cycling",
    caveats: [
      "Detections at selected counters. A person can pass several counters.",
      "Counter metadata describe the published reference snapshot. Check the expected and recorded intervals before comparing fixed sets of counters.",
    ],
    description:
      "Daily cycling detections and reporting intervals by observed counter.",
    keys: ["date", "counterId"],
    name: "Cycling counts",
    references: ["8b1e74221748441c81921821d19e27c7"],
    sourceKeys: ["Counter_Id", "Count_Datetime"],
    units: "detections",
  },
  "hire-routes": {
    category: "micromobility",
    caveats: [
      "Individual GPS traces and timestamps present a re-identification risk. The source is listed for discovery and excluded from ingestion.",
    ],
    description: "GPS points associated with hire-device journeys.",
    name: "Hire-device route traces",
    sensitiveFields: ["Trip_Id", "Trip_Datetime", "Longitude", "Latitude"],
    status: "restricted",
    units: "GPS fixes",
  },
  "hire-status": {
    category: "micromobility",
    caveats: [
      "Operational moves and maintenance can produce these events.",
      "Device histories and precise locations are excluded from ingestion.",
    ],
    description:
      "Operational pickup and drop-off events reported by hire-device providers.",
    name: "Hire-device status changes",
    sensitiveFields: [
      "Id",
      "Device_Id",
      "Vehicle_Id",
      "Event_Time",
      "Longitude",
      "Latitude",
    ],
    status: "restricted",
    units: "status events",
  },
  "hire-trips": {
    category: "micromobility",
    caveats: [
      "Daily Hamilton groups smaller than 10 are omitted. Individual trip and device identifiers remain outside the release.",
      "Provider and vehicle-type fields are absent from the inspected responses. Council's dashboard describes Lime-only coverage as of July 2023.",
      "Distance and duration reflect provider measurements. Daily medians cannot be averaged to recover a period median.",
    ],
    description: "Daily hire-device trip counts, distance and median duration.",
    keys: ["date"],
    name: "Hire-device trips",
    sensitiveFields: [
      "Trip_Id",
      "Device_Id",
      "Vehicle_Id",
      "Start_Time",
      "End_Time",
    ],
    sourceKeys: ["Trip_Id"],
    units: "trips, kilometres and minutes",
  },
  parking: {
    category: "parking",
    caveats: [
      "Only records classified by the publisher as Parking contribute to totals. The inspected data includes Parking and Traffic records with the same infringement type.",
      "Amounts are original fees issued in NZD. Towing and payment records are outside the amount measure.",
      "City days and tow counts are subject to small-group suppression. Infringement detections depend on enforcement activity.",
    ],
    description:
      "Daily counts and initial amounts for Hamilton parking infringements.",
    keys: ["date"],
    name: "Parking infringements",
    sensitiveFields: [
      "Infringement_Number",
      "Infringement_Time",
      "Infringement_Closed_Date",
      "Vehicle_Model",
      "Vehicle_Colour",
      "Court_Serve_Method",
    ],
    sourceKeys: ["Infringement_Number"],
    units: "notices and NZD issued",
  },
  "pedestrian-count": {
    category: "pedestrians",
    caveats: [
      "Detections at selected counters. A person can pass several counters.",
      "Counter references change over time. Check interval coverage and compare the same counters and cadence.",
    ],
    description:
      "Daily pedestrian detections and reporting intervals by observed counter.",
    keys: ["date", "counterId"],
    name: "Pedestrian counts",
    references: ["2e3b118698404ae9a93562d716769760"],
    sourceKeys: ["Counter_Id", "Count_Datetime"],
    units: "detections",
  },
  "traffic-detectors": {
    category: "traffic",
    caveats: [
      "Counts sum observations from currently active detectors labelled limit line. The inventory is a snapshot and does not establish historical detector availability.",
      "A vehicle may be registered at several detectors or intersections. Check coverage before using these counts as intersection volume estimates.",
      "The publisher's separately reported annual traffic estimates use short surveys and seasonal adjustments.",
    ],
    description:
      "Daily SCATS counts at selected Hamilton signal sites with interval coverage.",
    keys: ["date", "siteNumber"],
    name: "Traffic signal detector counts",
    references: [
      "043184ef18ec420eb7bfe4f42a23f1dc",
      "f70d27d6c76f4182a9a2dd4bf4f9f0a3",
    ],
    sourceKeys: ["Site_Number", "Detector_Number", "Date"],
    units: "detector activations",
  },
  "traffic-links": {
    category: "traffic",
    caveats: [
      "Historical and recent warehouse requests returned HTTP 401 with WorkflowNotFound.",
    ],
    description: "Bluetooth-derived travel time and delay along road sections.",
    name: "Traffic link travel times",
    references: ["64d9d4b47a9745beb286cbdfa948d758"],
    sourceKeys: ["Link_Id", "Date"],
    status: "unavailable",
    units: "seconds",
  },
  "traffic-routes": {
    category: "traffic",
    caveats: [
      "Historical and recent warehouse requests returned HTTP 401 with WorkflowNotFound.",
    ],
    description:
      "Bluetooth-derived route travel time, delay and excess delay. Excess delay excludes expected recurring peaks.",
    name: "Traffic route travel times",
    references: ["dedd9b334da6462aabb0ec413681ea3a"],
    sourceKeys: ["Route_Id", "Date"],
    status: "unavailable",
    units: "seconds",
  },
};

export const releases: Release[] = [
  ...parkingReleases,
  ...pedestrianReleases,
  ...cyclingReleases,
  ...detectorReleases,
  ...hireReleases,
];

const warehouseBase = "https://api.hcc.govt.nz/OpenData/";
const publisher = "Hamilton City Council";

const derivativeNotice =
  "Derived from Hamilton City Council data. The published information can change and may be out of date, inaccurate or incomplete.";

const metadataDate = "2026-12-22";

const dataset = (
  id: string,
  source: SourceId,
  detail: SourceMetadata
): TransportDataset => {
  const release = releases.find((entry) => entry.id === id);
  const { itemId, operation, publisherTable } = sources[source];
  const publicAggregate = release !== undefined;
  const sourceUrl = `https://www.arcgis.com/home/item.html?id=${itemId}`;
  const privacy = detail.status === "restricted" ? "restricted" : "aggregate";
  const keys = detail.keys ?? [];

  const fields = [...new Set(release?.rows.flatMap((row) => Object.keys(row)))];

  return {
    ...detail,
    attribution: derivativeNotice,
    completeness: release?.completeness ?? null,
    count: release?.rows.length ?? null,
    coverageEnd: release?.endDate ?? null,
    coverageStart: release?.startDate ?? null,
    crs: fields.includes("latitude") ? "EPSG:4326" : undefined,
    endpoint: warehouseBase + operation,
    fields,
    geography: "Hamilton City",
    id,
    itemId,
    keys,
    lastAttempt: privacy === "restricted" ? null : metadataDate,
    lastSuccess: publicAggregate ? (release?.updatedAt ?? null) : null,
    licence: "CC-BY-4.0",
    licenceEvidence: `https://www.arcgis.com/sharing/rest/content/items/${itemId}?f=json`,
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    permissions: {
      api: publicAggregate,
      export: publicAggregate,
      mcp: publicAggregate,
      web: publicAggregate,
    },
    privacy,
    publisher,
    publisherTable,
    schemaVersion: "1",
    sourceUrl,
    status: detail.status ?? (publicAggregate ? "active" : "verified"),
    type: "warehouse-json",
  } satisfies TransportDataset;
};

const parkingBreakdowns = {
  offences: "offence code",
  streets: "street",
  suburbs: "suburb",
};

export const datasets: Dataset[] = [
  ...(
    [
      ...reviewedSources,
      "traffic-links",
      "traffic-routes",
      "hire-routes",
      "hire-status",
    ] as const
  ).map((id) => dataset(id, id, metadata[id])),
  ...Object.entries(parkingBreakdowns).map(([dimension, label]) =>
    dataset(`parking-${dimension}`, "parking", {
      ...metadata.parking,
      caveats: [
        "Each date labels the start of a seven-day observation window. periodEndExclusive gives its end.",
        "Labels covering fewer than 10 notices are omitted per window. Additional suppression protects small residual totals. Rankings cover the published groups.",
      ],
      description: `Parking infringement counts and amounts by ${label} within selected seven-day windows.`,
      keys: ["date", "name"],
      name: `Parking infringements by ${label}`,
    })
  ),
];
