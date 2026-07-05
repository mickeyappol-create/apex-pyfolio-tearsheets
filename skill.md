---
name: apex-pyfolio-tearsheets
description: Data-only pyfolio-style returns tear sheet metrics, drawdown table, and monthly/yearly returns verified against pyfolio-reloaded vectors.
license: Apache-2.0
---

# apex-pyfolio-tearsheets

Use `src/tearsheet.mjs` to compute a bounded returns-only pyfolio-style tear sheet.

## Boundaries

- Local returns array only.
- No plots, positions, transactions, benchmark fetch, live data, network, wallet, broker, private balance, or order execution.
- `periods_per_year` is fixed at 252.
- Max observations: 10000.

## Verify

```bash
npm test
npm run compare
```

Current fixture: 12/12 vectors matched at relative tolerance 1e-9.
