import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addedOldCode, raisedFloors } from '../coverage-ratchet.mjs';

test('allows a list that only shrinks', () => {
  assert.deepEqual(addedOldCode(['a.ts', 'b.ts'], ['b.ts']), []);
});

test('reports files the base does not list', () => {
  assert.deepEqual(addedOldCode(['a.ts'], ['a.ts', 'c.ts']), ['c.ts']);
});

test('reports floors that rose or are new', () => {
  const base = { 'a.ts': 3, 'b.ts': 3 };
  assert.deepEqual(raisedFloors(base, { 'a.ts': 2, 'b.ts': 3 }), []);
  assert.deepEqual(raisedFloors(base, { 'a.ts': 4, 'c.ts': 1 }), [
    'a.ts',
    'c.ts',
  ]);
});

test('has nothing to compare before the base has a list', () => {
  assert.deepEqual(addedOldCode(null, ['a.ts']), []);
  assert.deepEqual(raisedFloors(null, { 'a.ts': 1 }), []);
});
