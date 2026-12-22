import { parseArgs } from "node:util";

import { addUsage, estimate, usageSchema } from "./pricing.ts";
import type { Usage } from "./pricing.ts";
import {
  defaultAssumptions,
  demandTiers,
  historicalBackfill,
  steadyUsage,
  visitorTiers,
} from "./workload.ts";

const help = `Usage: bun scripts/costs/index.ts [options]
  --visitors N             Run a single visitor count (default: all four tiers)
  --mcp low|moderate|high  Run a single MCP demand tier (default: all three)
  --cache-hit F            Cache API hit fraction (default: 0.9)
  --rows-per-miss N        D1 rows scanned per dynamic miss (default: 120)
  --usd-to-nzd F           NZD per USD (illustrative default: 1.75)
  --gst F                  Tax fraction if applicable (default: 0)
  --budget-nzd N           Monthly budget to compare with project cost (default: 50)
  --r2-rate dec-2026|2027-new-rate  Select applicable R2 Standard PAYG rate
  --shared PATH            JSON object of other projects' metered account usage
  --project PATH           JSON object of measured meter values replacing scenario values
  --backfill PATH          JSON object replacing the historical backfill profile
  --shared-workers-plan    Treat the $5 Workers subscription as already funded
  --other-usd N            Project recurring USD for unmodelled services (default: 0)
  --json                   Include usage, rates, headroom and per-meter calculations
  --help                   Show this usage
`;

const numericInput = (
  value: string | undefined,
  fallback: number,
  name: string
) => {
  if (value === undefined) {
    return fallback;
  }

  const amount = Number(value);

  if (value.trim() === "" || !Number.isFinite(amount) || amount < 0) {
    throw new Error(`${name} must be a non-negative finite number.`);
  }

  return amount;
};

const readUsageFile = async (path: string | undefined, fallback: Usage = {}) =>
  path === undefined
    ? fallback
    : usageSchema.parse(await Bun.file(path).json());

const main = async () => {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      backfill: { type: "string" },
      "budget-nzd": { type: "string" },
      "cache-hit": { type: "string" },
      gst: { type: "string" },
      help: { type: "boolean" },
      json: { type: "boolean" },
      mcp: { type: "string" },
      "other-usd": { type: "string" },
      project: { type: "string" },
      "r2-rate": { type: "string" },
      "rows-per-miss": { type: "string" },
      shared: { type: "string" },
      "shared-workers-plan": { type: "boolean" },
      "usd-to-nzd": { type: "string" },
      visitors: { type: "string" },
    },
  });

  if (values.help === true) {
    console.log(help);

    return;
  }

  const visitors = numericInput(values.visitors, 0, "Visitors");

  const demand = demandTiers.filter(
    (tier) => values.mcp === undefined || tier === values.mcp
  );

  const cacheHitRate = numericInput(values["cache-hit"], 0.9, "Cache hit rate");

  const d1RowsPerMiss = numericInput(
    values["rows-per-miss"],
    120,
    "D1 rows per miss"
  );

  const usdToNzd = numericInput(values["usd-to-nzd"], 1.75, "NZD per USD");
  const gst = numericInput(values.gst, 0, "GST fraction");
  const budgetNzd = numericInput(values["budget-nzd"], 50, "NZD budget");
  const otherUsd = numericInput(values["other-usd"], 0, "Other recurring USD");
  const rate = values["r2-rate"] ?? "dec-2026";

  if (rate !== "dec-2026" && rate !== "2027-new-rate") {
    throw new Error("R2 rate must be dec-2026 or 2027-new-rate.");
  }

  if (!Number.isSafeInteger(visitors) || !Number.isSafeInteger(d1RowsPerMiss)) {
    throw new TypeError(
      "Visitors and rows per miss must be safe whole numbers."
    );
  }

  if (cacheHitRate > 1 || gst > 1 || usdToNzd === 0) {
    throw new Error(
      "Provide fractional cache and GST rates and a positive exchange rate."
    );
  }

  if (demand.length === 0) {
    throw new Error("MCP demand must be low, moderate or high.");
  }

  const [baseline, projectOverrides, backfill] = await Promise.all([
    readUsageFile(values.shared),
    readUsageFile(values.project),
    readUsageFile(values.backfill, historicalBackfill),
  ]);

  const assumptions = { ...defaultAssumptions, cacheHitRate, d1RowsPerMiss };
  const accountPlanUsd = 5;

  const projectPlanUsd =
    values["shared-workers-plan"] === true ? 0 : accountPlanUsd;

  const visitorCounts =
    values.visitors === undefined ? visitorTiers : [visitors];

  const toNzd = (usd: number) => usd * usdToNzd * (1 + gst);

  const scenarios = visitorCounts.flatMap((count) =>
    demand.map((tier) => {
      const { activity, usage } = steadyUsage(count, tier, assumptions);
      const steady = { ...usage, ...projectOverrides };
      const lines = estimate(steady, baseline, rate);

      const backfillLines = estimate(
        backfill,
        addUsage(baseline, steady),
        rate
      );

      const steadyUsd =
        projectPlanUsd +
        otherUsd +
        lines.reduce((sum, line) => sum + line.projectOverageUsd, 0);

      const accountUsd =
        accountPlanUsd +
        otherUsd +
        lines.reduce((sum, line) => sum + line.accountOverageUsd, 0);

      const backfillUsd = backfillLines.reduce(
        (sum, line) => sum + line.projectOverageUsd,
        0
      );

      const steadyNzd = toNzd(steadyUsd);
      const backfillMonthNzd = toNzd(steadyUsd + backfillUsd);

      if (
        !Number.isFinite(backfillMonthNzd) ||
        !Number.isFinite(accountUsd + backfillUsd)
      ) {
        throw new RangeError(
          "Usage or currency inputs exceed the supported numeric range."
        );
      }

      return {
        visitors: count,
        mcpDemand: tier,
        backfillNzd: toNzd(backfillUsd),
        accountWithBackfillUsd: accountUsd + backfillUsd,
        exceedsBudget: steadyNzd > budgetNzd,
        backfillMonthExceedsBudget: backfillMonthNzd > budgetNzd,
        activity,
        steadyUsd,
        steadyNzd,
        backfillUsd,
        backfillMonthNzd,
        accountUsd,
        lines,
        backfillLines,
      };
    })
  );

  if (values.json === true) {
    console.log(
      JSON.stringify(
        {
          pricingChecked: "2026-12-22",
          r2Rate: rate,
          assumptions,
          usdToNzd,
          gst,
          budgetNzd,
          accountPlanUsd,
          projectPlanUsd,
          otherUsd,
          baseline,
          projectOverrides,
          scenarios,
        },
        null,
        2
      )
    );

    return;
  }

  const money = new Intl.NumberFormat("en-NZ", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    useGrouping: false,
  });

  console.table(
    scenarios.map((scenario) => ({
      visitors: scenario.visitors,
      MCP: scenario.mcpDemand,
      "Steady USD": money.format(scenario.steadyUsd),
      "Steady NZD": money.format(scenario.steadyNzd),
      "Extra backfill USD": money.format(scenario.backfillUsd),
      "Backfill month NZD": money.format(scenario.backfillMonthNzd),
      "Steady over budget": scenario.exceedsBudget,
      "Backfill month over budget": scenario.backfillMonthExceedsBudget,
    }))
  );
  console.log(
    `Workers Paid, R2 ${rate}, ${usdToNzd} NZD/USD, ${gst * 100}% GST, NZD ${budgetNzd} budget. Use --json for meter details.`
  );
};

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
