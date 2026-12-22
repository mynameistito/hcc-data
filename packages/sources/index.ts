import type { Dataset, Release, Status } from "../core/types.ts";
import evidence from "./arcgis-evidence.json";
import sources from "./arcgis-sources.json";
import type { ArcGisSource } from "./arcgis.ts";
import { countUrl, endpoint, itemMetadataUrl, itemUrl } from "./arcgis.ts";
import snapshots from "./releases.json";

export const releases: Release[] = snapshots;

const hccDerivative =
  "This work is derived entirely or in part from Hamilton City Council data; the provided information may be updated at any time, and may at times be out of date, inaccurate, and/or incomplete.";

const linzCredit =
  "Land Information New Zealand (LINZ), Crown copyright, CC BY 4.0.";

const statsCredit =
  "Stats NZ – Tatauranga Aotearoa, Territorial Authority 2026, CC BY 4.0.";

interface Publication {
  name: string;
  description: string;
  units: string;
  keys: string[];
  caveats: string[];
}

const pointCaveat =
  "Suburb labels use the LINZ locality polygons within the Stats NZ Hamilton City boundary. Missing or ambiguous matches are blank.";

const aggregateCaveat =
  "Citywide aggregates omit groups below 10 and exclude the current year for annual series.";

const usesLocalities = new Set([
  "cycling-counters",
  "facilities",
  "off-road-cycle-paths",
  "on-road-cycle-lanes",
  "parks",
  "pedestrian-counters",
  "playgrounds",
  "suburbs",
  "swimming-facilities",
  "traffic-counts",
  "traffic-signal-sites",
]);

