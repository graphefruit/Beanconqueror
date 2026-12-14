import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { checkCoverage, lowerCounts } = createRequire(import.meta.url)(
  '../coverage-check.cjs',
);

/** A summary entry with `covered` of `total` statements and lines. */
const covered = (covered, total = 10) => {
  const metric = {
    total,
    covered,
    pct: total === 0 ? 100 : Math.round((covered / total) * 10000) / 100,
  };
  return { statements: metric, lines: metric };
};

const frozen = (uncovered) => ({
  uncoveredStatements: uncovered,
  uncoveredLines: uncovered,
});

function check(summary, oldCode = {}, withStatements = [], lines = {}) {
  return checkCoverage({
    files: Object.keys(summary),
    coverage: (file) => summary[file] ?? undefined,
    hasStatements: (file) => withStatements.includes(file),
    sourceLines: (file) => lines[file] ?? 0,
    oldCode,
  });
}

test('passes files at the threshold and skips specs and helpers', () => {
  const result = check({
    'src/a.ts': covered(8),
    'src/a.spec.ts': covered(0),
    'src/__tests__/helper.ts': covered(0),
    'src/types.d.ts': covered(0),
  });
  assert.deepEqual(result, { checked: 1, failing: {}, problems: [] });
});

test('fails a new file below the threshold or not loaded by any test', () => {
  const result = check(
    {
      'src/low.ts': covered(799, 1000),
      'src/unloaded.ts': null,
      'src/types.ts': null,
    },
    {},
    ['src/unloaded.ts'],
    { 'src/unloaded.ts': 12 },
  );
  assert.deepEqual(result.failing, {
    'src/low.ts': frozen(201),
    'src/unloaded.ts': frozen(12),
  });
  assert.deepEqual(result.problems, [
    'src/low.ts: 79.9 % of the statements covered, at least 80 % needed.',
    'src/low.ts: 79.9 % of the lines covered, at least 80 % needed.',
    'src/unloaded.ts: no unit test loads it.',
  ]);
});

test('lets old code stay below the threshold at its frozen uncovered count', () => {
  const result = check(
    { 'src/old.ts': covered(1) },
    { 'src/old.ts': frozen(9) },
  );
  assert.deepEqual(result.failing, { 'src/old.ts': frozen(9) });
  assert.deepEqual(result.problems, []);
});

test('fails old code whose uncovered count rises', () => {
  const result = check(
    { 'src/old.ts': covered(1, 11), 'src/unloaded.ts': null },
    { 'src/old.ts': frozen(9), 'src/unloaded.ts': frozen(20) },
    ['src/unloaded.ts'],
    { 'src/unloaded.ts': 21 },
  );
  assert.deepEqual(result.problems, [
    'src/old.ts: 10 statements uncovered, 9 when it was frozen in tools/coverage-old-code.json. Cover the new code with tests.',
    'src/old.ts: 10 lines uncovered, 9 when it was frozen in tools/coverage-old-code.json. Cover the new code with tests.',
    'src/unloaded.ts: 21 statements uncovered, 20 when it was frozen in tools/coverage-old-code.json. Cover the new code with tests.',
    'src/unloaded.ts: 21 lines uncovered, 20 when it was frozen in tools/coverage-old-code.json. Cover the new code with tests.',
  ]);
});

test('fails old code at 0 % that grows', () => {
  const result = check(
    { 'src/old.ts': covered(0, 6) },
    { 'src/old.ts': frozen(5) },
  );
  assert.equal(result.problems.length, 2);
});

test('passes old code whose tested part moved out (total shrinks, uncovered unchanged)', () => {
  const result = check(
    { 'src/old.ts': covered(1, 10), 'src/extracted.ts': covered(30, 30) },
    { 'src/old.ts': frozen(9) },
  );
  assert.deepEqual(result.problems, []);
});

test('fails an old-code entry with a missing or non-numeric count', () => {
  const result = check(
    {
      'src/empty.ts': covered(1),
      'src/half.ts': covered(1),
      'src/text.ts': covered(1),
      'src/percent.ts': covered(1),
    },
    {
      'src/empty.ts': {},
      'src/half.ts': { uncoveredStatements: 9 },
      'src/text.ts': { uncoveredStatements: '9', uncoveredLines: 9 },
      'src/percent.ts': { statements: 10, lines: 10 },
    },
  );
  assert.deepEqual(result.problems, [
    'src/empty.ts: uncoveredStatements in tools/coverage-old-code.json is missing or not a number.',
    'src/empty.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
    'src/half.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
    'src/text.ts: uncoveredStatements in tools/coverage-old-code.json is missing or not a number.',
    'src/percent.ts: uncoveredStatements in tools/coverage-old-code.json is missing or not a number.',
    'src/percent.ts: uncoveredLines in tools/coverage-old-code.json is missing or not a number.',
  ]);
});

test('lowers the frozen counts and never raises them', () => {
  assert.deepEqual(
    lowerCounts(
      {
        'src/a.ts': frozen(30),
        'src/b.ts': frozen(50),
        'src/gone.ts': frozen(1),
      },
      {
        'src/a.ts': { uncoveredStatements: 40, uncoveredLines: 20 },
        'src/b.ts': frozen(45),
        'src/new.ts': frozen(5),
      },
    ),
    {
      'src/a.ts': { uncoveredStatements: 30, uncoveredLines: 20 },
      'src/b.ts': frozen(45),
      'src/new.ts': frozen(5),
    },
  );
});

test('asks to remove old code that reaches the threshold or is gone', () => {
  const result = check(
    { 'src/old.ts': covered(9) },
    { 'src/old.ts': frozen(9), 'src/gone.ts': frozen(9) },
  );
  assert.deepEqual(result.problems, [
    'src/old.ts reaches 80 %: remove it from tools/coverage-old-code.json.',
    'src/gone.ts no longer exists: remove it from tools/coverage-old-code.json.',
  ]);
});

test('does not count a loaded file without statements', () => {
  const result = check({ 'src/empty.ts': covered(0, 0) });
  assert.deepEqual(result.failing, {});
});
