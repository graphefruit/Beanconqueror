// Karma configuration file, see link for more information
// https://karma-runner.github.io/1.0/config/configuration-file.html

const fs = require('node:fs');
const path = require('node:path');

const {
  checkCoverage,
  FLOOR,
  lowerFloors,
  MIN_COVERAGE,
} = require('../tools/coverage-check.cjs');

const REPOSITORY = path.join(__dirname, '..');
const COVERAGE_DIR = path.join(REPOSITORY, 'coverage');
const COVERAGE_SUMMARY = path.join(COVERAGE_DIR, 'coverage-summary.json');
/**
 * Old code below the threshold, frozen. Every other TypeScript file under src/
 * needs MIN_COVERAGE percent of its statements and of its lines covered
 * (see "Coverage" in docs/ARCHITECTURE.md). Regenerate it and the floors of
 * its files with `WRITE_OLD_CODE=1 pnpm test:coverage`; both may only shrink.
 */
const OLD_CODE_FILE = path.join(REPOSITORY, 'tools/coverage-old-code.json');
const FLOOR_FILE = path.join(REPOSITORY, FLOOR);

/**
 * Whether istanbul counts statements in the file. A file with only types or
 * re-exports compiles to imports and exports alone, so no test has to load it.
 * Istanbul does not count `export default <value>` either, only the functions
 * inside the value.
 */
function hasStatements(file) {
  const ts = require('typescript');
  const { outputText } = ts.transpileModule(
    fs.readFileSync(path.join(REPOSITORY, file), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.ESNext } },
  );
  const containsFunction = (node) =>
    ts.isFunctionLike(node) || ts.forEachChild(node, containsFunction) === true;
  return ts
    .createSourceFile('output.js', outputText, ts.ScriptTarget.Latest)
    .statements.some((statement) =>
      ts.isExportAssignment(statement)
        ? containsFunction(statement.expression)
        : !ts.isImportDeclaration(statement) &&
          !ts.isExportDeclaration(statement),
    );
}

/** Checks all code against the coverage summary; returns the problems. */
function checkCode() {
  if (!fs.existsSync(COVERAGE_SUMMARY)) {
    return [
      'No coverage summary: run with --code-coverage and list coverage-istanbul before new-code-coverage in the reporters.',
    ];
  }
  const summary = JSON.parse(fs.readFileSync(COVERAGE_SUMMARY, 'utf8'));
  const oldCode = JSON.parse(fs.readFileSync(OLD_CODE_FILE, 'utf8'));
  const floor = JSON.parse(fs.readFileSync(FLOOR_FILE, 'utf8'));
  const files = fs
    .globSync('src/**/*.ts', { cwd: REPOSITORY })
    .map((file) => file.split(path.sep).join('/'))
    .sort();
  const { checked, failing, untested, problems } = checkCoverage({
    files,
    coverage: (file) => summary[path.join(REPOSITORY, file)],
    hasStatements,
    sourceLines: (file) =>
      fs.readFileSync(path.join(REPOSITORY, file), 'utf8').split('\n').length,
    oldCode,
    floor,
  });
  if (process.env.WRITE_OLD_CODE) {
    fs.writeFileSync(OLD_CODE_FILE, `${JSON.stringify(failing, null, 2)}\n`);
    fs.writeFileSync(
      FLOOR_FILE,
      `${JSON.stringify(lowerFloors(floor, untested), null, 2)}\n`,
    );
    console.log(`Wrote ${failing.length} files to ${OLD_CODE_FILE}.`);
    return [];
  }
  console.log(
    `Coverage: ${checked - oldCode.length} of ${checked} files need at least ${MIN_COVERAGE} %; ${oldCode.length} old files are listed in tools/coverage-old-code.json.`,
  );
  return problems;
}

/**
 * Fails the run when code misses MIN_COVERAGE. It reads the
 * summary that coverage-istanbul writes when the run completes, so it is
 * listed after it (`coverage` configuration of the test target in
 * angular.json). The thresholds of coverage-istanbul cannot do this: the
 * Angular builder points Karma's basePath at its temporary output folder, so
 * globs relative to the repository never match, and its coverage map only
 * knows the files that a test loads.
 */
function NewCodeCoverageReporter(config, logger) {
  const log = logger.create('new-code-coverage');

  // A summary left over from an earlier run must not pass for this one.
  this.onRunStart = () => fs.rmSync(COVERAGE_SUMMARY, { force: true });

  this.onRunComplete = (browsers, results) => {
    const problems = checkCode();
    problems.forEach((problem) => log.error(problem));
    if (problems.length > 0 && config.singleRun) {
      results.exitCode = 1;
    }
  };
}
NewCodeCoverageReporter.$inject = ['config', 'logger'];

module.exports = function (config) {
  config.set({
    basePath: '../',
    frameworks: ['jasmine', '@angular-devkit/build-angular'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage-istanbul-reporter'),
      { 'reporter:new-code-coverage': ['type', NewCodeCoverageReporter] },
    ],
    client: {
      clearContext: false, // leave Jasmine Spec Runner output visible in browser
    },
    coverageIstanbulReporter: {
      dir: COVERAGE_DIR,
      // json-summary is read by the new-code-coverage reporter.
      reports: ['html', 'lcovonly', 'json-summary', 'text-summary'],
      fixWebpackSourcePaths: true,
    },
    reporters: ['progress', 'kjhtml'],
    port: 9876,
    // A test that keeps the browser busy for some seconds on a loaded runner is no lost browser
    // (the default gives up after 5 s). As long as browserNoActivityTimeout, which ends a hung test.
    pingTimeout: 30000,
    colors: true,
    logLevel: config.LOG_INFO,
    autoWatch: true,
    browsers: ['ChromeHeadlessNoSandbox'],
    customLaunchers: {
      ChromeHeadlessNoSandbox: {
        base: 'ChromeHeadless',
        flags: ['--no-sandbox'],
      },
    },
    singleRun: false,
  });
};
