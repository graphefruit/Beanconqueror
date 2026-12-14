// Fails when tools/coverage-old-code.json lists a file that the base branch
// does not list, or freezes more uncovered statements or lines than the base:
// old code below the coverage threshold may only shrink, and its counts only
// fall.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const { invalidCounts, METRICS, OLD_CODE } = createRequire(import.meta.url)(
  './coverage-check.cjs',
);

/**
 * What `current` adds to or raises in `base`, and its entries without valid
 * counts; nothing without a base. A base that still lists files without counts
 * (a plain list, or percentages) has only its files to compare.
 */
export function oldCodeProblems(base, current) {
  if (base === null) {
    return [];
  }
  const frozen = Array.isArray(base)
    ? Object.fromEntries(base.map((file) => [file, {}]))
    : base;
  return Object.entries(current).flatMap(([file, now]) => {
    if (!frozen[file]) {
      return [
        `${file} is new in ${OLD_CODE}. Cover it with tests instead of listing it.`,
      ];
    }
    const invalid = invalidCounts(file, now);
    if (invalid.length > 0) {
      return invalid;
    }
    return METRICS.filter(
      ({ field }) =>
        Number.isFinite(frozen[file][field]) &&
        now[field] > frozen[file][field],
    ).map(
      ({ field }) =>
        `${file}: ${field} frozen at ${now[field]} in ${OLD_CODE}, ${frozen[file][field]} before. Counts may only fall.`,
    );
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const baseText = readBaseFile(OLD_CODE);
  const base = baseText === null ? null : JSON.parse(baseText);
  const current = JSON.parse(readFileSync(join(REPOSITORY, OLD_CODE), 'utf8'));
  const problems = oldCodeProblems(base, current);
  console.log(
    `Old code below the coverage threshold: ${Object.keys(current).length} files${base === null ? '' : ` (${baseLabel()}: ${Object.keys(base).length})`}.`,
  );
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}
