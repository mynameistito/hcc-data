import { parseArgs } from "node:util";

import { z } from "zod";

import { createHccClient, HccError } from "../../packages/sdk/index.ts";
import type {
  Dataset,
  HccClient,
  HccResult,
  Metadata,
  Row,
} from "../../packages/sdk/index.ts";
import { startStdio } from "../mcp/stdio.ts";

const help = `Usage: hcc-data <command> [options]

  datasets list
  datasets search <term>
  datasets inspect <id>
  parking summary [--period 30d]
  traffic intersections
  suburbs list
  suburbs show <name>
  compare <suburb> <suburb> [--period 30d]
  export <id> [--format csv|json]
  status
  mcp

Options
  --format table|json|csv    Default: table (CSV for export)
  --origin <url>            Overrides HCC_DATA_ORIGIN (default http://localhost:3000)
  --help, -h                Show help
`;

export class UsageError extends Error {
  override name = "UsageError";
}

interface Output {
  result: HccResult<Dataset | Row | OutputList>;
  rows: Row[];
  details?: Metadata[];
}

type OutputList = (Dataset | Row | HccResult<Row[]>)[];

interface Command {
  args: number;
  run: (
    client: HccClient,
    args: string[],
    range: () => Range
  ) => Promise<Output>;
  period?: boolean;
}

interface Range {
  startDate: string;
  endDate: string;
}

const hamiltonDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Pacific/Auckland",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const dateRange = (period: string, now: Date): Range => {
  if (!/^\d{1,4}d$/u.test(period)) {
    throw new UsageError("Use --period <days>d, for example --period 30d.");
  }

  const days = Number(period.slice(0, -1));

  if (days < 1 || days > 3660) {
    throw new UsageError("Choose a period from 1 to 3,660 days.");
  }

  const endDate = hamiltonDate.format(now);
  const start = new Date(endDate);
  start.setUTCDate(start.getUTCDate() - days);

  return { startDate: start.toISOString().slice(0, 10), endDate };
};

const rowOutput = (result: HccResult<Row[]>): Output => ({
  result,
  rows: result.data,
});

const catalogueOutput = (result: HccResult<Dataset[]>): Output => ({
  result,
  rows: result.data.map(({ id, name, category, status }) => ({
    id,
    name,
    category,
    status,
  })),
});

const suburbSlug = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/\p{Mark}/gu, "")
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

const compareSuburbs = async (
  client: HccClient,
  args: string[],
  range: () => Range
) => {
  const selection = range();

  const profiles = await Promise.all(
    args.map(async (name) => await client.getSuburb(suburbSlug(name)))
  );

  const suburbs = profiles.map(({ data }) => {
    const name = z
      .string()
      .min(1)
      .safeParse(data.name ?? data.suburb);

    if (!name.success) {
      throw new HccError("A suburb profile has no published name.", {
        code: "INVALID_RESPONSE",
      });
    }

    return name.data;
  });

  const result = await client.compare(
    suburbs.map((suburb) => ({
      ...selection,
      dataset: "parking-suburbs",
      aggregate: "sum",
      measure: "count",
      filters: { name: suburb.toUpperCase() },
      groupBy: ["name"],
    }))
  );

  return {
    result,
    details: result.data.map(({ meta }) => meta),
    rows: result.data.map(({ data }, index) => ({
      suburb: suburbs[index] ?? "",
      tickets: data[0]?.value ?? null,
    })),
  };
};

