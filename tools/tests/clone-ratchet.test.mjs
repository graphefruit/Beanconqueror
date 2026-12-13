import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { compareClones, countClones } from '../clone-ratchet.mjs';

const folder = mkdtempSync(join(tmpdir(), 'clone-ratchet-'));
after(() => rmSync(folder, { recursive: true, force: true }));

// Long enough to pass the token limit of the ratchet.
const block = (name) => `export function ${name}(values: number[]): number {
  let total = 0;
  for (const value of values) {
    if (value > 10 && value < 100) {
      total += value * 2 + Math.round(value / 3) - Math.floor(value / 7);
    } else if (value >= 100) {
      total += Math.min(value, 500) - Math.max(0, value - 900) + values.length;
    } else {
      total -= Math.abs(value) + Math.sqrt(Math.abs(value)) * values.length;
    }
  }
  return Math.round(total * 100) / 100 + values.filter((v) => v > 0).length;
}
`;

test('counts a clone that is added, per format', () => {
  writeFileSync(join(folder, 'a.ts'), block('first'));
  writeFileSync(join(folder, 'b.ts'), `export const other = 1;\n`);
  const before = countClones([folder]);
  assert.equal(before.typescript, 0);

  writeFileSync(join(folder, 'b.ts'), block('second'));
  const afterAdding = countClones([folder]);
  assert.equal(afterAdding.typescript, 1);
  assert.deepEqual(compareClones(afterAdding, before, null), [
    'typescript rose from 0 to 1. Move the shared code into a helper or building block (DEVELOPING.md, "Shared helpers").',
  ]);
});

test('passes counts equal to the baseline and asks to record a fall', () => {
  const baseline = { typescript: 3, markup: 5 };
  assert.deepEqual(compareClones(baseline, baseline, baseline), []);
  assert.deepEqual(
    compareClones({ typescript: 2, markup: 5 }, baseline, baseline),
    ['typescript fell from 3 to 2: set it to 2 in tools/clone-ratchet.json.'],
  );
});
