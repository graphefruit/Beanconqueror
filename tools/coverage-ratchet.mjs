// Fails when tools/coverage-old-code.json lists a file that the base branch
// does not list, or freezes a lower percentage than the base: old code below
// the coverage threshold may only shrink, and its floors may only rise.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const OLD_CODE = 'tools/coverage-old-code.json';

/**
 * What `current` adds to or lowers in `base`; nothing without a base. A base
 * that still lists files without percentages has no floors to compare.
 */
export function oldCodeProblems(base, current) {
  if (base === null) {
    return [];
  }
  const floors = Array.isArray(base)
    ? Object.fromEntries(base.map((file) => [file, {}]))
    : base;
  return Object.entries(current).flatMap(([file, now]) => {
    if (!floors[file]) {
      return [
        `${file} is new in ${OLD_CODE}. Cover it with tests instead of listing it.`,
      ];
    }
    return Object.entries(now)
      .filter(([metric, pct]) => pct < floors[file][metric])
      .map(
        ([metric, pct]) =>
          `${file}: ${metric} frozen at ${pct} % in ${OLD_CODE}, ${floors[file][metric]} % before. Floors may only rise.`,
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
