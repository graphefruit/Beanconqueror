import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  blocksGrowth,
  checkGrowth,
  findGrowth,
  totalCount,
} from '../lint-ratchet.mjs';

const base = {
  'a.ts': { 'no-var': { count: 2 } },
  'b.ts': { 'no-empty': { count: 1 } },
};

test('finds no growth when suppressions only shrink', () => {
  const current = { 'a.ts': { 'no-var': { count: 1 } } };
  assert.equal(findGrowth(base, current).size, 0);
});

test('finds growth per rule and file, also in new files', () => {
  const current = {
    'a.ts': { 'no-var': { count: 3 } },
    'b.ts': { 'no-empty': { count: 1 } },
    'c.ts': { 'no-var': { count: 1 } },
  };
  assert.deepEqual(
    [...findGrowth(base, current)],
    [
      [
        'no-var',
        [
          { file: 'a.ts', added: 1 },
          { file: 'c.ts', added: 1 },
        ],
      ],
    ],
  );
});

test('fails growth of a rule that was already an error', async () => {
  const growth = findGrowth(base, { 'a.ts': { 'no-var': { count: 3 } } });
  const { problems, frozen } = await checkGrowth(growth, async () => true);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /a\.ts: 1 new suppression\(s\) of no-var/);
  assert.deepEqual(frozen, []);
});

test('allows the freeze of a rule that was not an error on the base', async () => {
  const growth = findGrowth(base, {
    'a.ts': { '@typescript-eslint/no-explicit-any': { count: 5 } },
    'b.ts': { '@typescript-eslint/no-explicit-any': { count: 1 } },
  });
  const { problems, frozen } = await checkGrowth(growth, async () => false);
  assert.deepEqual(problems, []);
  assert.deepEqual(frozen, ['@typescript-eslint/no-explicit-any']);
});

test('sums all counts', () => {
  assert.equal(totalCount(base), 3);
  assert.equal(totalCount({}), 0);
});

const restrictedImports = (...patterns) => [
  'error',
  { patterns: patterns.map((group) => ({ group: [group] })) },
];

test('blocks growth of an unchanged error rule', () => {
  assert.equal(
    blocksGrowth(restrictedImports('a/*', 'b/*'), [
      2,
      { patterns: [{ group: ['a/*'] }, { group: ['b/*'] }] },
    ]),
    true,
  );
});

test('blocks growth when the options are only reordered', () => {
  assert.equal(
    blocksGrowth(
      restrictedImports('a/*', 'b/*'),
      restrictedImports('b/*', 'a/*'),
    ),
    true,
  );
});

test('allows the freeze of a rule whose options were tightened', () => {
  assert.equal(
    blocksGrowth(restrictedImports('a/*'), restrictedImports('a/*', 'b/*')),
    false,
  );
  assert.equal(
    blocksGrowth(
      ['error', 'ImportDeclaration'],
      ['error', 'ImportDeclaration', 'ForInStatement'],
    ),
    false,
  );
});

test('allows the freeze of a rule that was off or a warning on the base', () => {
  assert.equal(blocksGrowth(undefined, 'error'), false);
  assert.equal(blocksGrowth('warn', 'error'), false);
  assert.equal(blocksGrowth([0], [2]), false);
});
