// @ts-check
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier/flat';
import playwright from 'eslint-plugin-playwright';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const BLUETOOTH_IMPORTS = {
  group: ['**/coffeeBluetoothDevices/**', 'cordova-plugin-ble-central'],
  message: 'Device state comes from DeviceState (R3).',
};

/** Imports the redesigned screens and building blocks do without (DEVELOPING.md, R2-R4, R12). */
const REDESIGN_IMPORTS = [
  {
    group: [
      '**/ui*Storage',
      '**/ui*Storage.*',
      '**/uiStorage',
      '**/storageClass',
    ],
    message: 'Read a store and write through its commands (R2).',
  },
  BLUETOOTH_IMPORTS,
  {
    group: ['**/queueService/**', '**/appEvent/**'],
    message: 'Changes come from store signals, not from a bus (R3).',
  },
  {
    group: ['@angular/animations', '@angular/animations/**'],
    message: 'Motion is CSS on transform and opacity (R12).',
  },
  // Libraries that leave with the redesign. Anchored, so a local file such as './regression'
  // stays allowed. A <swiper-container> in a template is not caught here.
  {
    regex: '^lodash(/|$)',
    message: 'Use native Array and Object methods or structuredClone.',
  },
  {
    regex: '^ngx-stars$',
    message:
      'Show and edit a rating with a building block in src/components/ui.',
  },
  {
    regex: '^swiper(/|$)',
    message: 'Page through content with CSS scroll snapping.',
  },
  {
    regex: '^regression$',
    message: 'Fit a trend line with a tested pure function next to the graph.',
  },
  {
    regex: '^javascript-color-gradient$',
    message: 'Colours come from the tokens in src/theme/bq-tokens.scss (R11).',
  },
];

/**
 * An app language such as 'zh_TW' is no language tag: Intl, toLocale* and localeCompare throw on it,
 * and a list that throws while it renders stays empty.
 */
const RAW_LANGUAGE = [
  ['NewExpression[callee.object.name="Intl"]', 0],
  ['CallExpression[callee.property.name=/^toLocale/]', 0],
  ['CallExpression[callee.property.name="localeCompare"]', 1],
].map(([call, at]) => ({
  // The type stands beside the name `undefined`, because a missing name compares equal to it.
  selector:
    `${call}[arguments.${at}]` +
    `:not([arguments.${at}.type=/^(Literal|ArrayExpression)$/])` +
    `:not([arguments.${at}.type="Identifier"][arguments.${at}.name="undefined"])` +
    `:not([arguments.${at}.callee.name="languageTag"])`,
  message:
    'Pass languageTag(language) (src/stores/core/number-text.ts); an app language such as "zh_TW" throws here.',
}));

/** Code the redesigned screens and building blocks do without. */
const REDESIGN_SYNTAX = [
  ...RAW_LANGUAGE,
  {
    selector: 'NewExpression[callee.name="EventEmitter"]',
    message: 'Report to the parent through output() (R3).',
  },
  {
    selector:
      'CallExpression[callee.object.name="Camera"][callee.property.name="getPhoto"]',
    message: 'Photos go through UIImage and its error handling.',
  },
  {
    selector: 'MemberExpression[property.name=/^bypassSecurityTrust/]',
    message: 'No bypass of Angular sanitising in new code.',
  },
];

/**
 * Where the form of a brew, its live view and the page of the barista mode are built anew. They
 * consist of small parts, each with one task, so their files are kept shorter than others.
 */
const BREW_PARTS = [
  'src/app/baristamode/barista-live',
  'src/app/brew/brew-form',
  'src/app/brew/live',
  'src/app/brew/machines',
  'src/app/brew/sheets',
  'src/components/brews/devices-sheet',
  'src/components/brews/graph/line-chips',
  'src/components/brews/live',
  'src/components/brews/note-line',
  'src/components/parameter/brew-form-preview',
];
const inBrewParts = (files) => BREW_PARTS.map((folder) => `${folder}/${files}`);

/** Imports all of these do without: only the brew session hears a device or tells it something. */
const BREW_PART_IMPORTS = [
  ...REDESIGN_IMPORTS,
  {
    regex: '/classes/(devices(/(?!types$)|$)|preparationDevice(/|$))',
    allowTypeImports: true,
    message:
      'What a device measures comes from the brew session, which also tells it what to do; import a type with "import type" (R3).',
  },
];

