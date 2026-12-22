# Read Hamilton data locally

Run `bun install --frozen-lockfile` and `bun run dev`. Open [interactive examples](http://localhost:3000/developers/api) or [the generated specification](http://localhost:3000/openapi.json).

1. Search `/api/v1/search?q=cycling`. Treat dataset discovery and approval to read observations separately.
2. Inspect `/api/v1/datasets/cycling-count` and its `/schema` and `/versions` subresources. Read attribution and limitations first.
3. Request `/records?limit=50`. Continue with the exact same options and the returned `meta.nextCursor` until null. Restart if the release version changes.
4. For bulk reuse check `permissions.export`. Keep the JSON envelope or preserve the CSV Link references with the data.

Calendar dates use Pacific/Auckland. Query ranges include the start and exclude the end. Release bounds describe reported observations and can span gaps. A missing result is unknown. Never interpolate coverage or infer money collected from the amount issued.
