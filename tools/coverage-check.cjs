// Decides which files miss the coverage threshold; used by src/karma.conf.js.

const MIN_COVERAGE = 80;

const FLOOR = 'tools/coverage-floor.json';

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
 * - `sourceLines(file)`: the lines of a file no test loads; istanbul knows
 *   nothing of it, so all of them count as untested.
 * - `oldCode`: the frozen list of files that are below the threshold.
 * - `floor`: how many statements of each old file may lack a test. A count, not
 *   a percentage: moving tested code out of an old file keeps it, and a new
 *   statement without a test raises it.
 *
 * Returns the files below the threshold (`failing`), their statements without
 * a test (`untested`) and the problems: a file below the threshold that is not
 * old code, old code with more untested statements than its floor, and an
 * old-code entry that reaches the threshold or no longer exists, so that the
 * list only shrinks.
 */
function checkCoverage({
  files,
  coverage,
  hasStatements,
  sourceLines,
  oldCode,
  floor,
}) {
  const checked = files.filter(isCheckedFile);
  const old = new Set(oldCode);
  const failing = [];
  const untested = {};
  const problems = [];
  for (const file of checked) {
    const entry = coverage(file);
    const reasons = missedThreshold(file, entry, hasStatements);
    if (reasons.length > 0) {
      failing.push(file);
      untested[file] = entry
        ? entry.statements.total - entry.statements.covered
        : sourceLines(file);
      if (!old.has(file)) {
        problems.push(...reasons);
      } else if (untested[file] > (floor[file] ?? 0)) {
        problems.push(
          `${file}: ${untested[file]} statements without a test, at most ${floor[file] ?? 0} in ${FLOOR}. Cover the new code with tests.`,
        );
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
  return { checked: checked.length, failing, untested, problems };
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

/** The floors to write after a run: never higher than before, only for old code. */
function lowerFloors(floor, untested) {
  return Object.fromEntries(
    Object.entries(untested).map(([file, count]) => [
      file,
      Math.min(count, floor[file] ?? count),
    ]),
  );
}

module.exports = { checkCoverage, FLOOR, lowerFloors, MIN_COVERAGE };