/** Beside them, what has a template. */
const BREW_COMPONENT_IMPORTS = [
  ...BREW_PART_IMPORTS,
  {
    regex: '/classes/brew/brew$',
    message:
      'A component gets what it shows as plain data, and the state of the form alone writes a brew (R2).',
  },
];

/** And what stands in the form or the live view: it tells what was done, and the page does it. */
const BREW_FIELD_IMPORTS = [
  ...BREW_COMPONENT_IMPORTS,
  {
    group: ['**/*-commands', '**/*-runner', '**/open-sheet'],
    message:
      'Tell the page through output() what was done; it saves and opens.',
  },
  {
    regex: '^@ionic/angular$',
    importNamePattern: 'Controller$',
    message: 'Tell the page through output() what is to open.',
  },
];

/** What stands above the brew session, a layer below the screens (DEVELOPING.md, R4). */
const ABOVE_SESSION = [
  {
    group: [
      '**/app/**',
      '**/components/**',
      '**/directive/**',
      '**/pipes/**',
      '**/popover/**',
    ],
    message:
      'Screens and components read the brew session; it knows none (R4).',
  },
  {
    group: ['**/native/**'],
    message: 'The brew session runs without native plugins.',
  },
];

/** Imports the brew session does without. */
const SESSION_IMPORTS = [
  ...REDESIGN_IMPORTS,
  ...ABOVE_SESSION,
  {
    // Every package but these: a list of the plugins would let the next one pass.
    regex: '^(?!\\.|src/|@angular/|(rxjs|moment)(/|$))',
    message:
      'The brew session runs without Ionic, plugins and a DOM; its packages are rxjs and moment.',
  },
  {
    regex: '^@angular/',
    allowImportNames: ['computed', 'signal', 'untracked'],
    allowTypeImports: true,
    message:
      'Of Angular the brew session uses signals only; import a type with "import type".',
  },
];

const FOR_THE_SERVICE =
  'The service gives a brew what it has of the app and its end; all else is a part of the session.';

/** The same where a brew session meets the app around it. */
const SESSION_SERVICE_IMPORTS = [
  ...REDESIGN_IMPORTS.filter((imports) => imports !== BLUETOOTH_IMPORTS),
  ...ABOVE_SESSION,
  {
    regex:
      '^(?!\\.|src/|@angular/core$|@ionic/angular$|@ngx-translate/core$|rxjs(/|$))',
    message: FOR_THE_SERVICE,
  },
  {
    regex: '^@angular/core$',
    allowImportNames: [
      'DestroyRef',
      'effect',
      'inject',
      'Service',
      'untracked',
    ],
    message: FOR_THE_SERVICE,
  },
  {
    regex: '^@ionic/angular$',
    allowImportNames: ['Platform'],
    message: FOR_THE_SERVICE,
  },
  {
    regex: '^@ngx-translate/core$',
    allowImportNames: ['TranslateService'],
    message: FOR_THE_SERVICE,
  },
];

/** Code the brew session does without (DEVELOPING.md, R3, R4). */
const SESSION_SYNTAX = [
  ...RAW_LANGUAGE,
  {
    selector: 'NewExpression[callee.name="EventEmitter"]',
    message: 'The brew session reports through an Observable (R3).',
  },
  {
    selector: 'ImportExpression',
    message:
      'Import at the top of the file, where the layers are checked (R4).',
  },
  {
    selector: [
      'CallExpression[callee.property.name="getInstance"]',
      'MemberExpression[object.name=/^[A-Z]/][property.name="instance"]',
      'PropertyDefinition[static=true][key.name="instance"]',
    ].join(),
    message:
      'What the brew session needs comes in as a parameter, not from a static instance (R4).',
  },
];

/** The file that holds the machine of a brew takes it from the app and ends it with the screen, so it injects. */
const SESSION_MACHINE_IMPORTS = SESSION_IMPORTS.filter(
  ({ regex }) => regex !== '^@angular/',
);

