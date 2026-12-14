// Decides which files miss the coverage threshold; used by src/karma.conf.js.

const MIN_COVERAGE = 80;

const OLD_CODE = 'tools/coverage-old-code.json';

/**
 * The measured metrics and the fields that freeze their uncovered counts in
 * tools/coverage-old-code.json. Counts, not percentages: moving tested code out
 * of an old file keeps its count, and any new untested statement raises it.
 */
const METRICS = [
  { metric: 'statements', field: 'uncoveredStatements' },
  { metric: 'lines', field: 'uncoveredLines' },
];

/** Specs, the helpers in `__tests__` folders and declarations are not checked. */
function isCheckedFile(file) {
  return (
    file.endsWith('.ts') &&
    !file.endsWith('.spec.ts') &&
    !file.endsWith('.d.ts') &&
    !file.split('/').includes('__tests__')
  );
}

/** The problems of a frozen entry whose counts are missing or not numbers. */
function invalidCounts(file, entry) {
  return METRICS.filter(({ field }) => !Number.isFinite(entry?.[field])).map(
    ({ field }) =>
      `${file}: ${field} in ${OLD_CODE} is missing or not a number.`,
  );
}

/**
 * Checks every file against the coverage summary.
 *
 * - `files`: the TypeScript files under src/, relative to the repository.
 * - `coverage(file)`: the summary entry of the file, or undefined when no
 *   test loaded it.
 * - `hasStatements(file)`: whether istanbul would count statements in it.
 * - `sourceLines(file)`: the number of lines in the file.
 * - `oldCode`: the frozen files below the threshold, each with its uncovered
 *   statements and lines when it was frozen.
 *
 * Returns the files below the threshold with their uncovered counts
 * (`failing`) and the problems: a file below the threshold that is not old
 * code, old code with more uncovered statements or lines than frozen (new code
 * in an old file needs tests too), a frozen entry without valid counts, and an
 * old-code entry that reaches the threshold or no longer exists, so that the
 * list only shrinks.
 */
function checkCoverage({
  files,
  coverage,
  hasStatements,
  sourceLines,
  oldCode,
}) {
  const checked = files.filter(isCheckedFile);
  const failing = {};
  const problems = [];
  for (const file of checked) {
    const entry = coverage(file);
    const reasons = missedThreshold(file, entry, hasStatements);
    const frozen = oldCode[file];
    if (reasons.length > 0) {
      failing[file] = uncovered(entry, () => sourceLines(file));
      if (!frozen) {
        problems.push(...reasons);
        continue;
      }
      const invalid = invalidCounts(file, frozen);
      problems.push(...invalid);
      if (invalid.length > 0) {
        continue;
      }
      for (const { metric, field } of METRICS) {
        if (failing[file][field] > frozen[field]) {
          problems.push(
            `${file}: ${failing[file][field]} ${metric} uncovered, ${frozen[field]} when it was frozen in ${OLD_CODE}. Cover the new code with tests.`,
          );
        }
      }
    } else if (frozen) {
      problems.push(
        `${file} reaches ${MIN_COVERAGE} %: remove it from ${OLD_CODE}.`,
      );
    }
  }
  const existing = new Set(checked);
  for (const file of Object.keys(oldCode)) {
    if (!existing.has(file)) {
      problems.push(`${file} no longer exists: remove it from ${OLD_CODE}.`);
    }
  }
  return { checked: checked.length, failing, problems };
}

/**
 * The uncovered counts of a summary entry. Istanbul knows nothing of a file no
 * test loads, so all its lines count as uncovered: it may not grow either.
 */
function uncovered(entry, sourceLines) {
  return Object.fromEntries(
    METRICS.map(({ metric, field }) => [
      field,
      entry ? entry[metric].total - entry[metric].covered : sourceLines(),
    ]),
  );
}

/**
 * The list to write after a run: the files below the threshold, each with the
 * lower of its frozen and its measured counts, so a run never raises a count.
 */
function lowerCounts(oldCode, failing) {
  return Object.fromEntries(
    Object.entries(failing).map(([file, measured]) => [
      file,
      Object.fromEntries(
        METRICS.map(({ field }) => [
          field,
          Number.isFinite(oldCode[file]?.[field])
            ? Math.min(measured[field], oldCode[file][field])
            : measured[field],
        ]),
      ),
    ]),
  );
}

function missedThreshold(file, entry, hasStatements) {
  if (!entry) {
    return hasStatements(file) ? [`${file}: no unit test loads it.`] : [];
  }
  if (entry.statements.total === 0) {
    // Loaded by a test, but there is nothing to cover (see hasStatements).
    return [];
  }
  return METRICS.filter(({ metric }) => entry[metric].pct < MIN_COVERAGE).map(
    ({ metric }) =>
      `${file}: ${entry[metric].pct} % of the ${metric} covered, at least ${MIN_COVERAGE} % needed.`,
  );
}

module.exports = {
  checkCoverage,
  invalidCounts,
  lowerCounts,
  METRICS,
  MIN_COVERAGE,
  OLD_CODE,
};
