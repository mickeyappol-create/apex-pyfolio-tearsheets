import { readFileSync } from 'node:fs';
export const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));

export class InputValidationError extends Error {
  constructor(field, reason) {
    super(`Invalid input field ${field}: ${reason}`);
    this.name = 'InputValidationError';
    this.details = { field, reason };
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = 252;
const MAX_OBS = 10000;

function clean(x) {
  return Number.isFinite(x) ? x : null;
}

function parseDate(s, field) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) throw new InputValidationError(field, 'must match YYYY-MM-DD');
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new InputValidationError(field, 'must be a valid YYYY-MM-DD date');
  return d;
}

export function validateInput(input) {
  if (!input || typeof input !== 'object') throw new InputValidationError('input', 'must be an object');
  if (input.periods_per_year !== undefined && input.periods_per_year !== PERIODS) throw new InputValidationError('periods_per_year', 'only 252 is supported');
  if (!Array.isArray(input.returns)) throw new InputValidationError('returns', 'must be an array');
  if (input.returns.length > MAX_OBS) throw new InputValidationError('returns', `exceeds max_observations ${MAX_OBS}`);
  return {
    periods_per_year: PERIODS,
    returns: input.returns.map((r, i) => {
      if (!r || typeof r !== 'object') throw new InputValidationError(`returns[${i}]`, 'must be an object');
      const d = parseDate(r.date, `returns[${i}].date`);
      const v = Number(r.return);
      if (!Number.isFinite(v)) throw new InputValidationError(`returns[${i}].return`, 'must be finite number');
      return { date: r.date, dateObj: d, return: v };
    }),
  };
}

function prod(xs) { return xs.reduce((a, b) => a * b, 1); }
function sum(xs) { return xs.reduce((a, b) => a + b, 0); }
function mean(xs) { return xs.length ? sum(xs) / xs.length : NaN; }
function sampleStd(xs) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map(x => (x - m) ** 2)) / (xs.length - 1));
}
function percentile(xs, p) {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  const pos = (a.length - 1) * p / 100;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return a[lo];
  return a[lo] * (hi - pos) + a[hi] * (pos - lo);
}

function cumulativeReturns(returns) {
  let c = 1;
  return returns.map(r => {
    c *= 1 + r.return;
    return { date: r.date, dateObj: r.dateObj, value: c };
  });
}

function maxDrawdown(returns) {
  const cum = cumulativeReturns(returns);
  // empyrical/pyfolio max_drawdown includes an initial portfolio value of 1.0
  // before the first observed return.
  let peak = 1;
  let mdd = 0;
  for (const x of cum) {
    peak = Math.max(peak, x.value);
    mdd = Math.min(mdd, x.value / peak - 1);
  }
  return mdd;
}

function annualReturn(returns) {
  if (!returns.length) return NaN;
  return Math.pow(prod(returns.map(r => 1 + r.return)), PERIODS / returns.length) - 1;
}
function annualVolatility(returns) { return sampleStd(returns.map(r => r.return)) * Math.sqrt(PERIODS); }
function sharpe(returns) {
  const vals = returns.map(r => r.return);
  const sd = sampleStd(vals);
  if (!Number.isFinite(sd) || sd === 0) return NaN;
  return mean(vals) / sd * Math.sqrt(PERIODS);
}
function sortino(returns) {
  const vals = returns.map(r => r.return);
  const downside = vals.filter(x => x < 0);
  if (!downside.length) return NaN;
  // empyrical downside risk uses full sample length with zero for non-downside periods.
  const downsideSquares = vals.map(x => Math.min(x, 0) ** 2);
  const downsideRisk = Math.sqrt(mean(downsideSquares)) * Math.sqrt(PERIODS);
  if (!downsideRisk) return NaN;
  return mean(vals) * PERIODS / downsideRisk;
}

function performanceStats(returns) {
  const ar = annualReturn(returns);
  const mdd = maxDrawdown(returns);
  return {
    annual_return: clean(ar),
    annual_volatility: clean(annualVolatility(returns)),
    calmar: clean(mdd === 0 ? NaN : ar / Math.abs(mdd)),
    max_drawdown: clean(mdd),
    sharpe: clean(sharpe(returns)),
    sortino: clean(sortino(returns)),
  };
}

function businessDaysInclusive(a, b) {
  let count = 0;
  const d = new Date(a.getTime());
  while (d <= b) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) count++;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return count;
}

function drawdownEpisodes(returns) {
  const cum = cumulativeReturns(returns);
  if (!cum.length) return [];
  let peak = -Infinity;
  const underwater = cum.map(x => {
    peak = Math.max(peak, x.value);
    return { ...x, underwater: x.value / peak - 1 };
  });
  if (underwater.every(x => Math.abs(x.underwater) <= 1e-15)) {
    const first = underwater[0];
    return [{ net_drawdown_pct: 0, peak_date: first.date, valley_date: first.date, recovery_date: first.date, duration: 1 }];
  }
  const episodes = [];
  let i = 0;
  while (i < underwater.length) {
    while (i < underwater.length && underwater[i].underwater >= -1e-15) i++;
    if (i >= underwater.length) break;
    const peakIdx = Math.max(0, i - 1);
    let valleyIdx = i;
    while (i < underwater.length && underwater[i].underwater < -1e-15) {
      if (underwater[i].underwater < underwater[valleyIdx].underwater) valleyIdx = i;
      i++;
    }
    const recoveryIdx = i < underwater.length ? i : null;
    const endIdx = recoveryIdx ?? underwater.length - 1;
    episodes.push({
      net_drawdown_pct: -underwater[valleyIdx].underwater * 100,
      peak_date: underwater[peakIdx].date,
      valley_date: underwater[valleyIdx].date,
      recovery_date: recoveryIdx == null ? null : underwater[recoveryIdx].date,
      duration: recoveryIdx == null ? null : businessDaysInclusive(underwater[peakIdx].dateObj, underwater[recoveryIdx].dateObj),
      sort: -underwater[valleyIdx].underwater,
      start: peakIdx,
      end: endIdx,
    });
  }
  episodes.sort((a, b) => b.sort - a.sort);
  return episodes.slice(0, 5).map(({ sort, start, end, ...x }) => x);
}

function drawdownTable(returns) {
  const rows = drawdownEpisodes(returns);
  while (rows.length < 5) rows.push({ net_drawdown_pct: null, peak_date: null, valley_date: null, recovery_date: null, duration: null });
  return rows;
}

function aggregate(returns, type) {
  const groups = new Map();
  for (const r of returns) {
    const y = r.date.slice(0, 4);
    const m = String(Number(r.date.slice(5, 7)));
    const key = type === 'monthly' ? `${y}-${m}` : y;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r.return);
  }
  const out = {};
  for (const [k, vals] of groups) out[k] = clean(prod(vals.map(x => 1 + x)) - 1);
  return out;
}

export function createTearsheet(input) {
  const { returns, periods_per_year } = validateInput(input);
  return {
    data_as_of: manifest.reference.version,
    periods_per_year,
    performance_stats: performanceStats(returns),
    drawdown_table: drawdownTable(returns),
    monthly_returns: aggregate(returns, 'monthly'),
    yearly_returns: aggregate(returns, 'yearly'),
  };
}
