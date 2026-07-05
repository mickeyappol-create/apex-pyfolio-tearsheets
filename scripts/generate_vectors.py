#!/usr/bin/env python3
"""Generate pyfolio-tearsheets reference vectors from pyfolio-reloaded.

Reference: pyfolio-reloaded==0.9.9 (Apache-2.0). Local DATA ONLY returns
calculations: no network, broker, wallet, or order execution.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import importlib.metadata as md
import pandas as pd
import pyfolio.timeseries as ts

VERSION = md.version("pyfolio-reloaded")
LICENSE = "Apache-2.0"
PERIODS_PER_YEAR = 252


def clean_float(x: Any) -> float | None:
    if x is None:
        return None
    try:
        f = float(x)
    except Exception:
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return f


def clean_date(x: Any) -> str | None:
    if pd.isna(x):
        return None
    return pd.Timestamp(x).date().isoformat()


def series_from_pairs(pairs: list[dict[str, Any]]) -> pd.Series:
    idx = pd.to_datetime([p["date"] for p in pairs], utc=True)
    vals = [float(p["return"]) for p in pairs]
    return pd.Series(vals, index=idx)


def performance_stats(returns: pd.Series) -> dict[str, float | None]:
    s = ts.perf_stats(returns)
    mapping = {
        "annual_return": "Annual return",
        "annual_volatility": "Annual volatility",
        "sharpe": "Sharpe ratio",
        "sortino": "Sortino ratio",
        "max_drawdown": "Max drawdown",
        "calmar": "Calmar ratio",
    }
    return {k: clean_float(s[v]) for k, v in mapping.items()}


def drawdown_table(returns: pd.Series) -> list[dict[str, Any]]:
    df = ts.gen_drawdown_table(returns, top=5)
    out = []
    for _, row in df.iterrows():
        out.append({
            "net_drawdown_pct": clean_float(row["Net drawdown in %"]),
            "peak_date": clean_date(row["Peak date"]),
            "valley_date": clean_date(row["Valley date"]),
            "recovery_date": clean_date(row["Recovery date"]),
            "duration": clean_float(row["Duration"]),
        })
    return out


def aggregate_returns(returns: pd.Series, period: str) -> dict[str, float | None]:
    s = ts.aggregate_returns(returns, period)
    out: dict[str, float | None] = {}
    for idx, val in s.items():
        if isinstance(idx, tuple):
            key = "-".join(str(x) for x in idx)
        else:
            key = str(idx)
        out[key] = clean_float(val)
    return out


def run_case(case: dict[str, Any]) -> dict[str, Any]:
    returns = series_from_pairs(case["returns"])
    expected = {
        "data_as_of": VERSION,
        "periods_per_year": PERIODS_PER_YEAR,
        "performance_stats": performance_stats(returns),
        "drawdown_table": drawdown_table(returns),
        "monthly_returns": aggregate_returns(returns, "monthly"),
        "yearly_returns": aggregate_returns(returns, "yearly"),
    }
    return {
        "id": case["id"],
        "description": case["description"],
        "input": {"returns": case["returns"], "periods_per_year": PERIODS_PER_YEAR},
        "expected": expected,
        "reference": {"library": "pyfolio-reloaded", "module": "pyfolio", "version": VERSION, "license": LICENSE},
    }


def bdays(start: str, values: list[float]) -> list[dict[str, Any]]:
    idx = pd.bdate_range(start, periods=len(values), tz="UTC")
    return [{"date": d.date().isoformat(), "return": v} for d, v in zip(idx, values)]


def calendar_days(start: str, values: list[float]) -> list[dict[str, Any]]:
    idx = pd.date_range(start, periods=len(values), freq="D", tz="UTC")
    return [{"date": d.date().isoformat(), "return": v} for d, v in zip(idx, values)]


def cases() -> list[dict[str, Any]]:
    return [
        {"id": "balanced_daily", "description": "mixed positive and negative daily returns", "returns": bdays("2024-01-02", [0.01,-0.02,0.015,0,0.007,-0.004,0.012,-0.006,0.003,0.009])},
        {"id": "steady_winner", "description": "steady positive returns", "returns": bdays("2024-02-01", [0.002,0.003,0.0015,0.0025,0.003,0.002,0.001,0.002])},
        {"id": "steady_loser", "description": "steady negative returns", "returns": bdays("2024-03-01", [-0.003,-0.002,-0.004,-0.001,-0.0025,-0.0035,-0.0015])},
        {"id": "flat_zero", "description": "all zero returns edge", "returns": bdays("2024-04-01", [0,0,0,0,0,0])},
        {"id": "severe_drawdown_recovery", "description": "large drawdown with recovery", "returns": bdays("2024-05-01", [0.01,0.02,-0.15,-0.1,0.05,0.04,0.03,0.02,0.01])},
        {"id": "unrecovered_drawdown", "description": "drawdown not recovered", "returns": bdays("2024-06-03", [0.01,-0.05,-0.04,0.01,-0.02,0.005])},
        {"id": "month_boundary", "description": "returns spanning month boundary", "returns": calendar_days("2024-01-29", [0.01,0.02,-0.005,0.004,0.006,-0.003,0.002])},
        {"id": "year_boundary", "description": "returns spanning year boundary", "returns": calendar_days("2023-12-28", [0.01,-0.002,0.003,0.004,-0.006,0.005])},
        {"id": "multi_year", "description": "multi-year aggregate table", "returns": bdays("2022-12-20", [0.001,-0.002,0.003,0.002,-0.001,0.004,-0.003,0.002,0.001,-0.002,0.003,0.004,0.002,-0.001,0.005,0.001,-0.004,0.002,0.003,0.001])},
        {"id": "volatile_sortino", "description": "volatile downside for sortino", "returns": bdays("2024-07-01", [0.03,-0.04,0.02,-0.03,0.05,-0.06,0.04,-0.02,0.01])},
        {"id": "single_return", "description": "single return minimal vector", "returns": bdays("2024-08-01", [0.01])},
        {"id": "tiny_returns", "description": "small magnitude returns", "returns": bdays("2024-09-02", [0.0001,-0.0002,0.00015,0.00005,-0.0001,0.0002])},
    ]


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    vectors = [run_case(c) for c in cases()]
    fixture = {
        "schema": "apex-pyfolio-tearsheets-test-vectors/0.1.0",
        "data_as_of": VERSION,
        "reference": {"library": "pyfolio-reloaded", "module": "pyfolio", "version": VERSION, "license": LICENSE},
        "vectors": vectors,
    }
    out = root / "test_vectors" / "pyfolio_tearsheets_vectors.json"
    out.write_text(json.dumps(fixture, indent=2, sort_keys=True) + "\n")
    print(f"wrote {out} vectors={len(vectors)} version={VERSION} license={LICENSE}")


if __name__ == "__main__":
    main()
