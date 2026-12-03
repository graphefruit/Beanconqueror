// Karma configuration file, see link for more information
// https://karma-runner.github.io/1.0/config/configuration-file.html

const fs = require('node:fs');
const path = require('node:path');

/**
 * New code, as globs relative to the repository root. `pnpm test:coverage`
 * fails when a TypeScript file matched here has less than
 * NEW_CODE_MIN_COVERAGE percent of its statements or of its lines covered by
 * unit tests, or when no unit test loads it. Add every new folder, and every
 * new file in a folder that is not listed, in the commit that creates it
 * (see "Coverage of new code" in docs/ARCHITECTURE.md). Only code under src/
 * can be listed: the test build instruments nothing else.
 */
const NEW_CODE = [
  'src/app/graph-section/graph/graph-add/graph-add.component.ts',
  'src/app/graph-section/graph/graph-detail/**',
  'src/app/graph-section/graph/graph-edit/graph-edit.component.ts',
  'src/app/graph-section/graph/graph.page.ts',
  'src/app/baristamode/barista/barista-graph-height.ts',
  'src/app/beans/bean-archive-popover/bean-archive-popover.component.ts',
  'src/app/beans/bean-filter/bean-filter.component.ts',
  'src/app/beans/bean-internal-share-code-generator/bean-internal-share-code-generator.component.ts',
  'src/app/beans/bean-modal-select/bean-modal-select.component.ts',
  'src/app/beans/bean-sort/bean-sort.component.ts',
  'src/app/beans/beans-add/beans-add.component.ts',
  'src/app/beans/beans-detail/beans-detail.component.ts',
  'src/app/beans/beans-edit/beans-edit.component.ts',
  'src/app/brew-parameter/*-parameter/**',
  'src/app/brew/associated-brews/associated-brews.component.ts',
  'src/app/brew/brew-choose-preparation-to-brew/brew-choose-preparation-to-brew.component.ts',
  'src/app/brew/brew-detail/brew-detail.component.ts',
  'src/app/brew/brew-flavor-picker/brew-flavor-picker.component.ts',
  'src/app/brew/brew-modal-import-shot-gaggimate/brew-modal-import-shot-gaggimate.component.ts',
  'src/app/brew/brew-modal-import-shot-gaggiuino/brew-modal-import-shot-gaggiuino.component.ts',
  'src/app/brew/brew-modal-import-shot-meticulous/brew-modal-import-shot-meticulous.component.ts',
  'src/app/brew/brew-popover-cut/brew-popover-cut.component.ts',
  'src/app/brew/brew-rating/brew-rating.component.ts',
  'src/app/brew/brew-sort/brew-sort.component.ts',
  'src/app/mill/mill-add/mill-add.component.ts',
  'src/app/mill/mill-detail/mill-detail.component.ts',
  'src/app/mill/mill-edit/mill-edit.component.ts',
  'src/app/mill/mill-modal-select/mill-modal-select.component.ts',
  'src/app/mill/mill.page.ts',
  'src/app/preparation/preparation-add/preparation-add.component.ts',
  'src/app/preparation/preparation-add-type/preparation-add-type.component.ts',
  'src/app/preparation/preparation-connected-device/preparation-connected-device.component.ts',
  'src/app/preparation/preparation-custom-parameters/preparation-custom-parameters.component.ts',
  'src/app/preparation/preparation-detail/preparation-detail.component.ts',
  'src/app/preparation/preparation-edit/preparation-edit.component.ts',
  'src/app/preparation/preparation-edit-tool/preparation-edit-tool.component.ts',
  'src/app/preparation/preparation-modal-select/preparation-modal-select.component.ts',
  'src/app/preparation/preparation-sort/preparation-sort.component.ts',
  'src/app/preparation/preparation-sort-tools/preparation-sort-tools.component.ts',
  'src/app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component.ts',
  'src/app/preparation/preparation.page.ts',
  'src/app/helper/helper-water-hardness/**',
  'src/app/info/info-links.component.ts',
  'src/app/info/licences/**',
  'src/app/profile/**',
  'src/app/roasting-section/green-beans/**',
  'src/app/roasting-section/roasting-machine/**',
  'src/app/settings/group/**',
  'src/app/settings/sections/**',
  'src/app/settings/settings-group.page.ts',
  'src/app/settings/settings-devices.ts',
  'src/app/settings/settings-editor.ts',
  'src/app/settings/settings-popover-bluetooth-actions/*.ts',
  'src/app/statistic/statistic.page.ts',
  'src/app/water-section/water/water-add-type/water-add-type.component.ts',
  'src/app/water-section/water/water-detail/water-detail.component.ts',
  'src/app/water-section/water/water-edit/water-edit.component.ts',
  'src/app/water-section/water/water-modal-select/water-modal-select.component.ts',
  'src/app/water-section/water/water.page.ts',
  'src/brew-session/**',
  'src/classes/angular/check-no-changes.ts',
  'src/classes/changeTracking/**',
  'src/classes/log/**',
  'src/classes/preparationDevice/sanremo/sanremo-stop-rules.ts',
  'src/components/actions-popover/actions-popover.component.ts',
  'src/components/async-image/**',
  'src/components/baristamode-brew-information/baristamode-brew-information.component.ts',
  'src/components/bean-information/bean-information.component.ts',
  'src/components/beans/bean-form-fields.ts',
  'src/components/beans/bean-freeze-information/bean-freeze-information.component.ts',
  'src/components/beans/bean-general-information/bean-general-information.component.ts',
  'src/components/beans/bean-roast-information/bean-roast-information.component.ts',
  'src/components/beans/bean-sort-information/bean-sort-information.component.ts',
  'src/components/beans/detail/bean-detail-sort-information/bean-detail-sort-information.component.ts',
  'src/components/beans/green-bean-general-information/green-bean-general-information.component.ts',
  'src/components/brew-information/brew-information.component.ts',
  'src/components/brew-ratio-card/**',
  'src/components/brew-share/**',
  'src/components/cloud-model-picker/**',
  'src/components/brews/brew-brewing-graph/live-series-state.ts',
  'src/components/brews/graph/**',
  'src/components/cupping-flavors/cupping-flavors.component.ts',
  'src/components/cupping-radar/cupping-radar.component.ts',
  'src/components/graph-display-card/**',
  'src/components/graph-information-card/graph-information-card.component.ts',
  'src/components/green-bean-information/green-bean-information.component.ts',
  'src/components/header/**',
  'src/components/mill-information-card/mill-information-card.component.ts',
  'src/components/parameter/**',
  'src/components/photo-view/**',
  'src/components/preparation-information-card/preparation-information-card.component.ts',
  'src/components/roasting-machine-information-card/roasting-machine-information-card.component.ts',
  'src/components/segment-label/**',
  'src/components/reorder-buttons/**',
  'src/components/virtual-list/**',
  'src/components/water-information-card/water-information-card.component.ts',
  'src/classes/settings/importedUserProfile.ts',
  'src/classes/settings/settingsSecrets.ts',
  'src/directive/chip-button.directive.ts',
  'src/directive/choose-date.directive.ts',
  'src/directive/control-description.directive.ts',
  'src/directive/datetime-button-label.directive.ts',
  'src/directive/icon-button.directive.ts',
  'src/directive/item-button.directive.ts',
  'src/directive/long-press.directive.ts',
  'src/directive/picker-field.directive.ts',
  'src/directive/range-name.directive.ts',
  'src/directive/tab-panel.directive.ts',
  'src/native/caffeine-health-plugin.ts',
  'src/pipes/brew/brewOfRow.ts',
  'src/popover/bluetooth-device-chooser-popover/**',
  'src/popover/data-corruption-found/**',
  'src/popover/filesystem-error-popover/**',
  'src/popover/meticulous-help-popover/**',
  'src/popover/photo-popover/**',
  'src/popover/settings-choose-automatic-backup-to-import/**',
  'src/native/quick-action-plugin.ts',
  'src/native/widget-plugin.ts',
  'src/services/a11y/**',
  'src/services/attachmentManifest/**',
  'src/services/automaticBackup/**',
  'src/services/backup-format-rules.ts',
  'src/services/beanUsage/**',
  'src/services/brewReferences/**',
  'src/services/changeTracking/**',
  'src/services/dataUpdates/**',
  'src/services/deletionJournal/**',
  'src/services/deviceIdentity/**',
  'src/services/documentLanguage/**',
  'src/services/excel-import-rules.ts',
  'src/services/nfcService/nfc-service.service.ts',
  'src/services/nfcService/nfc-tag-link.ts',
  'src/services/ports/**',
  'src/services/preImportBackup/pre-import-backup.service.ts',
  'src/services/quickAction/**',
  'src/services/tabletLayout/**',
  'src/services/textToSpeech/**',
  'src/services/theme/theme-plugins.ts',
  'src/services/translate/**',
  'src/services/uiAnalytics.ts',
  'src/services/uiHealthKit.ts',
  'src/services/widgetSnapshot/**',
  'src/stores/**',
  'src/test-utils/known-wrong.ts',
];
const NEW_CODE_MIN_COVERAGE = 80;

