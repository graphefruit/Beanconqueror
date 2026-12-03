// Decides which files miss the coverage threshold; used by src/karma.conf.js.

const MIN_COVERAGE = 80;

/** Specs, the helpers in `__tests__` folders and declarations are not checked. */
function isCheckedFile(file) {
  return (
    file.endsWith('.ts') &&
    !file.endsWith('.spec.ts') &&
    !file.endsWith('.d.ts') &&
    !file.split('/').includes('__tests__')
  );
}

/**
 * Checks every file against the coverage summary.
 *
 * - `files`: the TypeScript files under src/, relative to the repository.
 * - `coverage(file)`: the summary entry of the file, or undefined when no
 *   test loaded it.
 * - `hasStatements(file)`: whether istanbul would count statements in it.
 * - `oldCode`: the frozen list of files that are below the threshold.
 *
 * Returns the files below the threshold (`failing`) and the problems: a file
 * below the threshold that is not old code, and an old-code entry that
 * reaches the threshold or no longer exists, so that the list only shrinks.
 */
function checkCoverage({ files, coverage, hasStatements, oldCode }) {
  const checked = files.filter(isCheckedFile);
  const old = new Set(oldCode);
  const failing = [];
  const problems = [];
  for (const file of checked) {
    const reasons = missedThreshold(file, coverage(file), hasStatements);
    if (reasons.length > 0) {
      failing.push(file);
      if (!old.has(file)) {
        problems.push(...reasons);
      }
    } else if (old.has(file)) {
      problems.push(
        `${file} reaches ${MIN_COVERAGE} %: remove it from tools/coverage-old-code.json.`,
      );
    }
  }
  const existing = new Set(checked);
  for (const file of oldCode) {
    if (!existing.has(file)) {
      problems.push(
        `${file} no longer exists: remove it from tools/coverage-old-code.json.`,
      );
    }
  }
  return { checked: checked.length, failing, problems };
}

function missedThreshold(file, entry, hasStatements) {
  if (!entry) {
    return hasStatements(file) ? [`${file}: no unit test loads it.`] : [];
  }
  const { statements, lines } = entry;
  if (statements.total === 0) {
    // Loaded by a test, but there is nothing to cover (see hasStatements).
    return [];
  }
  return Object.entries({ statements, lines })
    .filter(([, { pct }]) => pct < MIN_COVERAGE)
    .map(
      ([metric, { pct }]) =>
        `${file}: ${pct} % of the ${metric} covered, at least ${MIN_COVERAGE} % needed.`,
    );
}

module.exports = { checkCoverage, MIN_COVERAGE };
