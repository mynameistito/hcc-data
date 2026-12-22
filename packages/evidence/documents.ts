import type { Row } from "../core/types.ts";
import {
  council,
  councilTerms,
  hamilton,
  reviewedOn,
  snapshot,
} from "./snapshot.ts";

const councilSite = "https://hamilton.govt.nz";
const annualReport = `${councilSite}/assets/Uploads/Documents/2025-2026-Annual-Report.pdf`;
const annualReports = `${councilSite}/your-city/data-and-statistics/understanding-your-council/annual-reports/`;
export const kerbsideGuide = `${councilSite}/fight-the-landfill/kerbside-collection`;
export const holidayNotice = `${councilSite}/your-council/news/holiday-reminder-changes-to-hamiltons-kerbside-collections`;
const councilHub = `${councilSite}/your-city/data-and-statistics/council-decisions-and-information-hub`;

type DocumentKind = "report" | "plan" | "notice" | "index" | "lookup";

type Subject = "council" | "economy" | "housing" | "environment" | "waste";

interface DocumentRow extends Row {
  id: string;
  name: string;
  topic: string;
  kind: DocumentKind;
  description: string;
  publisher: string;
  sourceUrl: string;
  geography: string;
  period: string | null;
  publishedOn: string | null;
  reviewedOn: string;
}

type DocumentEntry = Pick<
  DocumentRow,
  "id" | "name" | "topic" | "kind" | "description" | "sourceUrl"
> &
  Partial<
    Pick<DocumentRow, "publisher" | "geography" | "period" | "publishedOn">
  >;

const catalogue: Record<
  Subject,
  { name: string; sourceUrl: string; entries: DocumentEntry[] }