const publications = new Map<string, Publication>(
  Object.entries<Publication>({
    suburbs: {
      name: "Suburbs and localities",
      description:
        "LINZ locality names and stable identifiers with areas within Hamilton City.",
      units: "hectares",
      keys: ["suburbId"],
      caveats: [
        "Locality boundaries use a distinct geography from Stats NZ statistical areas and postcodes.",
        "Locality and reserve areas use clipped NZTM2000 polygons. Reserve areas use the July 2022 inventory with overlapping parcels merged.",
        "Clipped population denominators are unavailable. The location point represents the locality on a map.",
      ],
    },
    parks: {
      name: "Parks and reserves",
      description:
        "Hamilton City Council's 2022 reserve parcels with representative map locations.",
      units: "reserve parcels",
      keys: ["reserveId"],
      caveats: [
        "A park may span multiple records. Representative points are illustrative. Check current access and camping rules with Council.",
      ],
    },
    playgrounds: {
      name: "Playgrounds",
      description:
        "Hamilton's playground locations, installation years and types from the July 2022 Council inventory.",
      units: "playgrounds",
      keys: ["playgroundId"],
      caveats: [
        "The inventory is dated July 2022. Consult the Council's current playground directory for changes and opening status.",
      ],
    },
    facilities: {
      name: "Community facilities",
      description:
        "Published community facility locations and types from the July 2022 Council inventory.",
      units: "facilities",
      keys: ["facilityId"],
      caveats: [
        "The inventory is dated July 2022. Check current opening status and public access.",
      ],
    },
    "swimming-facilities": {
      name: "Swimming facilities",
      description:
        "Swimming facility locations from the June 2023 Council inventory.",
      units: "facilities",
      keys: ["facilityId"],
      caveats: [
        "The inventory is dated June 2023. Check current opening status and public access.",
      ],
    },
    "pedestrian-counters": {
      name: "Pedestrian counter locations",
      description:
        "Reference locations and recorded installation details for Hamilton pedestrian counters.",
      units: "counters",
      keys: ["counterId"],
      caveats: [
        "Activity flags reflect the reference snapshot. Compare readings for counters with matching coverage and intervals.",
      ],
    },
    "cycling-counters": {
      name: "Cycling counter locations",
      description:
        "Reference locations and recorded installation details for Hamilton cycling counters.",
      units: "counters",
      keys: ["counterId"],
      caveats: [
        "Activity flags reflect the reference snapshot. Compare readings for counters with matching coverage and intervals.",
      ],
    },
    "off-road-cycle-paths": {
      name: "Off-road cycle paths",
      description:
        "Off-road cycling path segments in the 2022 Council inventory.",
      units: "metres per segment",
      keys: ["segmentId"],
      caveats: [
        "Recorded segment length and representative markers reflect the July 2022 inventory. Segments can include shared sections.",
      ],
    },
    "on-road-cycle-lanes": {
      name: "On-road cycle lanes",
      description:
        "On-road cycling lane segments in the 2022 Council inventory.",
      units: "lane metres per segment",
      keys: ["segmentId"],
      caveats: [
        "Lane lengths count each recorded lane. Opposite-direction lanes may cover the same road section.",
      ],
    },
    "traffic-signal-sites": {
      name: "Traffic signal sites",
      description:
        "Reference locations and connecting roads for Hamilton traffic signal sites.",
      units: "signal sites",
      keys: ["siteId"],
      caveats: [
        "Reference sites are dated May 2024. Traffic readings are separate observations.",
      ],
    },
    "traffic-counts": {
      name: "Annual average daily traffic",
      description:
        "Published estimated average daily traffic by survey location, direction and year.",
      units: "vehicles per day",
      keys: ["sourceRecordId", "date"],
      caveats: [
        "The Council adjusts counts, often sampled over seven days, to estimate average daily traffic for the year.",
        "Dates label survey years. Blank and zero-valued cells are omitted. Compare the same survey site and direction.",
        "Opposite directions and bidirectional estimates can describe the same traffic. Avoid summing across sites or direction types.",
      ],
    },
    "dog-complaints": {
      name: "Dog complaints",
      description:
        "Citywide dog complaint records by the Council's complaint year.",
      units: "complaint records",
      keys: ["date"],
      caveats: [
        "Complaints record reports received by Council and may include allegations. The administrative complaint year can differ from the reported date year.",
      ],
    },
    "dog-registrations": {
      name: "Dog registrations",
      description:
        "Distinct dogs with an effective registration covering 30 June in each published year.",
      units: "dogs",
      keys: ["date"],
      caveats: [
        "This count uses the Council's effective flag and registration date bounds. Historical totals can change as records are corrected.",
      ],
    },
    "dog-impoundings": {
      name: "Dog impoundings",
      description:
        "Citywide counts of Council impounding records by impounded calendar year.",
      units: "impounding records",
      keys: ["date"],
      caveats: [
        "An individual dog can contribute multiple impoundings. Reason and outcome breakdowns require further disclosure checks.",
      ],
    },
    "dog-infringements": {
      name: "Dog infringements",
      description:
        "Citywide counts of Council dog infringement records by issue calendar year.",
      units: "infringement records",
      keys: ["date"],
      caveats: [
        "Issue counts measure enforcement activity. Suburb, fine and payment details are withheld.",
      ],
    },
    "dog-classifications": {
      name: "Dog control classification events",
      description:
        "Citywide counts of dog owner classification events by lodgement calendar year.",
      units: "events",
      keys: ["date"],
      caveats: [
        "Counts cover events lodged, including unresolved cases. Owner and decision details are withheld.",
      ],
    },
    "food-premises": {
      name: "Active food premises by type",
      description:
        "Counts of Council premises accounts with an active status, grouped by recorded premise type.",
      units: "premises accounts",
      keys: ["name"],
      caveats: [
        "The status describes the source snapshot. A premises account can differ from an individual business or store.",
      ],
    },
    "food-registrations": {
      name: "Food premises registrations",
      description:
        "Citywide counts by registration calendar year from the Council food premises register.",
      units: "registration records",
      keys: ["date"],
      caveats: [
        "A business may hold multiple registration records or renew during the series.",
      ],
    },
    "food-verifications": {
      name: "Food verification actions",
      description:
        "Completed Council tasks grouped by completion year and published action description.",
      units: "completed actions",
      keys: ["date", "action"],
      caveats: [
        "Actions include audits, follow-ups and administration. Completion is the recorded task status. The dataset omits result and individual premises details.",
      ],
    },
  })
);

