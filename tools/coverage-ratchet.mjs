// Fails when tools/coverage-old-code.json lists a file that the base branch
// does not list: old code below the coverage threshold may only shrink.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const OLD_CODE = 'tools/coverage-old-code.json';

/** The entries of `current` that `base` does not have; none without a base. */
export function addedOldCode(base, current) {
  if (base === null) {
    return [];
  }
  const before = new Set(base);
  return current.filter((file) => !before.has(file));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const baseText = readBaseFile(OLD_CODE);
  const current = JSON.parse(readFileSync(join(REPOSITORY, OLD_CODE), 'utf8'));
  const added = addedOldCode(
    baseText === null ? null : JSON.parse(baseText),
    current,
  );
  console.log(
    `Old code below the coverage threshold: ${current.length} files${baseText === null ? '' : ` (${baseLabel()}: ${JSON.parse(baseText).length})`}.`,
  );
  added.forEach((file) =>
    console.error(
      `${file} is new in ${OLD_CODE}. Cover it with tests instead of listing it.`,
    ),
  );
  process.exitCode = added.length > 0 ? 1 : 0;
}
