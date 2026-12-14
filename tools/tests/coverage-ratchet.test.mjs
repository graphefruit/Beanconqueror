import assert from 'node:assert/strict';
import { test } from 'node:test';

import { oldCodeProblems } from '../coverage-ratchet.mjs';

const frozen = (uncovered) => ({
  uncoveredStatements: uncovered,
  uncoveredLines: uncovered,
});

test('allows a list that only shrinks or whose counts fall', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': frozen(10), 'b.ts': frozen(20) },
      { 'b.ts': frozen(15) },
    ),
    [],
  );
});

test('reports files the base does not list', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': frozen(10) },
      { 'a.ts': frozen(10), 'c.ts': frozen(0) },
    ),
    [
      'c.ts is new in tools/coverage-old-code.json. Cover it with tests instead of listing it.',
    ],
  );
});

test('reports a count raised by hand', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': frozen(40) },
      { 'a.ts': { uncoveredStatements: 40, uncoveredLines: 41 } },
    ),
    [
      'a.ts: uncoveredLines frozen at 41 in tools/coverage-old-code.json, 40 before. Counts may only fall.',
    ],
  );
});

test('reports an entry without counts or with a missing or non-numeric count', () => {
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': frozen(1), 'b.ts': frozen(1), 'c.ts': frozen(1) },
      {
        'a.ts': {},
        'b.ts': { uncoveredStatements: 1 },
        'c.ts': { uncoveredStatements: 1, uncoveredLines: null },
      },
    ),
    [
      'a.ts: uncoveredStatements in tools/coverage-old-code.json is missing or not a number.',
      'a.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
      'b.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
      'c.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
    ],
  );
});

test('compares only the files of a base without counts', () => {
  assert.deepEqual(
    oldCodeProblems(['a.ts'], { 'a.ts': frozen(5), 'c.ts': frozen(0) }),
    [
      'c.ts is new in tools/coverage-old-code.json. Cover it with tests instead of listing it.',
    ],
  );
  assert.deepEqual(
    oldCodeProblems(
      { 'a.ts': { statements: 10, lines: 10 } },
      { 'a.ts': frozen(500) },
    ),
    [],
  );
});

test('has nothing to compare before the base has a list', () => {
  assert.deepEqual(oldCodeProblems(null, { 'a.ts': frozen(0) }), []);
});
