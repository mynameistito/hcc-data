import type { Dataset, Release } from "../core/types.ts";
import { documentSnapshots } from "./documents.ts";
import { statisticalSnapshots } from "./statistics.ts";
import { wasteSnapshot } from "./waste.ts";

export { searchEvidence } from "./documents.ts";

export {
  binsByWeek,
  createKerbsideCalendar,
  findKerbsideHolidayChange,
  wasteLinks,
} from "./waste.ts";

export type { ConfirmedCollection } from "./waste.ts";

const snapshots = [
  ...documentSnapshots,
  ...statisticalSnapshots,
  wasteSnapshot,
];

export const datasets: Dataset[] = snapshots.map(({ dataset }) => dataset);
export const releases: Release[] = snapshots.map(({ release }) => release);