const restricted = new Set(["parking-arcgis", "dog-population"]);
const obsolete = new Set(["suburbs-hcc-reference", "council-reserves"]);

const historical = new Set([
  "cycling-counters",
  "facilities",
  "off-road-cycle-paths",
  "on-road-cycle-lanes",
  "parks",
  "playgrounds",
  "swimming-facilities",
  "traffic-counts",
  "traffic-signal-sites",
]);

const dogRelationship = { Dog_Number: "dog-population.Dog_Number" };

const sourceRelationships = new Map<string, Record<string, string>>(
  Object.entries<Record<string, string>>({
    "pedestrian-counters": { Counter_Id: "pedestrian-count.Counter_Id" },
    "cycling-counters": { Counter_Id: "cycling-count.Counter_Id" },
    "traffic-detector-reference": {
      Site_Number: "traffic-signal-sites.Site_Number",
    },
    "traffic-route-reference": { Route_Id: "traffic-routes.Route_Id" },
    "dog-registrations": dogRelationship,
    "dog-impoundings": dogRelationship,
    "dog-infringements": dogRelationship,
    "food-verifications": {
      Food_Premise_Account_Number: "food-premises.Account_Number",
    },
  })
);

const status = (id: string, published: boolean, verified: boolean): Status => {
  if (published) {
    return historical.has(id) ? "historical" : "verified";
  }

  if (restricted.has(id)) {
    return "restricted";
  }

  if (obsolete.has(id)) {
    return "superseded";
  }

  return verified ? "verified" : "degraded";
};

type Observed = (typeof evidence)[number];

const geographyOverrides = new Map([
  ["city-boundary-stats-nz", "New Zealand"],
  ["suburbs-hcc-reference", "Hamilton and surrounding localities"],
]);

const observedFieldEvidence = (
  observed: Observed | undefined,
  source: ArcGisSource
) => ({
  rawSchema: observed?.schema ?? source.briefFields ?? [],
  sourceKeys: [observed?.objectIdField].flatMap((field) =>
    field === null || field === undefined ? [] : [field]
  ),
  objectIdField: observed?.objectIdField ?? null,
  capabilities: observed?.capabilities ?? [],
  geometryType: observed?.geometryType ?? null,
  pagination: observed?.pagination ?? false,
  pageLimit: observed?.pageLimit ?? source.briefPageLimit ?? null,
  sourceTimeZone: observed?.timeZone ?? null,
});

const sourceEvidence = (
  observed: Observed | undefined,
  source: ArcGisSource
) => {
  const sourceCrs = Number.isInteger(observed?.crs)
    ? `EPSG:${observed?.crs}`
    : null;

  const lastAttempt = observed?.checkedAt ?? null;
  const lastSuccess = observed?.problems.length === 0 ? lastAttempt : null;

  return {
    sourceCount: observed?.count ?? null,
    ...observedFieldEvidence(observed, source),
    editTime: observed?.editTime ?? null,
    healthDetails: observed?.problems ?? [],
    authentication: observed?.access === "public" ? "none" : "unverified",
    licence: observed?.licence ?? null,
    licenceUrl:
      observed?.licence === "CC BY 4.0"
        ? "https://creativecommons.org/licenses/by/4.0/"
        : null,
    sourceCrs,
    lastAttempt,
    lastSuccess,
  };
};

const publisherById = new Map([
  ["suburbs", "Land Information New Zealand"],
  ["city-boundary-stats-nz", "Stats NZ"],
]);

