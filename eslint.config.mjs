// @ts-check
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig } from 'eslint/config';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';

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
      'playwright/expect-expect': ['warn', { assertFunctionPatterns: ['^expect'] }],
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
    files: ['**/*.html'],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  },
);
