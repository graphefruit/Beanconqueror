// Checks which files the redesign gate in eslint.config.mjs covers. A later flat
// config block replaces the options of an earlier one for the same rule, so a
// new block can silently drop a ban; these samples catch that.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ESLint } from 'eslint';

import { REPOSITORY } from '../ratchet-base.mjs';

const eslint = new ESLint({ cwd: REPOSITORY });
const rules = async (file) =>
  (await eslint.calculateConfigForFile(file)).rules ?? {};

const importGroups = (rule) =>
  (rule?.[1]?.patterns ?? []).flatMap((pattern) => [
    ...(pattern.group ?? []),
    ...(pattern.regex ? [pattern.regex] : []),
  ]);
const selectors = (rule) =>
  (rule ?? []).slice(1).map((entry) => entry.selector);

const UI_FILES = [
  'src/app/app.component.ts',
  'src/app/preparation/preparation.page.ts',
  'src/app/preparation/preparation-card/preparation-card.component.ts',
  'src/app/settings/sections/settings-visualizer.component.ts',
  'src/app/beans/beans.page.ts',
  'src/components/reorder-buttons/reorder-buttons.component.ts',
  'src/components/suggestion-list/suggestion-list.component.ts',
  'src/components/sheet-close-button/sheet-close-button.component.ts',
  'src/components/ui/sheet-head/sheet-head.component.ts',
  'src/directive/entity-picker.directive.ts',
  'src/directive/long-press.directive.ts',
  'src/popover/update-popover/update-popover.component.ts',
];

for (const file of UI_FILES) {
  test(`gates ${file}`, async () => {
    const config = await rules(file);
    const groups = importGroups(config['no-restricted-imports']);
    assert.ok(groups.includes('**/ui*Storage'), 'storage services');
    assert.ok(groups.includes('**/appEvent/**'), 'event bus');
    assert.ok(groups.includes('^ngx-stars$'), 'leaving libraries');
    assert.ok(
      selectors(config['no-restricted-syntax']).includes(
        'NewExpression[callee.name="EventEmitter"]',
      ),
      'EventEmitter',
    );
  });
}

test('keeps the stricter rules of the building blocks', async () => {
  const config = await rules(
    'src/components/ui/sheet-head/sheet-head.component.ts',
  );
  assert.ok(
    importGroups(config['no-restricted-imports']).includes('**/stores/**'),
  );
  assert.ok(
    selectors(config['no-restricted-syntax']).includes(
      'CallExpression[callee.name="inject"]',
    ),
  );
});

test('leaves tests and code outside the UI folders alone', async () => {
  for (const file of [
    'src/app/mill/__tests__/mill.page.spec.ts',
    'src/stores/mills/mill-commands.ts',
  ]) {
    assert.equal((await rules(file))['no-restricted-syntax'], undefined, file);
  }
});

const SHEET_HELPER = 'src/components/ui/sheet/open-sheet.ts';

test('names the sheet class only in the sheet helper', async () => {
  const banned = 'Literal[value="bq-sheet"]';
  for (const file of [
    'src/app/mill/mill-form/mill-form.component.ts',
    'src/components/ui/action-sheet/action-sheet.component.ts',
  ]) {
    assert.ok(
      selectors((await rules(file))['no-restricted-syntax']).includes(banned),
      file,
    );
  }
  const helper = selectors((await rules(SHEET_HELPER))['no-restricted-syntax']);
  assert.ok(!helper.includes(banned));
  assert.ok(helper.includes('CallExpression[callee.name="inject"]'));
  assert.ok(helper.includes('NewExpression[callee.name="EventEmitter"]'));
});

test('looks up the sheet of an element only in the sheet helper', async () => {
  const banned =
    'CallExpression[callee.property.name="closest"][arguments.0.value="ion-modal"]';
  const file =
    'src/components/sheet-close-button/sheet-close-button.component.ts';
  assert.ok(
    selectors((await rules(file))['no-restricted-syntax']).includes(banned),
  );
  assert.ok(
    !selectors((await rules(SHEET_HELPER))['no-restricted-syntax']).includes(
      banned,
    ),
  );
});

test('follows the app language only through the language helper', async () => {
  const banned = 'MemberExpression[property.name="onLangChange"]';
  for (const file of [
    'src/directive/tooltip.directive.ts',
    'src/app/mill/mill-merge/mill-merge.component.ts',
  ]) {
    assert.ok(
      selectors((await rules(file))['no-restricted-syntax']).includes(banned),
      file,
    );
  }
  const helper = await rules('src/services/i18n/app-language.ts');
  assert.ok(!selectors(helper['no-restricted-syntax']).includes(banned));
});

test('bans awaiting a dynamic import in the UI and the services', async () => {
  const banned = 'AwaitExpression > ImportExpression';
  for (const file of [
    'src/app/mill/mill-form/mill-form.component.ts',
    'src/services/intentHandler/intent-handler.service.ts',
  ]) {
    assert.ok(
      selectors((await rules(file))['no-restricted-syntax']).includes(banned),
      file,
    );
  }
});
