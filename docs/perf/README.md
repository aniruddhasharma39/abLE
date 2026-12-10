# Search Performance Verification (`NFR-PERF-03`)

Target thresholds from `docs/SRS.md` and Prompt P5:
- **Dataset**: 10,000 active listings (`npm run seed:10k --workspace=backend`)
- **Concurrency**: 500 VUs (`k6 run docs/perf/search-k6.js`)
- **Latency SLOs**: `p95 < 400 ms`, `p99 < 1000 ms`

## Running Locally
1. Apply all migrations and seed base data: `npm run seed`
2. Generate 10,000 benchmark listings & rebuild `search_index`: `npm run seed:10k --workspace=backend`
3. Start the backend server and execute `k6 run docs/perf/search-k6.js`.
