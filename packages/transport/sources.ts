import type { WarehouseSource } from "./warehouse.ts";

export const sources = {
  "cycling-count": {
    itemId: "9ff64b7dd9f2474684fc0bbf9cd42c13",
    operation: "get_cycling_count",
    publisherTable: "Cycling_Count",
  },
  "hire-routes": {
    itemId: "6c183f7c9bb247f0804e69599d84021e",
    operation: "get_hiredevice_route",
    publisherTable: "HireDevice_Route",
  },
  "hire-status": {
    itemId: "31a78346add6458097dd0a78b55e4db2",
    operation: "get_hiredevice_status_change",
    publisherTable: "HireDevice_Status_Change",
  },
  "hire-trips": {
    itemId: "a89fa6e2b7304613a2599bf0671994c1",
    operation: "get_hiredevice_trip",
    publisherTable: "HireDevice_Trip",
  },
  parking: {
    itemId: "4600eb7ef8434183ab9020a2f487dd36",
    operation: "get_parking_infringement",
    publisherTable: "Parking_Infringement",
  },
  "pedestrian-count": {
    itemId: "1ab4324a65bd41c2b037ddd625471d93",
    operation: "get_Pedestrian_count",
    publisherTable: "Pedestrian_Count",
  },
  "traffic-detectors": {
    itemId: "363fa953fc014ea393b2d5b01ec1710f",
    operation: "get_traffic_signal_detector_count",
    publisherTable: "Traffic_Signal_Detector_Count",
  },
  "traffic-links": {
    itemId: "3898176194c643cbbc44df75cbe72fed",
    operation: "get_traffic_link_stats",
    publisherTable: "Traffic_Link_Stats",
  },
  "traffic-routes": {
    itemId: "bfb1096c9e274a90b4c7ac73a87537d5",
    operation: "get_traffic_route_stats",
    publisherTable: "Traffic_Route_Stats",
  },
} as const satisfies Record<string, WarehouseSource & { itemId: string }>;

export const reviewedSources = [
  "parking",
  "pedestrian-count",
  "cycling-count",
  "traffic-detectors",
  "hire-trips",
] as const;

export type ReviewedSource = (typeof reviewedSources)[number];

export const transportWindows = {
  historicalParking: { endBefore: "2022-04-08", startDate: "2022-04-01" },
  historicalTravel: { endBefore: "2020-10-08", startDate: "2020-10-01" },
  recent: { endBefore: "2026-12-17", startDate: "2026-12-10" },
} as const;
