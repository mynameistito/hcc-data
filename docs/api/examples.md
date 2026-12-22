# Examples

```sh
curl 'http://localhost:3000/api/v1/parking/summary?startDate=2022-04-01&endDate=2022-04-02'
curl 'http://localhost:3000/api/v1/datasets/playgrounds/records?suburb=Hamilton%20East'
curl -H 'Content-Type: application/json' -d '{"dataset":"pedestrian-count","groupBy":["date"],"aggregate":"sum","measure":"count"}' http://localhost:3000/api/v1/query
curl 'http://localhost:3000/api/v1/datasets/cycling-count/downloads?format=csv&grain=month'
```

```ts
import { createHccClient } from "./packages/sdk/index.ts";

const client = createHccClient({ origin: "http://localhost:3000" });
const result = await client.parking.summary({
  startDate: "2022-04-01",
  endDate: "2022-04-02",
});
```

The SDK parking helper returns the sum of the issued amount in the value field. The REST summary also reports notice count and number of released daily rows. The cycling download contains approved observation intervals, with no implied completeness for a calendar month.
