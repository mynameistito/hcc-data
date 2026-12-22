# Local Lighthouse audit

Lighthouse 13.9.1 audited the existing production-like preview at `http://localhost:3000` on 22 December 2026, 20:21–20:22 NZDT. The CLI ran locally with Node.js 24.22.1 and Playwright's headless Chrome for Testing 161.0.8219.4. The host was Windows 11 Pro build 26300 on an AMD Ryzen 7 7700 with 16 logical processors. The temporary install used Bun 1.5.0 under `.git/lighthouse-work`. Both routes returned HTTP 200. All four CLI runs exited 0 and reported no Lighthouse runtime errors or run warnings.

Each route received one mobile navigation audit per condition. The default Lighthouse simulation used a 412 × 823 viewport, device pixel ratio 1.75, 150 ms round trip, 1,638.4 kbps throughput and 4× CPU slowdown. The local-only condition also blocked HTTPS requests in Lighthouse and set Chromium host resolution to allow localhost only. The default home preview fetched four OpenStreetMap tiles as part of rendering the page. The local-only run recorded zero transferred bytes for the blocked tile requests. No remote audit service was used.

## Results

| Metric | Home, local only | Parking, local only | Home, default | Parking, default |
| --- | --: | --: | --: | --: |
| Performance | 87 | 94 | 75 | 91 |
| Accessibility | 100 | 100 | 100 | 100 |
| Best Practices | 100 | 96 | 100 | 96 |
| SEO | 100 | 100 | 100 | 100 |
| Agentic Browsing | 100 | 100 | 100 | 100 |
| First Contentful Paint | 2.41 s | 2.28 s | 2.42 s | 2.30 s |
| Largest Contentful Paint | 2.41 s | 2.28 s | 2.42 s | 2.30 s |
| Speed Index | 4.23 s | 2.67 s | 4.53 s | 2.30 s |
| Total Blocking Time | 277 ms | 156 ms | 702 ms | 236 ms |
| Cumulative Layout Shift | 0.00014 | 0.00080 | 0.00014 | 0.00080 |
| Observed initial server response | 15 ms | 13 ms | 42 ms | 15 ms |
| Total transferred data | 2,468,744 B | 1,614,470 B | 2,576,105 B | 1,614,486 B |

Home is `/` and Parking is `/datasets/parking`. Raw reports remain locally in `.git/lighthouse-work` as `home.json`, `parking.json`, `home-local.json` and `parking-local.json`.

## Improvement priorities

1. Defer the site's interactive map until it is visible or requested. The home route fetched 1,036,099 bytes for MapLibre JavaScript. Both routes loaded the 71,497-byte map stylesheet in the render-blocking path, although Parking did not fetch the full MapLibre bundle.
2. Load only the ECharts modules each chart needs and defer below-the-fold charts. Both routes fetched the same 512,485-byte ECharts script and a 495,765-byte shared script. Local-only Lighthouse estimated 1,137 KiB of unused JavaScript on Home and 670 KiB on Parking during navigation.
3. Verify compression for HTML and static assets in the deployment target. Lighthouse reported uncompressed root documents for both preview routes. The measured documents transferred approximately 208 KiB on Home and 138 KiB on Parking.
4. Reproduce the Chrome DevTools content security policy issue on Parking and capture its directive and resource. Lighthouse reported the issue in both conditions, with no resource details in the audit. Preserve the policy while fixing the offending load.

## Limits

Concurrent Playwright processes and browser workers were observed on the host while the audits were prepared. Their CPU use and traffic on the shared preview were uncontrolled. The differences between conditions include run-to-run variability and cannot isolate the cost of external tiles. One run per route and condition establishes a lab baseline. Repeat the measurements on a quiet host and use several runs per route before comparing performance changes. Localhost latency and asset compression are specific to the preview. The automated accessibility score covers Lighthouse's checks on the initial route view. This navigation audit does not measure field Core Web Vitals, user interactions, deployment behaviour or additional routes.

## Follow-up after the production rebuild

At 20:27 NZDT, the same local Lighthouse and Chrome versions audited each route once with the default mobile settings. The rebuild deferred map and chart loading and configured Zod to use its JIT-less mode under the content security policy. Playwright was held until both reports were written. Both audits exited 0, recorded no runtime errors or warnings, and made no external requests. The reports are `.git/lighthouse-work/home-rebuilt.json` and `.git/lighthouse-work/parking-rebuilt.json`.

| Metric                           | Home, rebuilt | Parking, rebuilt |
| -------------------------------- | ------------: | ---------------: |
| Performance                      |            95 |               95 |
| Accessibility                    |           100 |              100 |
| Best Practices                   |           100 |              100 |
| SEO                              |           100 |              100 |
| Agentic Browsing                 |           100 |              100 |
| First Contentful Paint           |        2.42 s |           2.28 s |
| Largest Contentful Paint         |        2.42 s |           2.28 s |
| Speed Index                      |        2.42 s |           2.61 s |
| Total Blocking Time              |         12 ms |            75 ms |
| Cumulative Layout Shift          |       0.00014 |                0 |
| Observed initial server response |         27 ms |            18 ms |
| Total transferred data           |     931,828 B |      1,616,469 B |

Home's initial navigation omitted MapLibre, ECharts and map tile requests. Transfer fell by about 64% compared with the initial default mobile audit. Parking still loaded its ECharts bundle on initial navigation. The 71,497-byte render-blocking map stylesheet remained on both routes. Parking's previous DevTools content security policy finding did not recur.

This follow-up captured initial navigation only. It did not exercise the deferred map and charts. The runs are single samples with different background browser load, so the score and blocking-time changes cannot be attributed to the rebuild alone.
