// Counts copied code in the UI and the services with jscpd and fails when a
// count differs from the frozen value in tools/clone-ratchet.json, or when that
// file raises a value of the base branch. The counts may only fall. jscpd has no
// suppression file, so a limit of zero is kept only for src/stores and
// src/brew-session (pnpm lint:clones).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compareCounts, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const BASELINE = 'tools/clone-ratchet.json';
const FOLDERS = ['src/app', 'src/components', 'src/services'];
const FORMATS = ['typescript', 'markup'];

/** The number of clones per format in the given folders. */
export function countClones(folders) {
  const output = mkdtempSync(join(tmpdir(), 'clone-ratchet-'));
  try {
    const run = spawnSync(
      join(REPOSITORY, 'node_modules/.bin/jscpd'),
      [
        ...folders,
        '--min-tokens',
        '80',
        '--format',
        FORMATS.join(','),
        '--ignore',
        '**/__tests__/**,**/*.spec.ts',
        '--reporters',
        'json',
        '--output',
        output,
        '--silent',
      ],
      { cwd: REPOSITORY, encoding: 'utf8' },
    );
    if (run.error) {
      throw run.error;
    }
    const report = JSON.parse(
      readFileSync(join(output, 'jscpd-report.json'), 'utf8'),
    );
    return Object.fromEntries(
      FORMATS.map((format) => [
        format,
        report.statistics.formats[format]?.clones ?? 0,
      ]),
    );
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

/** Problems when the counts differ from the baseline or the baseline rose. */
export function compareClones(current, baseline, base) {
  return compareCounts(current, baseline, base, {
    file: BASELINE,
    advice:
      'Move the shared code into a helper or building block (DEVELOPING.md, "Shared helpers").',
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const current = countClones(FOLDERS);
  const baseText = readBaseFile(BASELINE);
  const problems = compareClones(
    current,
    JSON.parse(readFileSync(join(REPOSITORY, BASELINE), 'utf8')),
    baseText === null ? null : JSON.parse(baseText),
  );
  console.log(
    `Clones: ${Object.entries(current)
      .map(([format, count]) => `${format} ${count}`)
      .join(', ')}.`,
  );
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}
