#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTearsheet } from '../src/tearsheet.mjs';

const fixture = JSON.parse(readFileSync(new URL('../test_vectors/pyfolio_tearsheets_vectors.json', import.meta.url), 'utf8'));
const tolerance = 1e-9;
function close(a, b) {
  if (a === null || b === null) return a === b;
  if (Object.is(a, b)) return true;
  return Math.abs(a - b) / Math.max(1, Math.abs(b)) <= tolerance;
}
function compare(actual, expected, path, failures) {
  if (typeof expected === 'number' || expected === null) {
    if (!close(actual, expected)) failures.push(`${path}: expected ${expected}, got ${actual}`);
  } else if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) { failures.push(`${path}.length`); return; }
    expected.forEach((v, i) => compare(actual[i], v, `${path}[${i}]`, failures));
  } else if (expected && typeof expected === 'object') {
    try { assert.deepEqual(Object.keys(actual ?? {}).sort(), Object.keys(expected).sort()); } catch { failures.push(`${path}.keys`); return; }
    for (const k of Object.keys(expected)) compare(actual[k], expected[k], `${path}.${k}`, failures);
  } else if (actual !== expected) failures.push(`${path}: expected ${expected}, got ${actual}`);
}
const rows = [];
const failures = [];
for (const vector of fixture.vectors) {
  const local = [];
  try { compare(createTearsheet(vector.input), vector.expected, vector.id, local); }
  catch (e) { local.push(e.message); }
  rows.push({ id: vector.id, matched: local.length === 0 });
  failures.push(...local);
}
const matched = rows.filter(r => r.matched).length;
const result = { schema: 'apex-pyfolio-tearsheets-comparison/0.1.0', tolerance: 'relative 1e-9', vector_count: fixture.vectors.length, matched_vectors: matched, match_rate: fixture.vectors.length ? matched / fixture.vectors.length : 0, rows, failures: failures.slice(0, 100) };
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exit(1);