> = {
  council: {
    name: "Council documents and decisions",
    sourceUrl: councilHub,
    entries: [
      {
        id: "annual-report-2025-26-finance",
        name: "2025/26 Annual Report financial statements",
        topic: "spending revenue expenditure debt rates",
        kind: "report",
        description:
          "Audited financial statements and notes. Check the audit opinion and distinguish actuals from budget and restated comparatives.",
        sourceUrl: `${annualReport}#page=208`,
        period: "2025/26",
      },
      {
        id: "annual-reports",
        name: "Annual reports archive",
        topic:
          "spending audited financial statements operating expenditure capital expenditure",
        kind: "index",
        description: "Find full annual reports and their shorter summaries.",
        sourceUrl: annualReports,
      },
      {
        id: "annual-plan-2026-27",
        name: "2026/27 Annual Plan",
        topic: "spending budget rates revenue debt",
        kind: "plan",
        description:
          "Prospective financial statements, funding and rating information.",
        sourceUrl: `${councilSite}/assets/Uploads/Documents/2026-2027-Annual-Plan.pdf`,
        period: "2026/27",
      },
      {
        id: "long-term-plan",
        name: "Long-Term Plan and amendments",
        topic: "spending budget rates debt infrastructure major projects",
        kind: "index",
        description:
          "Find the adopted 2024–34 plan, its amendments and the next consultation timetable.",
        sourceUrl: `${councilSite}/strategies-plans-and-projects/long-term-plan/`,
      },
      {
        id: "procurement",
        name: "Procurement and tenders",
        topic: "procurement suppliers contracts",
        kind: "index",
        description:
          "Council procurement policies and links to the Government Electronic Tenders Service.",
        sourceUrl: `${councilSite}/your-council/work-for-council/procurement-and-tenders/`,
      },
      {
        id: "gets-34428029",
        name: "Credit rating agency contract award",
        topic: "procurement contracts awarded",
        kind: "notice",
        description:
          "A linked award example from the Government Electronic Tenders Service.",
        sourceUrl:
          "https://www.gets.govt.nz/HamCC/ExternalTenderDetails.htm?id=34428029",
      },
      {
        id: "attendance",
        name: "Elected and appointed member attendance",
        topic: "attendance governance elected members committees",
        kind: "index",
        description:
          "Attendance tables for council and committee meetings. Other duties and partial attendance require further context.",
        sourceUrl: `${councilHub}/elected-and-appointed-member-attendance`,
      },
      {
        id: "remuneration",
        name: "Council remuneration information",
        topic: "remuneration pay grades salary",
        kind: "index",
        description: "Council staff pay grades and schedules.",
        sourceUrl: `${councilSite}/your-city/data-and-statistics/understanding-your-council/remuneration-data/`,
      },
      {
        id: "meetings",
        name: "Council meetings and decisions",
        topic: "decisions agendas minutes resolutions committees",
        kind: "index",
        description:
          "Search Council meetings and follow their agendas and minutes.",
        sourceUrl: `${councilSite}/your-council/meetings/calendar`,
      },
      {
        id: "released-resolutions",
        name: "Released public-excluded resolutions",
        topic: "decisions resolutions public excluded",
        kind: "index",
        description: "Find material the Council has subsequently released.",
        sourceUrl: `${councilHub}/public-excluded-resolutions`,
      },
      {
        id: "official-information",
        name: "Published official information responses",
        topic: "official information lgoima oia",
        kind: "index",
        description: "Search Council's published responses by year or keyword.",
        sourceUrl: `${councilSite}/do-it-online/request-it/browse-official-information-act-requests`,
      },
      {
        id: "consultations",
        name: "Have Your Say consultations",
        topic: "consultation community engagement projects",
        kind: "index",
        description: "Find open and past consultations.",
        sourceUrl: "https://haveyoursay.hamilton.govt.nz/",
      },
      {
        id: "projects",
        name: "Council strategies, plans and projects",
        topic: "major projects infrastructure development",
        kind: "index",
        description: "Browse Council's plans and major projects.",
        sourceUrl: `${councilSite}/strategies-plans-and-projects`,
      },
    ],
  },
  economy: {
    name: "Hamilton economy evidence",
    sourceUrl: `${councilSite}/your-city/our-citys-economy/economic-data-and-reports/`,
    entries: [
      {
        id: "economic-reports",
        name: "Hamilton economic data and reports",
        topic: "gdp employment business locations economic growth",
        kind: "index",
        description:
          "Council economic reports and dashboards with data from multiple publishers, including Stats NZ and Infometrics.",
        sourceUrl: `${councilSite}/your-city/our-citys-economy/economic-data-and-reports/`,
      },
    ],
  },
  housing: {
    name: "Hamilton housing evidence",
    sourceUrl: `${councilSite}/your-city/data-and-statistics/understanding-our-economy/housing-and-business-assessment-monitoring`,
    entries: [
      {
        id: "housing-business-monitoring",
        name: "Housing and Business Assessment monitoring",
        topic: "development housing affordability infill greenfield consents",
        kind: "index",
        description:
          "Council monitoring of housing completions, development capacity and affordability with Infometrics inputs.",
        sourceUrl: `${councilSite}/your-city/data-and-statistics/understanding-our-economy/housing-and-business-assessment-monitoring`,
      },
      {
        id: "local-housing-statistics",
        name: "Local Housing Statistics dashboard guidance",
        topic: "housing affordability rent sales consents",
        kind: "index",
        description:
          "Explains the national dashboard's territorial authority breakdowns and links to its data.",
        sourceUrl:
          "https://www.hud.govt.nz/stats-and-insights/local-housing-statistics/about-the-local-housing-statistics-dashboard",
        publisher: "Ministry for Cities, Environment, Regions and Transport",
        geography: "New Zealand territorial authorities",
      },
    ],
  },
  environment: {
    name: "Hamilton environment evidence",
    sourceUrl: `${councilSite}/your-city/data-and-statistics/understanding-our-city/emissions-profile/`,
    entries: [
      {
        id: "climate-statement-2025-26",
        name: "Our Climate Statement 2025/26",
        topic:
          "climate operational emissions citywide greenhouse gas inventory",
        kind: "report",
        description:
          "Council operations and citywide inventories have different scopes. The revised citywide method limits comparisons with previous inventories.",
        sourceUrl: `${councilSite}/assets/Uploads/Documents/Our-Climate-Statement-2025-26.pdf`,
        period: "2025/26",
      },
      {
        id: "air-quality-baseline",
        name: "Hamilton air quality hot-spot baseline study",
        topic: "air pollution pm10 pm2.5 monitoring modelling",
        kind: "report",
        description:
          "Waikato Regional Council technical report 25/24 prepared by WSP. Includes monitored results and modelled estimates for selected sites.",
        sourceUrl: "https://www.waikatoregion.govt.nz/assets/WRC/TR202524.pdf",
        publisher: "Waikato Regional Council",
        geography: "Selected sites in Hamilton",
        period: "2024 baseline",
      },
      {
        id: "regional-environment-monitoring",
        name: "Waikato environmental monitoring",
        topic: "air quality water river rainfall monitoring",
        kind: "index",
        description:
          "Regional monitoring by site, including provisional observations.",
        sourceUrl:
          "https://www.waikatoregion.govt.nz/environment/envirohub/environmental-maps-and-data/",
        publisher: "Waikato Regional Council",
        geography: "Waikato region",
      },
    ],
  },
  waste: {
    name: "Hamilton kerbside and waste evidence",
    sourceUrl: kerbsideGuide,
    entries: [
      {
        id: "kerbside-lookup",
        name: "Council kerbside collection and bin day lookup",
        topic: "waste bins recycling collection schedule",
        kind: "lookup",
        description:
          "Check which bins to put out and when using Council's address finder.",
        sourceUrl: kerbsideGuide,
        geography: "Eligible Hamilton kerbside collection area",
      },
      {
        id: "bin-sorter",
        name: "Fight the Landfill bin sorter",
        topic: "waste recycling bin types reuse",
        kind: "lookup",
        description:
          "Look up how to dispose of an item using Council's sorter.",
        sourceUrl: `${councilSite}/fight-the-landfill`,
      },
      {
        id: "waste-management-plan",
        name: "Waste Management and Minimisation Plan 2024–2030",
        topic: "waste strategy assessment landfill minimisation",
        kind: "plan",
        description: "Council waste strategy, scope and reduction targets.",
        sourceUrl: `${councilSite}/assets/Uploads/Documents/Strategies/Waste-Management-and-Minimisation-Plan-2024-Web-version-FINAL.pdf`,
        period: "2024–2030",
      },
      {
        id: "waste-performance-2025-26",
        name: "2025/26 Annual Report rubbish and recycling performance",
        topic: "waste recycling diversion landfill illegal dumping",
        kind: "report",
        description:
          "Council service measures including resource recovery and reported dumping.",
        sourceUrl: `${annualReport}#page=195`,
        period: "2025/26",
      },
      {
        id: "holiday-notice-2026-27",
        name: "2026/27 Christmas and New Year kerbside changes",
        topic: "waste christmas new year holiday collections",
        kind: "notice",
        description:
          "Dated Council notice for the Christmas and New Year collection changes.",
        sourceUrl: holidayNotice,
        period: "2026/27 festive period",
        publishedOn: "2026-12-14",
      },
    ],
  },
};

