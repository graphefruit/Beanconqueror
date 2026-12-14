import assert from 'node:assert/strict';
import { test } from 'node:test';

import { oldCodeProblems } from '../coverage-ratchet.mjs';

const floor = (pct) => ({ statements: pct, lines: pct });

test('allows a list that only shrinks or rises', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': floor(10), 'b.ts': floor(20) },
      {
        'b.ts': floor(25),
      },
    ),
    [],
  );
});

test('reports files the base does not list', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': floor(10) },
      {
        'a.ts': floor(10),
        'c.ts': floor(0),
      },
    ),
    [
      'c.ts is new in tools/coverage-old-code.json. Cover it with tests instead of listing it.',
    ],
  );
});

test('reports a floor lowered by hand', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': floor(40) },
      {
        'a.ts': { statements: 40, lines: 39.5 },
      },
    ),
    [
      'a.ts: lines frozen at 39.5 % in tools/coverage-old-code.json, 40 % before. Floors may only rise.',
    ],
  );
});

test('compares only the files of a base without percentages', () => {
  assert.deepEqual(
    oldCodeProblems(['a.ts'], { 'a.ts': floor(5), 'c.ts': floor(0) }),
    [
      'c.ts is new in tools/coverage-old-code.json. Cover it with tests instead of listing it.',
    ],
  );
});

test('has nothing to compare before the base has a list', () => {
  assert.deepEqual(oldCodeProblems(null, { 'a.ts': floor(0) }), []);
});
