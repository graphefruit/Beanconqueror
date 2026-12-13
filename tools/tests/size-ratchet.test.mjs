import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkSizes, codeLines } from '../size-ratchet.mjs';

test('counts code lines without blank lines and comments', () => {
  const ts = `// head
import { a } from 'a';

/**
 * Docs.
 */
const glob = 'data:*/*;base64'; // trailing
const b = /* inline */ 2;
const t = \`
  <!-- markup inside a template counts -->
\`;
`;
  assert.equal(codeLines(ts, 'x.ts'), 6);
  assert.equal(codeLines('a {}\n// x\n/* y\n z */\nb {}\n', 'x.scss'), 2);
  assert.equal(codeLines('<p>\n<!-- x\n y -->\n</p>\n', 'x.html'), 2);
});

const LIMIT = 600;
const entry = (lines, reason = 'Predates the size limit.') => ({
  lines,
  reason,
});

test('passes files under the limit and frozen files that did not grow', () => {
  const problems = checkSizes(
    { 'small.ts': 600, 'big.ts': 900 },
    { limit: LIMIT, files: { 'big.ts': entry(900) } },
    { limit: LIMIT, files: { 'big.ts': entry(900) } },
  );
  assert.deepEqual(problems, []);
});

test('fails a new file over the limit and a frozen file that grew', () => {
  const problems = checkSizes(
    { 'new.ts': 601, 'big.ts': 901 },
    { limit: LIMIT, files: { 'big.ts': entry(900) } },
    { limit: LIMIT, files: { 'big.ts': entry(900) } },
  );
  assert.deepEqual(problems, [
    'new.ts has 601 code lines, more than 600. Split it, or add it to tools/size-ratchet.json with a reason.',
    'big.ts grew from 900 to 901 code lines. Move code out instead.',
  ]);
});

test('asks to record a file that shrank and to drop one that fits', () => {
  const problems = checkSizes(
    { 'big.ts': 850, 'fits.ts': 500 },
    { limit: LIMIT, files: { 'big.ts': entry(900), 'fits.ts': entry(700) } },
    null,
  );
  assert.deepEqual(problems, [
    'big.ts fell from 900 to 850 code lines: set it to 850 in tools/size-ratchet.json.',
    'fits.ts has 500 code lines, within the limit: remove it from tools/size-ratchet.json.',
  ]);
});

test('fails an exception without a reason and one raised above the base', () => {
  const problems = checkSizes(
    { 'a.ts': 700, 'b.ts': 950 },
    {
      limit: LIMIT,
      files: { 'a.ts': entry(700, ''), 'b.ts': entry(950) },
    },
    { limit: LIMIT, files: { 'b.ts': entry(900) } },
  );
  assert.equal(problems.length, 2);
  assert.match(problems[0], /a\.ts needs a reason/);
  assert.match(problems[1], /raises b\.ts from 900 .* to 950/);
});

test('fails a limit raised above the base', () => {
  const problems = checkSizes(
    {},
    { limit: 700, files: {} },
    { limit: LIMIT, files: {} },
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /raises the limit from 600/);
});
