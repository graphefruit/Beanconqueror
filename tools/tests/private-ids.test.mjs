import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findPrivateIds } from '../private-ids.mjs';

const lines = (source, file) =>
  findPrivateIds(source, file).map(({ line }) => line);

test('finds concept and note references in comments', () => {
  const source = `// Plain reason, nothing private.
// The row as in the frame "Sort" (V5 T7).
/* Chosen on 07.12. by Lars. */
const a = 1; // K3-08
/**
 * VL-25 and the card of K12.
 */
const b = 2; // built for B26
`;
  assert.deepEqual(lines(source, 'x.ts'), [2, 3, 4, 6, 8]);
});

test('finds them in markup comments, also of inline templates', () => {
  assert.deepEqual(lines('<p></p>\n<!-- as in V4 2.1 -->\n', 'x.html'), [2]);
  assert.deepEqual(
    lines('const t = `\n  <!-- (V5 T9) -->\n`;\n', 'x.component.ts'),
    [2],
  );
  assert.deepEqual(lines('a {}\n// like K12\n', 'x.scss'), [2]);
  assert.deepEqual(
    lines('styles: `\n  /* the rows of k9-sr-temp */\n`,\n', 'x.component.ts'),
    [2],
  );
});

test('finds them in test titles', () => {
  const spec = `it('counts what it shows (V5-11)', () => {});
describe("the head (V4 K3)", () => {});
test.fixme(\`waits (T7)\`, () => {});
it('keeps the date 12.11.2026 of a backup', () => {});
`;
  assert.deepEqual(lines(spec, 'x.spec.ts'), [1, 2, 3]);
});

test('leaves code, dates with a year and ordinary words alone', () => {
  const source = `const T0 = 1000;
const mode = 'V2';
// The backup of 12.11.2026 11:00 and the Acaia protocol stay.
// Version 8.9 of the app, a 2.1 ratio, step 3, a share of 0.4.
// The Comandante C40 and the Sculptor X54 are grinders.
/** The place and id of a portion: "Portion 3 · K1-3", its day "10.12.". */
`;
  assert.deepEqual(lines(source, 'x.ts'), []);
});
