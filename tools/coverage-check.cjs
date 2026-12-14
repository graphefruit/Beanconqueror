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
 * - `oldCode`: the frozen files below the threshold, each with the percentage
 *   of its statements and lines covered when it was frozen.
 *
 * Returns the files below the threshold with their percentages (`failing`)
 * and the problems: a file below the threshold that is not old code, old code
 * whose coverage dropped below its frozen percentage (new code in an old file
 * needs tests too), and an old-code entry that reaches the threshold or no
 * longer exists, so that the list only shrinks.
 */
function checkCoverage({ files, coverage, hasStatements, oldCode }) {
  const checked = files.filter(isCheckedFile);
  const failing = {};
  const problems = [];
  for (const file of checked) {
    const entry = coverage(file);
    const reasons = missedThreshold(file, entry, hasStatements);
    const floor = oldCode[file];
    if (reasons.length > 0) {
      failing[file] = covered(entry);
      if (!floor) {
        problems.push(...reasons);
      }
      for (const metric of METRICS) {
        if (failing[file][metric] < floor?.[metric]) {
          problems.push(
            `${file}: ${failing[file][metric]} % of the ${metric} covered, ${floor[metric]} % when it was frozen in tools/coverage-old-code.json.`,
          );
        }
      }
    } else if (floor) {
      problems.push(
        `${file} reaches ${MIN_COVERAGE} %: remove it from tools/coverage-old-code.json.`,
      );
    }
  }
  const existing = new Set(checked);
  for (const file of Object.keys(oldCode)) {
    if (!existing.has(file)) {
      problems.push(
        `${file} no longer exists: remove it from tools/coverage-old-code.json.`,
      );
    }
  }
  return { checked: checked.length, failing, problems };
}

const METRICS = ['statements', 'lines'];

/** The percentages of a summary entry; nothing is covered in a file no test loads. */
function covered(entry) {
  return Object.fromEntries(
    METRICS.map((metric) => [metric, entry?.[metric].pct ?? 0]),
  );
}

/**
 * The list to write after a run: the files below the threshold, each with the
 * higher of its frozen and its measured percentages, so a run never lowers a
 * floor.
 */
function raiseFloors(oldCode, failing) {
  return Object.fromEntries(
    Object.entries(failing).map(([file, measured]) => [
      file,
      Object.fromEntries(
        METRICS.map((metric) => [
          metric,
          Math.max(measured[metric], oldCode[file]?.[metric] ?? 0),
        ]),
      ),
    ]),
  );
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

module.exports = { checkCoverage, MIN_COVERAGE, raiseFloors };
