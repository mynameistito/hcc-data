import { z } from "zod";

import type { Cell, Row } from "../../packages/core/types.ts";
import { queryUrl } from "../../packages/sources/arcgis.ts";
import { approvedSource, label, number, requireFields } from "./features.ts";
import {
  attributes,
  countResponse,
  getCount,
  request,
  sequence,
} from "./requests.ts";

const minimumGroupSize = 10;

const statisticalRow = z.object({ attributes });

const aggregateResponse = z.object({
  features: z.array(statisticalRow).min(1),
  exceededTransferLimit: z.boolean().optional(),
});

type StatisticalRow = z.output<typeof statisticalRow>;

const validatedCount = (row: StatisticalRow): number => {
  const count = number(row.attributes.n);

  if (count === null || count < 0 || !Number.isSafeInteger(count)) {
    throw new Error("Unexpected count statistic");
  }

  return count;
};

const groups = async (
  id: string,
  groupExpression: string,
  fieldNames: string[],
  where = "1=1"
): Promise<StatisticalRow[]> => {
  const source = approvedSource(id);
  requireFields(source, fieldNames);

  if (!source.observed.statistics) {
    throw new Error(`${id}: grouped statistics unsupported`);
  }

  const result = await request(
    queryUrl(source.definition, {
      groupByFieldsForStatistics: groupExpression,
      outStatistics: JSON.stringify([
        {
          statisticType: "count",
          onStatisticField: source.key,
          outStatisticFieldName: "n",
        },
      ]),
      returnGeometry: "false",
      where,
    }),
    aggregateResponse
  );

  if (result.exceededTransferLimit === true) {
    throw new Error(`${id}: grouped statistics were empty or truncated`);
  }

  const expected = await getCount(source.definition, where);

  if (
    result.features.reduce((total, row) => total + validatedCount(row), 0) !==
    expected
  ) {
    throw new Error(
      `${id}: grouped statistics did not reconcile to source count`
    );
  }

  return result.features;
};

const releaseYear = (value: Cell | undefined): number | null => {
  const year = number(value);

  const currentYear = Number(
    new Intl.DateTimeFormat("en-NZ", {
      year: "numeric",
      timeZone: "Pacific/Auckland",
    }).format(new Date())
  );

  if (year === null || !Number.isInteger(year)) {
    return null;
  }

  return year >= 1900 && year < currentYear ? year : null;
};

const qualifiedRows = <T extends Row>(rows: T[]): T[] =>
  rows.filter(
    ({ count }) => z.number().min(minimumGroupSize).safeParse(count).success
  );

export const complaints = async (): Promise<Row[]> => {
  const yearField = "Dog_Complaint_Year";
  const rows = await groups("dog-complaints", yearField, [yearField]);

  return qualifiedRows(
    rows.flatMap((row) => {
      const year = releaseYear(row.attributes[yearField]);

      return year === null
        ? []
        : [{ date: `${year}-01-01`, count: validatedCount(row) }];
    })
  );
};

export const annualEvents = async (
  id: string,
  field: string
): Promise<Row[]> => {
  const rows = await groups(id, `EXTRACT(YEAR FROM ${field})`, [field]);

  if (!rows.every((row) => "EXPR_1" in row.attributes)) {
    throw new Error(`${id}: ArcGIS year grouping field changed`);
  }

  return qualifiedRows(
    rows.flatMap((row) => {
      const year = releaseYear(row.attributes.EXPR_1);

      return year === null
        ? []
        : [{ date: `${year}-01-01`, count: validatedCount(row) }];
    })
  );
};

const distinctCount = async (
  id: string,
  field: string,
  where: string
): Promise<number> => {
  const source = approvedSource(id);
  requireFields(source, [field]);

  const payload = await request(
    queryUrl(source.definition, {
      where,
      outFields: field,
      returnCountOnly: "true",
      returnDistinctValues: "true",
      returnGeometry: "false",
    }),
    countResponse
  );

  return payload.count;
};

export const registrations = async (): Promise<Row[]> => {
  const id = "dog-registrations";
  const source = approvedSource(id);
  requireFields(source, [
    "Effective_Flag",
    "Registration_From",
    "Registration_To",
  ]);

  const finalYear =
    Number(
      new Intl.DateTimeFormat("en-NZ", {
        year: "numeric",
        timeZone: "Pacific/Auckland",
      }).format(new Date())
    ) - 1;

  const startingYear = 2000;

  const years = Array.from(
    { length: finalYear - startingYear + 1 },
    (_, index) => startingYear + index
  );

  const rows = await sequence(years, async (year) => {
    const date = `${year}-06-30`;
    const where = `Dog_Number IS NOT NULL AND Effective_Flag = 'Y' AND Registration_From < DATE '${year}-07-01' AND Registration_To >= DATE '${date}'`;
    const count = await distinctCount(id, "Dog_Number", where);

    return { date, count };
  });

  return qualifiedRows(rows);
};

export const foodPremises = async (): Promise<Row[]> => {
  const id = "food-premises";
  const source = approvedSource(id);
  const where = "Status = 'Active' AND Account_Number IS NOT NULL";

  const rows = await groups(
    id,
    "Premise_Type",
    ["Status", "Premise_Type", "Account_Number"],
    where
  );

  const distinct = await distinctCount(id, "Account_Number", where);
  const count = rows.reduce((total, row) => total + validatedCount(row), 0);

  if (distinct !== count || count > (source.observed.count ?? 0)) {
    throw new Error("Active food premise account numbers are not unique");
  }

  return qualifiedRows(
    rows.map((row) => ({
      name: label(row.attributes.Premise_Type) ?? "Type unrecorded",
      count: validatedCount(row),
    }))
  );
};

export const foodVerifications = async (): Promise<Row[]> => {
  const id = "food-verifications";
  const { definition } = approvedSource(id);
  const link = "Food_Premise_Account_Number";
  const withLink = `${link} IS NOT NULL`;

  const [linkedActions, linkedAccounts] = await Promise.all([
    getCount(definition, withLink),
    distinctCount(id, link, withLink),
  ]);

  if (linkedAccounts <= 0 || linkedAccounts > linkedActions) {
    throw new Error("Food verification account counts are inconsistent");
  }

  process.stdout.write(
    `Food verification links: ${linkedActions} action rows with ${linkedAccounts} distinct non-null account values.\n`
  );

  const rows = await groups(
    id,
    "EXTRACT(YEAR FROM Completed_Date),Action_Description",
    ["Completed_Date", "Action_Description"],
    "Completed_Date IS NOT NULL"
  );

  if (!rows.every((row) => "EXPR_1" in row.attributes)) {
    throw new Error("ArcGIS food verification year field changed");
  }

  return qualifiedRows(
    rows.flatMap((row) => {
      const year = releaseYear(row.attributes.EXPR_1);

      return year === null
        ? []
        : [
            {
              date: `${year}-01-01`,
              action:
                label(row.attributes.Action_Description) ?? "Action unrecorded",
              count: validatedCount(row),
            },
          ];
    })
  );
};
