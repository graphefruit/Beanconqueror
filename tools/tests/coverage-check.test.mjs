import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { checkCoverage, raiseFloors } = createRequire(import.meta.url)(
  '../coverage-check.cjs',
);

const covered = (pct) => ({
  statements: { pct, total: 10 },
  lines: { pct, total: 10 },
});

function check(summary, oldCode = {}, withStatements = []) {
  return checkCoverage({
    files: Object.keys(summary),
    coverage: (file) => summary[file] ?? undefined,
    hasStatements: (file) => withStatements.includes(file),
    oldCode,
  });
}

test('passes files at the threshold and skips specs and helpers', () => {
  const result = check({
    'src/a.ts': covered(80),
    'src/a.spec.ts': covered(0),
    'src/__tests__/helper.ts': covered(0),
    'src/types.d.ts': covered(0),
  });
  assert.deepEqual(result, { checked: 1, failing: {}, problems: [] });
});

test('fails a new file below the threshold or not loaded by any test', () => {
  const result = check(
    {
      'src/low.ts': covered(79.9),
      'src/unloaded.ts': null,
      'src/types.ts': null,
    },
    {},
    ['src/unloaded.ts'],
  );
  assert.deepEqual(Object.keys(result.failing), [
    'src/low.ts',
    'src/unloaded.ts',
  ]);
  assert.deepEqual(result.problems, [
    'src/low.ts: 79.9 % of the statements covered, at least 80 % needed.',
    'src/low.ts: 79.9 % of the lines covered, at least 80 % needed.',
    'src/unloaded.ts: no unit test loads it.',
  ]);
});

const floor = (pct) => ({ statements: pct, lines: pct });

test('lets old code stay below the threshold at its frozen percentage', () => {
  const result = check(
    { 'src/old.ts': covered(10) },
    { 'src/old.ts': floor(10) },
  );
  assert.deepEqual(result.failing, { 'src/old.ts': floor(10) });
  assert.deepEqual(result.problems, []);
});

test('fails old code whose coverage drops below its frozen percentage', () => {
  const result = check(
    { 'src/old.ts': covered(9.5), 'src/unloaded.ts': null },
    { 'src/old.ts': floor(10), 'src/unloaded.ts': floor(0) },
    ['src/unloaded.ts'],
  );
  assert.deepEqual(result.problems, [
    'src/old.ts: 9.5 % of the statements covered, 10 % when it was frozen in tools/coverage-old-code.json.',
    'src/old.ts: 9.5 % of the lines covered, 10 % when it was frozen in tools/coverage-old-code.json.',
  ]);
});

test('raises the frozen percentages and never lowers them', () => {
  assert.deepEqual(
    raiseFloors(
      { 'src/a.ts': floor(30), 'src/b.ts': floor(50), 'src/gone.ts': floor(1) },
      {
        'src/a.ts': { statements: 40, lines: 20 },
        'src/b.ts': floor(45),
        'src/new.ts': floor(5),
      },
    ),
    {
      'src/a.ts': { statements: 40, lines: 30 },
      'src/b.ts': floor(50),
      'src/new.ts': floor(5),
    },
  );
});

test('asks to remove old code that reaches the threshold or is gone', () => {
  const result = check(
    { 'src/old.ts': covered(90) },
    { 'src/old.ts': floor(10), 'src/gone.ts': floor(10) },
  );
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
  assert.deepEqual(result.failing, {});
});
