export interface Topic {
  title: string;
  summary: string;
  ids?: string[];
  breakdown?: string;
  map?: boolean;
}

export const topics = {
  parking: {
    title: "Parking",
    summary:
      "Explore issued infringements, locations and fine amounts in the approved reporting period.",
    ids: ["parking"],
  },
  "parking/streets": {
    title: "Parking by street",
    summary: "Compare recorded infringements by published street name.",
    ids: ["parking-streets"],
    breakdown: "name",
  },
  "parking/suburbs": {
    title: "Parking by suburb",
    summary: "Compare issued infringements where a suburb was matched.",
    ids: ["parking-suburbs"],
    breakdown: "name",
  },
  "parking/offences": {
    title: "Parking offences",
    summary:
      "Break down infringements by their published offence classification.",
    ids: ["parking-offences"],
    breakdown: "name",
  },
  "parking/zones": {
    title: "Paid parking zones",
    summary:
      "Published zones and kiosks. Check the source and street signs for current charges and restrictions.",
    ids: [
      "parking-zones",
      "parking-kiosks",
      "parking-all-day",
      "parking-green-zone",
      "parking-yellow-zone",
    ],
    map: true,
  },
  "parking/map": {
    title: "Parking map",
    summary:
      "View published parking locations and check the location precision in the source notes.",
    ids: [
      "parking",
      "parking-zones",
      "parking-kiosks",
      "parking-all-day",
      "parking-green-zone",
      "parking-yellow-zone",
    ],
    map: true,
  },
  traffic: {
    title: "Traffic",
    summary:
      "Explore vehicle detections, surveys, travel times and published road networks.",
  },
  "traffic/intersections": {
    title: "Traffic at intersections",
    summary: "Locate traffic signal sites and view available detector volumes.",
    ids: ["traffic-signal-sites", "traffic-detectors"],
    map: true,
  },
  "traffic/routes": {
    title: "Traffic routes",
    summary: "Explore measured travel times on published routes and links.",
    ids: ["traffic-routes", "traffic-links"],
    map: true,
  },
  "traffic/congestion": {
    title: "Congestion",
    summary:
      "Review the reported travel times and baselines available for Hamilton routes.",
    ids: ["traffic-routes", "traffic-links"],
  },
  "traffic/history": {
    title: "Traffic count history",
    summary: "Explore survey-based annual traffic estimates at counted sites.",
    ids: ["traffic-counts"],
  },
  "traffic/map": {
    title: "Traffic map",
    summary: "Locate published count sites, detectors and routes.",
    map: true,
  },
  pedestrians: {
    title: "Walking",
    summary: "Explore recorded pedestrian detections and counter coverage.",
  },
  "pedestrians/counters": {
    title: "Pedestrian counters",
    summary: "Find published pedestrian monitoring locations and readings.",
    ids: ["pedestrian-counters", "pedestrian-count"],
    map: true,
  },
  "pedestrians/cbd": {
    title: "CBD foot traffic",
    summary:
      "Inspect released pedestrian readings and confirm monitoring coverage before comparing locations.",
    ids: ["pedestrian-count"],
  },
  cycling: {
    title: "Cycling",
    summary: "Explore cycling detections, monitoring sites and infrastructure.",
  },
  "cycling/counters": {
    title: "Cycling counters",
    summary: "Find published cycling monitoring locations and readings.",
    ids: ["cycling-counters", "cycling-count"],
    map: true,
  },
  "cycling/infrastructure": {
    title: "Cycling infrastructure",
    summary: "Explore published cycle routes, lanes and shared paths.",
    ids: ["off-road-cycle-paths", "on-road-cycle-lanes"],
    map: true,
  },
  micromobility: {
    title: "Micromobility",
    summary:
      "Explore permitted aggregate information about hire bikes and scooters.",
  },
  "micromobility/trips": {
    title: "Hire trips",
    summary: "Explore approved aggregate hire trip counts and distances.",
    ids: ["hire-trips", "hire-status"],
  },
  "micromobility/map": {
    title: "Hire trip map",
    summary: "View approved geographic aggregates from hire device activity.",
    ids: ["hire-routes", "hire-trips"],
    map: true,
  },
  animals: {
    title: "Animals",
    summary: "Explore published dog management records and exercise areas.",
  },
  "animals/registrations": {
    title: "Dog registrations",
    summary: "Review available registration totals and reporting periods.",
    ids: ["dog-registrations", "dogs"],
  },
  "animals/complaints": {
    title: "Dog complaints",
    summary: "Explore published complaint aggregates. Reports are allegations.",
    ids: ["dog-complaints"],
  },
  "animals/impounding": {
    title: "Dog impounding",
    summary: "Explore published impounding records and reporting limitations.",
    ids: ["dog-impoundings"],
  },
  "animals/infringements": {
    title: "Dog infringements",
    summary: "Explore approved information on dog infringements and fines.",
    ids: ["dog-infringements"],
  },
  "animals/parks": {
    title: "Dog parks",
    summary:
      "Inspect the published exercise area classifications and dates. Check site signs for current rules.",
    ids: ["dog-parks", "dog-parks-2024", "dog-parks-2023"],
    map: true,
  },
  "food-safety": {
    title: "Food safety",
    summary:
      "Explore permitted information on food premises and verification activity.",
  },
  "food-safety/premises": {
    title: "Food premises",
    summary: "See what can be published about registered food businesses.",
    ids: ["food-premises"],
  },
  "food-safety/inspections": {
    title: "Food inspections",
    summary: "Review released food verification data and its coverage.",
    ids: ["food-verifications"],
  },
  "food-safety/trends": {
    title: "Food verification trends",
    summary: "Compare observation periods and review cover and data gaps.",
    ids: ["food-verifications"],
  },
  parks: {
    title: "Parks and reserves",
    summary: "Discover Hamilton’s public parks, reserves and green spaces.",
    ids: ["parks", "reserves", "council-reserves"],
    map: true,
  },
  playgrounds: {
    title: "Playgrounds",
    summary: "Find published playground locations around Hamilton.",
    ids: ["playgrounds", "playgrounds-2026"],
    map: true,
  },
  facilities: {
    title: "Facilities",
    summary: "Explore published locations of Hamilton’s public amenities.",
    map: true,
  },
  infrastructure: {
    title: "Infrastructure",
    summary: "Explore published public infrastructure and geographic layers.",
    map: true,
  },
  environment: {
    title: "Environment",
    summary: "Explore mapped environmental features, scenarios and tree cover.",
  },
  "environment/flooding": {
    title: "Flood modelling",
    summary:
      "Inspect available modelled flood extents and source assumptions. Use Civil Defence channels for emergency warnings.",
    ids: ["flood-hazards"],
    map: true,
  },
  "environment/trees": {
    title: "Trees and canopy",
    summary:
      "Review published tree and canopy datasets and their survey dates.",
    ids: ["trees", "tree-canopy", "tree-protection"],
    map: true,
  },
  planning: {
    title: "Planning",
    summary:
      "Browse published planning layers and district plan geographic context.",
  },
  "planning/zoning": {
    title: "District plan zoning",
    summary:
      "Check planning coverage and follow the publisher for operative rules.",
    ids: ["district-zoning"],
    map: true,
  },
  waste: {
    title: "Waste and recycling",
    summary:
      "Find collection information, source coverage and the existing Hamilton Bin Day service.",
  },
  "waste/collection": {
    title: "Bin collection",
    summary:
      "Check rubbish, recycling and food scraps collection using the existing Hamilton Bin Day lookup.",
  },
  council: {
    title: "Council transparency",
    summary:
      "Find reporting and decision documents published by Hamilton City Council.",
  },
  "council/spending": {
    title: "Council spending",
    summary:
      "Find published financial reports and distinguish budgets, forecasts and actual expenditure.",
    ids: ["council-spending", "council-finance", "annual-reports"],
  },
  "council/procurement": {
    title: "Council procurement",
    summary:
      "Find the public procurement and tender evidence available for Hamilton.",
    ids: ["council-procurement", "procurement"],
  },
  "council/attendance": {
    title: "Member attendance",
    summary: "Find attendance evidence recorded in official meeting minutes.",
    ids: ["council-attendance", "attendance"],
  },
  "council/remuneration": {
    title: "Member remuneration",
    summary:
      "Find public remuneration determinations and published council reports.",
    ids: ["council-remuneration", "remuneration"],
  },
  "council/decisions": {
    title: "Council decisions",
    summary: "Find published council agendas, minutes and resolutions.",
    ids: ["council-decisions", "decisions"],
  },
  "council/official-information": {
    title: "Official information",
    summary:
      "Find published information and Hamilton City Council’s request guidance.",
    ids: ["council-official-information", "official-information"],
  },
  economy: {
    title: "Economy",
    summary:
      "Explore data and publisher evidence for Hamilton’s local economy.",
  },
  population: {
    title: "Population",
    summary:
      "Find estimates and census sources for Hamilton and check their geographic boundaries.",
  },
  housing: {
    title: "Housing",
    summary:
      "Find housing, construction and development statistics for Hamilton.",
  },
  suburbs: {
    title: "Suburbs",
    summary:
      "Browse Hamilton neighbourhoods and explore records with published suburb labels.",
    map: true,
  },
};