const documentRows = Object.entries(catalogue).map(
  ([category, { name, sourceUrl, entries }]) => ({
    category,
    name,
    sourceUrl,
    rows: entries.map((entry): DocumentRow => ({
      reviewedOn,
      publisher: council,
      geography: hamilton,
      period: null,
      publishedOn: null,
      ...entry,
    })),
  })
);

export const documentSnapshots = documentRows.map(
  ({ category, name, rows, sourceUrl }) =>
    snapshot(
      {
        id: `${category}-evidence`,
        description:
          "Reviewed links to selected official reports, notices and source pages.",
        publisher: council,
        endpoint: sourceUrl,
        type: "document-index",
        licence: null,
        licenceEvidence:
          "Editorial index of official source links and HCC-Data descriptions.",
        references: [councilTerms],
        attribution: "Publisher credited on each linked item",
        caveats: [
          "Follow each original source for its contents and reuse terms.",
        ],
        units: "documents",
        keys: ["id"],
        privacy: "public",
        permissions: { web: true, api: true, mcp: true, export: true },
        category,
        name,
        sourceUrl,
      },
      rows,
      "Selected reviewed links"
    )
);

const searchWords = (value: string) =>
  value
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLocaleLowerCase("en-NZ")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

const searchableDocuments = documentRows.flatMap(({ category, rows }) =>
  rows.map((row) => ({
    category,
    row,
    words: searchWords(
      [
        row.id,
        row.name,
        row.topic,
        row.kind,
        row.description,
        row.publisher,
        row.geography,
        row.period,
      ].join(" ")
    ),
  }))
);

export const searchEvidence = (
  query: string,
  category?: Subject
): DocumentRow[] => {
  const terms = searchWords(query);

  return searchableDocuments.flatMap((entry) =>
    (!category || entry.category === category) &&
    terms.every((term) => entry.words.some((word) => word.startsWith(term)))
      ? [{ ...entry.row }]
      : []
  );
};
