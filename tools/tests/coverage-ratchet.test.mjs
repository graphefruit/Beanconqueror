import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addedOldCode } from '../coverage-ratchet.mjs';

test('allows a list that only shrinks', () => {
  assert.deepEqual(addedOldCode(['a.ts', 'b.ts'], ['b.ts']), []);
});

test('reports files the base does not list', () => {
  assert.deepEqual(addedOldCode(['a.ts'], ['a.ts', 'c.ts']), ['c.ts']);
});

test('has nothing to compare before the base has a list', () => {
  assert.deepEqual(addedOldCode(null, ['a.ts']), []);
});