const commands = new Map<string, Command>(
  Object.entries({
    "datasets list": {
      args: 0,
      run: async (client) => catalogueOutput(await client.listDatasets()),
    },
    "datasets search": {
      args: 1,
      run: async (client, [term = ""]) =>
        catalogueOutput(await client.searchDatasets(term)),
    },
    "datasets inspect": {
      args: 1,
      run: async (client, [id = ""]) => {
        const result = await client.getDataset(id);

        const {
          name,
          category,
          status,
          licence,
          sourceUrl,
          fields,
          units,
          caveats,
        } = result.data;

        return {
          result,
          rows: [
            {
              id,
              name,
              category,
              status,
              licence,
              sourceUrl,
              units,
              fields: fields.join(", "),
              caveats: caveats.join(" "),
            },
          ],
        };
      },
    },
    "parking summary": {
      args: 0,
      period: true,
      run: async (client, _args, range) =>
        rowOutput(await client.parking.summary(range())),
    },
    "traffic intersections": {
      args: 0,
      run: async (client) => rowOutput(await client.trafficIntersections()),
    },
    "suburbs list": {
      args: 0,
      run: async (client) => {
        const data: Row[] = [];
        let meta: Metadata = {};

        for await (const page of client.recordPages("suburbs", {
          limit: 100,
        })) {
          data.push(...page.data);
          ({ meta } = page);
        }

        return rowOutput({ data, meta });
      },
    },
    "suburbs show": {
      args: 1,
      run: async (client, [name = ""]) => {
        const result = await client.getSuburb(suburbSlug(name));

        return { result, rows: [result.data] };
      },
    },
    compare: { args: 2, period: true, run: compareSuburbs },
    status: {
      args: 0,
      run: async (client) => {
        const catalogue = await client.listDatasets();

        const data = catalogue.data.map(
          ({ id, status, lastSuccess, expectedInterval }) => ({
            id,
            status,
            lastSuccess: lastSuccess ?? null,
            expectedInterval: expectedInterval ?? null,
          })
        );

        return rowOutput({ ...catalogue, data });
      },
    },
  } satisfies Record<string, Command>)
);

type CliResult =
  | { format: "help"; output: string }
  | { format: "stdio" }
  | { format: "download"; output: Uint8Array }
  | { format: "table" | "csv" | "json"; output: Output };

const parse = (args: string[]) => {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        format: { type: "string" },
        help: { type: "boolean", short: "h" },
        origin: { type: "string" },
        period: { type: "string" },
      },
    });
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : "Invalid command arguments."
    );
  }
};

const outputFormat = (format: string) => {
  if (format === "table" || format === "csv" || format === "json") {
    return format;
  }

  throw new UsageError("Choose table, csv or json for --format.");
};

const exportDataset = async (
  client: HccClient,
  id: string,
  format: string
): Promise<CliResult> => {
  if (format !== "csv" && format !== "json") {
    throw new UsageError("Use --format csv or --format json with export.");
  }

  return {
    format: "download",
    output: new Uint8Array(await client.download(id, format)),
  };
};

const resolveCommand = (positionals: string[], hasPeriod: boolean) => {
  const [first = "", second = ""] = positionals;
  const compound = `${first} ${second}`;
  const name = commands.has(compound) ? compound : first;
  const command = commands.get(name);
  const operands = positionals.slice(name === compound ? 2 : 1);

  if (
    !command ||
    operands.length !== command.args ||
    (hasPeriod && command.period !== true)
  ) {
    throw new UsageError("Invalid command or arguments. Run hcc-data --help.");
  }

  return { command, operands };
};

export const execute = async (
  args: string[],
  origin?: string,
  now = new Date()
): Promise<CliResult> => {
  const { values, positionals } = parse(args);

  if (!args.length || values.help === true) {
    return { format: "help", output: help };
  }

  const clientOrigin = values.origin ?? origin;
  const [first = "", second = ""] = positionals;
  const hasPeriod = values.period !== undefined;

  if (first === "mcp") {
    if (positionals.length !== 1 || hasPeriod || values.format !== undefined) {
      throw new UsageError("Use hcc-data mcp with an optional --origin.");
    }

    await startStdio({ origin: clientOrigin });

    return { format: "stdio" };
  }

  const client = createHccClient({ origin: clientOrigin });

  if (first === "export" && positionals.length === 2 && !hasPeriod) {
    return await exportDataset(client, second, values.format ?? "csv");
  }

  const format = outputFormat(values.format ?? "table");
  const { command, operands } = resolveCommand(positionals, hasPeriod);

  return {
    format,
    output: await command.run(client, operands, () =>
      dateRange(values.period ?? "30d", now)
    ),
  };
};

export const exitCode = (error: Error) => {
  if (error instanceof UsageError || error instanceof TypeError) {
    return 2;
  }

  if (error instanceof HccError) {
    if (error.code === "INVALID_DATASET_ID") {
      return 2;
    }

    return error.status === 404 ? 3 : 1;
  }

  return 1;
};
