# Latency and cost (live)

| Task | n | p50 ms | p95 ms |
|---|---|---|---|
| identity (jev-v2) | 20 | 87 | 187 |
| identity (gpt) | 20 | 1117 | 1581 |
| category (jev) | 20 | 82 | 107 |
| category (gpt) | 20 | 740 | 1384 |
| ask (end-to-end) | 10 | 1987 | 3122 |
| explain (gpt) | 10 | 1002 | 1304 |

| Model | Calls | USD per 1,000 calls | Mean input tokens |
|---|---|---|---|
| jev-1.14.0 | 50 | 0.030 | 705 |
| gpt-5.4-mini-2026-03-17 | 70 | 0.339 | 439 |