const REPOSITORY = path.join(__dirname, '..');
const COVERAGE_DIR = path.join(REPOSITORY, 'coverage');
const COVERAGE_SUMMARY = path.join(COVERAGE_DIR, 'coverage-summary.json');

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

/** Checks the new code against the coverage summary; returns the problems. */
function checkNewCode() {
  if (!fs.existsSync(COVERAGE_SUMMARY)) {
    return [
      'No coverage summary: run with --code-coverage and list coverage-istanbul before new-code-coverage in the reporters.',
    ];
  }
  const summary = JSON.parse(fs.readFileSync(COVERAGE_SUMMARY, 'utf8'));
  const problems = [];
  const files = new Set();
  for (const glob of NEW_CODE) {
    const matches = fs
      .globSync(glob, { cwd: REPOSITORY })
      .map((file) => file.split(path.sep).join('/'))
      .filter(isCheckedFile);
    if (matches.length === 0) {
      problems.push(
        `NEW_CODE in src/karma.conf.js: ${glob} matches no TypeScript file (list a folder as 'folder/**').`,
      );
    }
    matches.forEach((file) => files.add(file));
  }

  const rows = [];
  for (const file of [...files].sort()) {
    const coverage = summary[path.join(REPOSITORY, file)];
    if (!coverage) {
      if (hasStatements(file)) {
        rows.push(`  ${'not loaded'.padStart(19)}  ${file}`);
        problems.push(`${file} is new code, but no unit test loads it.`);
      }
      continue;
    }
    const { statements, lines } = coverage;
    if (statements.total === 0) {
      // Loaded by a test, but there is nothing to cover (see hasStatements).
      continue;
    }
    rows.push(
      `  ${`${statements.pct} %`.padStart(10)} ${`${lines.pct} %`.padStart(8)}  ${file}`,
    );
    for (const [metric, { pct }] of Object.entries({ statements, lines })) {
      if (pct < NEW_CODE_MIN_COVERAGE) {
        problems.push(
          `${file}: ${pct} % of the ${metric} covered, at least ${NEW_CODE_MIN_COVERAGE} % needed.`,
        );
      }
    }
  }
  console.log(
    [
      `New code (NEW_CODE in src/karma.conf.js), at least ${NEW_CODE_MIN_COVERAGE} % per file:`,
      '  statements    lines  file',
      ...rows,
    ].join('\n'),
  );
  return problems;
}

/**
 * Fails the run when the new code misses NEW_CODE_MIN_COVERAGE. It reads the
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
    const problems = checkNewCode();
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