export const topicFor = (path: string): Topic | undefined =>
  Object.entries(topics).find(([id]) => id === path)?.[1];

export const pages = {
  ...Object.fromEntries(
    Object.entries(topics).map(([path, topic]) => [path, topic.title])
  ),
  explore: "Data explorer",
  datasets: "Datasets",
  compare: "Compare",
  map: "City map",
  downloads: "Downloads",
  developers: "Developers",
  "developers/api": "REST API",
  "developers/mcp": "MCP",
  "developers/cli": "CLI",
  "developers/sdk": "SDK",
  methodology: "Methodology",
  sources: "Sources",
  status: "Source status",
  about: "About",
  privacy: "Privacy",
  terms: "Terms",
  accessibility: "Accessibility",
  changelog: "Changelog",
};

export const pageName = (path: string) =>
  Object.entries(pages).find(([id]) => id === path)?.[1];

export const parkingSite = "https://hcc-parking.mynameistito.com";
export const repository = "https://github.com/mynameistito/hcc-data";

export const slug = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/\p{Mark}/gu, "")
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

export const label = (value: string) =>
  value
    .replaceAll(/[A-Z]/gu, (letter) => ` ${letter.toLowerCase()}`)
    .replaceAll(/[-_]+/gu, " ")
    .replace(/^./u, (letter) => letter.toUpperCase());
