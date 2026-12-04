import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareStyles, countStyles } from '../style-ratchet.mjs';

test('counts !important, px spacing, inline styles, app.scss lines and stylelint disables', () => {
  const counts = countStyles({
    scss: [
      `.a { color: red !important; margin: 0 4px; padding-inline-start: 2px;
         gap: var(--bq-space-2); font-size: 1rem; width: 10px;
         .b { row-gap: 1.5px !important; } }`,
      `/* stylelint-disable block-no-empty -- Reason. */
       .c {
         // stylelint-disable-next-line color-no-hex -- Reason.
         color: #fff; /* stylelint-disable-line */
         /* stylelint-enable block-no-empty */
         /* Mentions stylelint-disable in passing. */
       }`,
    ],
    templates: [
      '<p style="color: red"></p><i style="x"></i>',
      '<b [style.x]="y"></b>',
    ],
    appScss: 'a {}\nb {}\n',
  });
  assert.deepEqual(counts, {
    important: 2,
    inlineStyles: 2,
    pxSpacing: 3,
    appScssLines: 2,
    stylelintDisables: 3,
  });
});

const baseline = { important: 5, inlineStyles: 3 };

test('passes counts equal to the baseline', () => {
  assert.deepEqual(compareStyles(baseline, baseline, baseline), []);
});

test('fails a count that rose', () => {
  assert.deepEqual(
    compareStyles({ ...baseline, important: 6 }, baseline, null),
    ['important rose from 5 to 6. Use tokens and classes instead.'],
  );
});

test('asks to record a count that fell', () => {
  assert.deepEqual(
    compareStyles({ ...baseline, inlineStyles: 2 }, baseline, null),
    ['inlineStyles fell from 3 to 2: set it to 2 in tools/style-ratchet.json.'],
  );
});

test('fails a baseline raised above the base branch or missing a count', () => {
  const problems = compareStyles(
    { important: 5, inlineStyles: 3, pxSpacing: 1 },
    baseline,
    { important: 4, inlineStyles: 3 },
  );
  assert.equal(problems.length, 2);
  assert.match(problems[0], /raises important from 4 .* to 5/);
  assert.match(problems[1], /pxSpacing is missing/);
});