/** UI files from before the redesign rules. Whoever rebuilds one takes it out here; no file is added. */
const OLD_UI_FILES = [
  'src/app/app.component.ts',
  'src/app/baristamode/barista/barista.page.ts',
  'src/app/baristamode/baristamode-statistics/baristamode-statistics.page.ts',
  'src/app/beans/bean-archive-popover/bean-archive-popover.component.ts',
  'src/app/beans/bean-filter/bean-filter.component.ts',
  'src/app/beans/bean-menu.ts',
  'src/app/beans/bean-modal-select/bean-modal-select.component.ts',
  'src/app/beans/bean-popover-freeze/bean-popover-freeze.component.ts',
  'src/app/beans/bean-popover-unfreeze/bean-popover-unfreeze.component.ts',
  'src/app/beans/beans.page.ts',
  'src/app/brew/brew-add/brew-add.component.ts',
  'src/app/brew/brew-choose-graph-reference/brew-choose-graph-reference.component.ts',
  'src/app/brew/brew-edit/brew-edit.component.ts',
  'src/app/brew/brew-filter/brew-filter.component.ts',
  'src/app/brew/brew-flow/brew-flow.component.ts',
  'src/app/brew/brew-maximize-controls/brew-maximize-controls.component.ts',
  'src/app/brew/brew-popover-cut/brew-popover-cut.component.ts',
  'src/app/brew/brew-rating/brew-rating.component.ts',
  'src/app/brew/brew.page.ts',
  'src/app/settings/sections/rating-scale.component.ts',
  'src/app/settings/sections/settings-visualizer.component.ts',
  'src/app/unwrapped/unwrapped-modal.component.ts',
  'src/components/bean-information/bean-information.component.ts',
  'src/components/beans/detail/bean-detail-sort-information/bean-detail-sort-information.component.ts',
  'src/components/brew-graph-reference-card/brew-graph-reference-card.component.ts',
  'src/components/brew-information/brew-information.component.ts',
  'src/components/brew-timer/brew-timer.component.ts',
  'src/components/brews/brew-brewing-graph/brew-brewing-graph.component.ts',
  'src/components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component.ts',
  'src/components/brews/brew-brewing/brew-brewing.component.ts',
  'src/components/brews/graph/brew-graph-view/brew-graph-view.component.ts',
  'src/components/brews/graph/flow-profile-reader.service.ts',
  'src/components/timer/timer.component.ts',
  'src/directive/long-press.directive.ts',
  'src/directive/stars-name.directive.ts',
  'src/directive/transform-date.ts',
  'src/popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component.ts',
  'src/popover/loading-popover/loading-popover.component.ts',
  'src/popover/photo-popover/photo-popover.component.ts',
  'src/popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component.ts',
  // These come with branches that were open when the list was made.
  'src/app/beans/bean-archive/bean-archive-flow.ts',
  'src/app/graph-section/graph/graph-detail/graph-detail.component.ts',
  'src/popover/whats-new/whats-new-start.ts',
];

/** Files with more than 600 lines when the limit came. One that gets below it is taken out here; no file is added. */
const LARGE_FILES = [
  'src/app/app.component.ts',
  'src/app/beans/bean-form/bean-form.component.ts',
  'src/app/beans/bean-scan/bean-scan.component.ts',
  'src/app/beans/beans-detail/beans-detail.component.ts',
  'src/app/beans/beans.page.ts',
  'src/app/brew/brew-detail/brew-detail.component.ts',
  'src/app/brew/brew.page.ts',
  'src/app/equipment/equipment-list-page.ts',
  'src/app/preparation/machine/sections/sanremo-section.component.ts',
  'src/app/preparation/preparation-edit/preparation-form.component.ts',
  'src/app/profile/data/data-backup.component.ts',
  'src/app/roasting-section/roast/roast-form.component.ts',
  'src/app/statistic/statistic-view.ts',
  'src/classes/devices/acaia/acaia.ts',
  'src/classes/preparationDevice/sanremo/sanremoYOUDevice.ts',
  'src/classes/settings/settings.ts',
  'src/classes/storageClass.ts',
  'src/components/brews/brew-brewing-graph/brew-brewing-graph.component.ts',
  'src/components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component.ts',
  'src/components/brews/brew-brewing/brew-brewing.component.ts',
  'src/components/brews/graph/uplot-renderer.ts',
  'src/popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component.ts',
  'src/services/brewImport/brew-import.service.ts',
  'src/services/coffeeBluetoothDevices/coffee-bluetooth-devices.service.ts',
  'src/services/intentHandler/brew-handoff.decoder.ts',
  'src/services/intentHandler/intent-handler.service.ts',
  'src/services/uiExcel.ts',
  'src/services/uiExportImportHelper.ts',
  'src/services/uiFileHelper.ts',
  'src/services/uiUpdate.ts',
  'src/stores/preparations/preparation-form-rules.ts',
  'src/stores/settings/backup-commands.ts',
  'src/stores/settings/settings-registry.ts',
  // Grows in a branch that was open when the list was made.
  'src/app/beans/bean-card/bean-card.component.ts',
];