const credits = (id: string, publisher: string): string => {
  const credit =
    publisher === "Hamilton City Council"
      ? `Hamilton City Council. ${hccDerivative}`
      : publisher;

  const parts = [credit];

  if (usesLocalities.has(id)) {
    parts.push(linzCredit, statsCredit);
  }

  if (id === "suburbs") {
    parts.push(hccDerivative);
  }

  return parts.join(" ");
};

const aggregateSource = (id: string): boolean =>
  (id.startsWith("dog-") || id.startsWith("food-")) && id !== "dog-parks";

const caveatsFor = (
  source: ArcGisSource,
  observation: Observed | undefined,
  published: boolean
): string[] => {
  const { id } = source;
  const caveats = [...(publications.get(id)?.caveats ?? [source.caveat])];

  if (usesLocalities.has(id) && id !== "suburbs") {
    caveats.push(pointCaveat);
  }

  if (aggregateSource(id) && published) {
    caveats.push(aggregateCaveat);
  }

  if (observation?.licence === null || observation?.licence === undefined) {
    caveats.push("Redistribution terms have not been confirmed.");
  }

  if (id === "playgrounds-2026") {
    caveats.push(
      "Council's 2026 successor layer is available from the publisher. The historical 2022 dataset carries verified reuse terms."
    );
  }

  return caveats;
};

const measureNames = new Set([
  "count",
  "areaHa",
  "reserveAreaHa",
  "lengthMetres",
]);

const releaseDetails = (id: string, release: Release | undefined) => {
  const published = Boolean(release);
  const fields = [...new Set(release?.rows.flatMap(Object.keys))];
  const coverageStart = release?.startDate ?? null;
  const coverageEnd = release?.endDate ?? null;

  const privacy: Dataset["privacy"] = restricted.has(id)
    ? "restricted"
    : "public";

  return {
    permissions: {
      api: published,
      export: published,
      mcp: published,
      web: published,
    },
    privacy:
      published && aggregateSource(id) ? ("aggregate" as const) : privacy,
    completeness: release?.completeness ?? "Source metadata and count only.",
    quality: published ? "validated" : "metadata-only",
    dimensions: fields.filter((field) => !measureNames.has(field)),
    measures: fields.filter((field) => measureNames.has(field)),
    fields,
    coverageStart,
    coverageEnd,
  };
};

export const datasets = sources.map((source) => {
  const { id, category, itemId, layer } = source;
  const observed = evidence.find((entry) => entry.id === id);
  const release = releases.find((entry) => entry.id === id);
  const publication = publications.get(id);
  const publisher = publisherById.get(id) ?? "Hamilton City Council";
  const licenceEvidence = itemMetadataUrl(source);
  const authority = sourceEvidence(observed, source);

  return {
    ...authority,
    ...releaseDetails(id, release),
    name: publication?.name ?? source.name,
    description:
      publication?.description ?? `ArcGIS reference for ${source.name}.`,
    sourceUrl: itemUrl(source),
    documentationUrl:
      id === "suburbs"
        ? "https://data.linz.govt.nz/layer/113764-nz-suburbs-and-localities/"
        : itemUrl(source),
    endpoint: endpoint(source),
    type: "ArcGIS FeatureServer",
    status: status(id, Boolean(release), observed?.problems.length === 0),
    licenceEvidenceUrl: licenceEvidence,
    attribution: credits(id, publisher),
    caveats: caveatsFor(source, observed, Boolean(release)),
    units: publication?.units ?? "source records",
    geography: geographyOverrides.get(id) ?? "Hamilton, New Zealand",
    schemaVersion: "1",
    count: release?.rows.length ?? observed?.count ?? null,
    crs: usesLocalities.has(id)
      ? "EPSG:4326"
      : (authority.sourceCrs ?? undefined),
    keys: publication?.keys,
    foreignKeys: sourceRelationships.get(id) ?? {},
    expectedInterval: null,
    observedInterval: null,
    countQuery: countUrl(source),
    id,
    category,
    publisher,
    itemId,
    layer,
    licenceEvidence,
  };
}) satisfies Dataset[];
