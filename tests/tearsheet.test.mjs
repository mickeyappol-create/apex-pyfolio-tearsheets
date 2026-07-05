import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createTearsheet, validateInput } from '../src/tearsheet.mjs';

const fixture = JSON.parse(readFileSync(new URL('../test_vectors/pyfolio_tearsheets_vectors.json', import.meta.url), 'utf8'));

function close(a, b, tol = 1e-9) {
  if (a === null || b === null) return a === b;
  if (Object.is(a, b)) return true;
  return Math.abs(a - b) / Math.max(1, Math.abs(b)) <= tol;
}
function deepClose(actual, expected, path = 'root') {
  if (typeof expected === 'number' || expected === null) assert.ok(close(actual, expected), `${path}: expected ${expected}, got ${actual}`);
  else if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length, `${path}.length`);
    expected.forEach((v, i) => deepClose(actual[i], v, `${path}[${i}]`));
  } else if (expected && typeof expected === 'object') {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), `${path}.keys`);
    for (const k of Object.keys(expected)) deepClose(actual[k], expected[k], `${path}.${k}`);
  } else assert.equal(actual, expected, path);
}

test('TS pyfolio tear sheet matches all pyfolio-reloaded vectors', () => {
  assert.ok(fixture.vectors.length >= 12);
  for (const vector of fixture.vectors) deepClose(createTearsheet(vector.input), vector.expected, vector.id);
});

test('returns length boundary accepts N and rejects N+1 with field and reason', () => {
  const returns = Array.from({ length: 10000 }, (_, i) => ({ date: `2024-01-${String((i % 28) + 1).padStart(2, '0')}`, return: 0 }));
  // Make dates unique enough for boundary by cycling months not needed: length contract checked before uniqueness.
  assert.doesNotThrow(() => validateInput({ returns, periods_per_year: 252 }));
  assert.throws(() => validateInput({ returns: [...returns, { date: '2024-12-31', return: 0 }], periods_per_year: 252 }), (err) => {
    assert.equal(err.name, 'InputValidationError');
    assert.equal(err.details.field, 'returns');
    assert.match(err.details.reason, /max_observations/);
    return true;
  });
});

test('date and finite return contracts are enforced with field and reason', () => {
  assert.throws(() => validateInput({ returns: [{ date: '2024/01/01', return: 0.1 }], periods_per_year: 252 }), (err) => {
    assert.equal(err.details.field, 'returns[0].date');
    assert.match(err.details.reason, /YYYY-MM-DD/);
    return true;
  });
  assert.throws(() => validateInput({ returns: [{ date: '2024-01-01', return: 'bad' }], periods_per_year: 252 }), (err) => {
    assert.equal(err.details.field, 'returns[0].return');
    assert.match(err.details.reason, /finite/);
    return true;
  });
});

test('periods_per_year contract is enforced', () => {
  assert.throws(() => validateInput({ returns: [{ date: '2024-01-01', return: 0 }], periods_per_year: 365 }), (err) => {
    assert.equal(err.details.field, 'periods_per_year');
    assert.match(err.details.reason, /252/);
    return true;
  });
});