export default defineConfig(
  {
    // A disable comment that no longer disables anything fails, so it cannot outlive its reason.
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['**/*.ts'],
    ignores: ['e2e/**'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      ...angular.configs.tsRecommended,
      prettier,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    processor: angular.processInlineTemplates,
    rules: {
      // Block for overrides that ENABLE non-default rules.
      eqeqeq: ['error'], // prefer '===' over '=='
      '@angular-eslint/prefer-signals': ['error'],
      '@angular-eslint/prefer-output-emitter-ref': ['error'],
      '@angular-eslint/prefer-signal-model': ['error'],
      // Thresholds from a trial run on 03.12.2026; the longer functions of that day are frozen.
      'max-lines-per-function': [
        'error',
        { max: 60, skipBlankLines: true, skipComments: true },
      ],
      complexity: ['error', 15],
      // End of overrides that ENABLE non-default rules.

      // Block for overrides that DISABLE default rules.
      // This is used for rules that cause too many linter errors in the current
      // codebase. If a higher degree of safety is desired, these will have to
      // be enabled step by step again when most of the errors are fixed.
      '@typescript-eslint/no-unsafe-argument': ['off'],
      '@typescript-eslint/no-unsafe-assignment': ['off'],
      '@typescript-eslint/no-unsafe-call': ['off'],
      '@typescript-eslint/no-unsafe-member-access': ['off'],
      '@typescript-eslint/prefer-nullish-coalescing': ['off'],
      // End of overrides that DISABLE default rules

      // Block for overrides that DOWNGRADE default rules to warnings.
      // This is used for linter errors that are stylistic issues and that are
      // (mostly) easily fixable, which is why we want to see them. Yet we don't
      // want to see them as errors, as 'real' errors are too hard to spot when
      // every file is full of errors.
      '@angular-eslint/directive-selector': [
        'warn', // downgrade to warning for Beanconqueror
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'warn', // downgrade to warning for Beanconqueror
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      '@angular-eslint/component-class-suffix': ['warn'],

      '@typescript-eslint/array-type': ['warn'],
      '@typescript-eslint/dot-notation': ['warn'],
      '@typescript-eslint/no-inferrable-types': ['warn'],
      '@typescript-eslint/no-unused-vars': ['warn'],
      '@typescript-eslint/prefer-includes': ['warn'],
      '@typescript-eslint/prefer-optional-chain': ['warn'],
      '@typescript-eslint/require-await': ['warn'],
      // End of overrides that DOWNGRADE default rules to warnings

      // Block for overrides that CHANGE the OPTIONS of default rules
      // A type check is switched off only with a reason; never by @ts-ignore.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': 'allow-with-description',
          minimumDescriptionLength: 10,
        },
      ],
      // End of overrides that CHANGE the OPTIONS of default rules
    },
  },
  {
    // Every grinder screen has moved, so all UI code reads MillStore and writes through
    // MillCommands (R2). The app start alone still opens the storage, as for every collection.
    // Comes before the redesigned folders, whose stricter list replaces it there.
    files: ['src/app/**/*.ts', 'src/components/**/*.ts', 'src/popover/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**', 'src/app/app.component.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/uiMillStorage', '**/uiMillStorage.*'],
              message: 'Read MillStore and write through MillCommands (R2).',
            },
          ],
        },
      ],
    },
  },
  {
    // Everywhere, not only in the UI: a rule or a service builds the texts of a list, too. The blocks
    // below replace this list, so theirs start with the same entries.
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: { 'no-restricted-syntax': ['error', ...RAW_LANGUAGE] },
  },
  {
    // A large file is hard to review and invites copies, so a new one is split.
    files: ['src/**/*.ts'],
    ignores: [
      '**/*.spec.ts',
      '**/__tests__/**',
      'src/generated/**',
      ...LARGE_FILES,
    ],
    rules: {
      'max-lines': [
        'error',
        { max: 600, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    // The rules of the redesigned screens hold for every UI file, so that a new screen is covered
    // before someone adds its folder to the list below.
    files: [
      'src/app/**/*.ts',
      'src/components/**/*.ts',
      'src/directive/**/*.ts',
      'src/popover/**/*.ts',
    ],
    ignores: ['**/*.spec.ts', '**/__tests__/**', ...OLD_UI_FILES],
    rules: {
      'no-restricted-imports': ['error', { patterns: REDESIGN_IMPORTS }],
      'no-restricted-syntax': ['error', ...REDESIGN_SYNTAX],
    },
  },
  {
    // Redesigned screens read stores and write through store commands (R2, R3, R4 in
    // DEVELOPING.md); building blocks get their data only through inputs (R1, R2).
    files: [
      'src/components/ui/**/*.ts',
      'src/app/profile/**/*.ts',
      'src/app/settings/group/**/*.ts',
      'src/app/settings/settings-group.page.ts',
      'src/app/info/info-help.component.ts',
      'src/app/info/log/log-content.component.ts',
      'src/app/mill/**/*.ts',
      'src/app/beans/bean-form/**/*.ts',
      'src/app/beans/bean-chooser/**/*.ts',
      'src/app/beans/ai-import/**/*.ts',
      'src/app/beans/bean-freeze/**/*.ts',
      'src/app/equipment/**/*.ts',
      'src/app/water-section/water/**/*.ts',
      'src/app/vessel/**/*.ts',
      'src/app/preparation/preparation-add/**/*.ts',
      'src/app/preparation/preparation-edit/**/*.ts',
      'src/app/preparation/preparation-tools/**/*.ts',
      'src/app/preparation/preparation-detail-page/**/*.ts',
      'src/app/preparation/machine/**/*.ts',
      'src/app/sanremo/**/*.ts',
      'src/app/statistic/**/*.ts',
      'src/app/roasting-section/roast/**/*.ts',
      // Shared by the brew and these screens; the block planned for src/stores/** replaces the entry.
      'src/stores/sanremo/sanremo-machines.service.ts',
    ],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: REDESIGN_IMPORTS }],
      'no-restricted-syntax': ['error', ...REDESIGN_SYNTAX],
    },
  },
  {
    files: ['src/components/ui/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...REDESIGN_IMPORTS,
            {
              group: ['**/stores/**', '**/services/**'],
              message:
                'A building block gets its data through input() and reports through output().',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        ...REDESIGN_SYNTAX,
        {
          selector: 'CallExpression[callee.name="inject"]',
          message:
            'A building block injects nothing; it gets its data through input().',
        },
        {
          selector:
            'MethodDefinition[kind="constructor"] > FunctionExpression[params.length>0]',
          message:
            'A building block injects nothing; it gets its data through input().',
        },
      ],
    },
  },
  {
    files: inBrewParts('**/*.ts'),
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'max-lines': [
        'error',
        { max: 250, skipBlankLines: true, skipComments: true },
      ],
      'no-restricted-imports': ['error', { patterns: BREW_PART_IMPORTS }],
    },
  },
  {
    files: inBrewParts('**/*.{component,page}.ts'),
    ignores: ['**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: BREW_COMPONENT_IMPORTS }],
    },
  },
  {
    files: [
      'src/app/brew/brew-form/{cards,fields,plate}/**/*.component.ts',
      'src/components/brews/graph/line-chips/**/*.component.ts',
      'src/components/brews/{live,note-line}/**/*.component.ts',
    ],
    ignores: ['**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: BREW_FIELD_IMPORTS }],
    },
  },
  {
    // Rules calculate with plain data (R4, R19). A type disappears when the app is built, so it is no
    // dependency.
    files: ['src/stores/**/*-rules.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/*.store',
                '**/*-commands',
                '**/*-runner',
                '**/services/ui*',
                '**/app/**',
                '**/popover/**',
              ],
              allowTypeImports: true,
              message:
                'What a rule needs comes in as a parameter; import its type with "import type" (R4).',
            },
          ],
        },
      ],
    },
  },
  {
    // For what runs a brew without a screen: every view can read the same brew, a test needs no DOM.
    files: ['src/brew-session/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: SESSION_IMPORTS }],
      'no-restricted-syntax': ['error', ...SESSION_SYNTAX],
    },
  },
  {
    files: [
      'src/brew-session/brew-sessions.service.ts',
      'src/brew-session/run-brew.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: SESSION_SERVICE_IMPORTS }],
    },
  },
  {
    // Rules calculate with plain data (R4, R19).
    files: ['src/brew-session/rules/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...SESSION_IMPORTS,
            {
              regex: '^(@angular/|rxjs(/|$))',
              message:
                'A rule gets and gives plain values, no signal and no stream (R4).',
            },
            {
              // With what keeps a state or injects in the store core; its other files calculate.
              group: [
                '**/services/**',
                '**/stores/core/app-clock',
                '**/stores/core/card-level-actions',
                '**/stores/core/card-level-choice',
                '**/stores/core/collection-store',
                '**/stores/core/store-hub',
              ],
              message: 'What a rule needs comes in as a parameter (R4).',
            },
            {
              regex: '/stores/(?!core/|.*-rules$)',
              message:
                'Of the stores a rule imports other rules and the helpers in core/ (R19).',
            },
            {
              regex: '/classes/(?!devices/types$)',
              allowTypeImports: true,
              message:
                'A rule builds no class; import its type with "import type" (R19).',
            },
            {
              regex: '^\\.\\./(?!\\.)',
              allowTypeImports: true,
              message:
                'Rules stand below the brew session; import its types with "import type" (R4).',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        ...SESSION_SYNTAX,
        {
          selector: [
            'MemberExpression[object.name="Date"][property.name="now"]',
            'NewExpression[callee.name="Date"][arguments.length=0]',
            'CallExpression[callee.name="moment"][arguments.length=0]',
            'CallExpression[callee.object.name="moment"][arguments.length=0]',
          ].join(),
          message: 'A rule is given the time; it reads no clock (R4).',
        },
        {
          selector:
            ':matches(Program, ExportNamedDeclaration) > VariableDeclaration[kind!="const"]',
          message: 'A rule remembers nothing between two calls (R4).',
        },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'document',
          'localStorage',
          'performance',
          'sessionStorage',
          'setInterval',
          'setTimeout',
          'window',
        ].map((name) => ({
          name,
          message: 'A rule only calculates: no storage, no timer, no DOM (R4).',
        })),
      ],
    },
  },
  {
    files: ['src/brew-session/machine-connections.service.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: SESSION_MACHINE_IMPORTS }],
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: {
      // jasmine assertions return lots of floating promises, which is fine
      // in test code
      '@typescript-eslint/no-floating-promises': ['off'],
      // Size limits are for production code; a describe block holds all tests of a unit.
      'max-lines-per-function': ['off'],
      complexity: ['off'],
    },
  },
  {
    // Roles and accessible names are the interface between app and tests (DEVELOPING.md, "Test
    // API"); fixed waits and CSS locators break with every markup change.
    files: ['e2e/**/*.ts'],
    extends: [playwright.configs['flat/recommended']],
    languageOptions: { parser: tseslint.parser },
    rules: {
      // Helpers named expect… assert as well (e2e/support).
      'playwright/expect-expect': [
        'warn',
        { assertFunctionPatterns: ['^expect'] },
      ],
      'playwright/missing-playwright-await': ['error'],
      'playwright/no-element-handle': ['error'],
      'playwright/no-focused-test': ['error'],
      'playwright/no-force-option': ['error'],
      'playwright/no-raw-locators': ['error'],
      'playwright/no-wait-for-selector': ['error'],
      'playwright/no-wait-for-timeout': ['error'],
      'playwright/prefer-native-locators': ['error'],
      'playwright/prefer-web-first-assertions': ['error'],
      // test.fixme quarantines a flaky test with its cause (CLAUDE.md), so it stays visible only.
      'playwright/no-skipped-test': ['warn'],
    },
  },
  {
    // Concept checks compare the app with drawn frames by their markup: the frames have no roles.
    files: ['e2e/concept/**/*.ts'],
    rules: { 'playwright/no-raw-locators': ['off'] },
  },
  {
    files: ['**/*.html'],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  },
  {
    // Also the templates that stand in a component file.
    files: inBrewParts('**/*.html'),
    rules: {
      'max-lines': [
        'error',
        { max: 150, skipBlankLines: true, skipComments: true },
      ],
    },
  },
);
