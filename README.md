# apex-pyfolio-tearsheets

Data-only TypeScript implementation of a bounded pyfolio-style tear sheet core, verified against `pyfolio-reloaded==0.9.9` output vectors.

## Reference choice

I chose **pyfolio-reloaded 0.9.9** rather than legacy `pyfolio 0.9.2` because the maintained fork declares Python `>=3.9`, installs cleanly in the current environment, and exposes the same `pyfolio` module/API family needed for returns-based tear-sheet calculations. Package metadata reports Apache License / Apache-2.0, so this repository is licensed Apache-2.0.

## Scope

Input: local returns array only.

```json
{
  "returns": [
    { "date": "2024-01-02", "return": 0.01 },
    { "date": "2024-01-03", "return": -0.02 }
  ],
  "periods_per_year": 252
}
```

Output:

- `performance_stats`
  - annualized return
  - annualized volatility
  - Sharpe
  - Sortino
  - max drawdown
  - Calmar
- `drawdown_table` top 5 drawdown rows
- `monthly_returns`
- `yearly_returns`

Plots/visualization are intentionally excluded. This card is DATA ONLY.

Overlapping metrics are cross-checkable against `apex_run_empyrical_metrics`.

## Manifest-enforced limits

`src/manifest.json` declares these limits and `validateInput` enforces them with structured `{ field, reason }` errors:

| Limit | Value |
|---|---|
| returns format | array of `{date: YYYY-MM-DD, return: finite decimal}` |
| `periods_per_year` | `252` only |
| max observations | `10000` |
| excluded | plots, positions, transactions, benchmark fetch, live data |

Boundary tests include max observations `N` accepted and `N+1` rejected.

## Safety boundary

- DATA ONLY.
- No plots or image rendering.
- No network calls at runtime.
- No broker/exchange/wallet/private-balance/order-execution paths.
- No user-supplied code execution.
- No `eval`, dynamic `Function`, shell execution, or expression language.

## Reference

- Source reference package: `pyfolio-reloaded==0.9.9`
- Imported module: `pyfolio`
- License: `Apache-2.0`
- Provenance: implementation used package metadata, public/runtime API behavior, and generated output vectors. The builder did not directly open or copy pyfolio/pyfolio-reloaded source files for implementation logic.

## Generate vectors

```bash
uv venv .venv
. .venv/bin/activate
uv pip install 'pyfolio-reloaded==0.9.9'
python scripts/generate_vectors.py
```

## Verify

```bash
npm test
npm run compare
npm run build
python3 -m py_compile scripts/generate_vectors.py
```

Latest local comparison:

```json
{
  "tolerance": "relative 1e-9",
  "vector_count": 12,
  "matched_vectors": 12,
  "match_rate": 1,
  "failures": []
}
```

## Vector coverage

12 vectors, covering all scoped outputs:

- balanced mixed daily returns
- steady winner
- steady loser
- all-zero returns
- severe drawdown with recovery
- unrecovered drawdown
- month boundary aggregation
- year boundary aggregation
- multi-year aggregation
- volatile downside / Sortino
- single return minimal case
- tiny returns

Each scoped output family has at least 3 vector contexts:

| Output family | Vector evidence |
|---|---|
| performance stats | all 12 vectors |
| drawdown table top 5 | all 12 vectors, including recovered/unrecovered/no-drawdown cases |
| monthly returns | month-boundary, year-boundary, multi-year, and regular vectors |
| yearly returns | year-boundary, multi-year, and regular vectors |

## Minimal use

```js
import { createTearsheet } from './src/tearsheet.mjs';

const result = createTearsheet({
  returns: [
    { date: '2024-01-02', return: 0.01 },
    { date: '2024-01-03', return: -0.02 },
    { date: '2024-01-04', return: 0.015 }
  ],
  periods_per_year: 252
});
```
