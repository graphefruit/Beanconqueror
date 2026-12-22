import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { checkCoverage, lowerFloors } = createRequire(import.meta.url)(
  '../coverage-check.cjs',
);

const covered = (pct) => ({
  statements: { pct, total: 1000, covered: pct * 10 },
  lines: { pct, total: 1000, covered: pct * 10 },
});

function check(summary, oldCode = [], withStatements = [], floor = {}) {
  return checkCoverage({
    files: Object.keys(summary),
    coverage: (file) => summary[file] ?? undefined,
    hasStatements: (file) => withStatements.includes(file),
    sourceLines: () => 40,
    oldCode,
    floor,
  });
}

test('passes files at the threshold and skips specs and helpers', () => {
  const result = check({
    'src/a.ts': covered(80),
    'src/a.spec.ts': covered(0),
    'src/__tests__/helper.ts': covered(0),
    'src/types.d.ts': covered(0),
  });
  assert.deepEqual(result, {
    checked: 1,
    failing: [],
    untested: {},
    problems: [],
  });
});

test('fails a new file below the threshold or not loaded by any test', () => {
  const result = check(
    {
      'src/low.ts': covered(79.9),
      'src/unloaded.ts': null,
      'src/types.ts': null,
    },
    [],
    ['src/unloaded.ts'],
  );
  assert.deepEqual(result.failing, ['src/low.ts', 'src/unloaded.ts']);
  assert.deepEqual(result.problems, [
    'src/low.ts: 79.9 % of the statements covered, at least 80 % needed.',
    'src/low.ts: 79.9 % of the lines covered, at least 80 % needed.',
    'src/unloaded.ts: no unit test loads it.',
  ]);
});

test('lets old code stay below the threshold up to its floor', () => {
  const result = check(
    { 'src/old.ts': covered(10), 'src/unloaded.ts': null },
    ['src/old.ts', 'src/unloaded.ts'],
    ['src/unloaded.ts'],
    { 'src/old.ts': 900, 'src/unloaded.ts': 40 },
  );
  assert.deepEqual(result.failing, ['src/old.ts', 'src/unloaded.ts']);
  assert.deepEqual(result.untested, {
    'src/old.ts': 900,
    'src/unloaded.ts': 40,
  });
  assert.deepEqual(result.problems, []);
});

test('fails old code with more untested statements than its floor, or without one', () => {
  const result = check(
    { 'src/old.ts': covered(10), 'src/other.ts': covered(50) },
    ['src/old.ts', 'src/other.ts'],
    [],
    { 'src/old.ts': 899 },
  );
  assert.deepEqual(result.problems, [
    'src/old.ts: 900 statements without a test, at most 899 in tools/coverage-floor.json. Cover the new code with tests.',
    'src/other.ts: 500 statements without a test, at most 0 in tools/coverage-floor.json. Cover the new code with tests.',
  ]);
});

test('writes floors that only fall and drops files that left the list', () => {
  assert.deepEqual(
    lowerFloors(
      { 'a.ts': 5, 'b.ts': 5, 'gone.ts': 5 },
      { 'a.ts': 3, 'b.ts': 9, 'new.ts': 2 },
    ),
    { 'a.ts': 3, 'b.ts': 5, 'new.ts': 2 },
  );
});

test('asks to remove old code that reaches the threshold or is gone', () => {
  const result = check({ 'src/old.ts': covered(90) }, [
    'src/old.ts',
    'src/gone.ts',
  ]);
  assert.deepEqual(result.problems, [
    'src/old.ts reaches 80 %: remove it from tools/coverage-old-code.json.',
    'src/gone.ts no longer exists: remove it from tools/coverage-old-code.json.',
  ]);
});

test('does not count a loaded file without statements', () => {
  const result = check({
    'src/empty.ts': {
      statements: { pct: 100, total: 0 },
      lines: { pct: 100, total: 0 },
    },
  });
  assert.deepEqual(result.failing, []);
});
