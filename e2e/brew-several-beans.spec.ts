import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  backToBrews,
  brewAction,
  brewField,
  openAddBrew,
  openBrewParameterPage,
  saveBrew,
  setParameter,
} from './support/brew-form';
import { startWithBrews, storedBrews } from './support/brew-list';
import { readStoredValue } from './support/stored-values';
import type { SyntheticBean } from './support/synthetic-data';

/**
 * A brew can use more than one bean, each with its own dose. The form keeps
 * the single bean as before and edits the parts once a second bean is used,
 * with the keyboard and named for a screen reader.
 */

test.describe.configure({ timeout: 60_000 });

const DISCARD_QUESTION = /Brewing information has been modified/;
const DOSE = 'Ground Coffee (gr)';

async function uuidOfBean(page: Page, name: string): Promise<string> {
  const beans = (await readStoredValue<SyntheticBean[]>(page, 'BEANS')) ?? [];
  return beans.find((bean) => bean.name === name)!.config.uuid;
}

/** The bean the form chose, from the name of its select. */
async function chosenBean(page: Page): Promise<string> {
  const select = page.getByRole('button', { name: /^Bean Type, / });
  return /"Bean Type, (.+)"/.exec(await select.ariaSnapshot())![1];
}

/** Adds the first bean offered as the second bean of the brew in the form. */
async function useSecondBean(page: Page): Promise<string> {
  await page
    .getByRole('button', { name: 'Use another bean in this brew' })
    .click();
  const choice = page.locator('bean-modal-select .choice-label').first();
  const second = (await choice.textContent())!.trim();
  await page.locator('bean-modal-select').getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
  return second;
}

test('a brew of two beans is made with the keyboard and saved with the dose of each', async ({
  page,
}) => {
  await startWithBrews(page);
  await openAddBrew(page);
  const first = await chosenBean(page);
  const before = (await storedBrews(page)).map((brew) => brew.config.uuid);

  await page
    .getByRole('button', { name: 'Use another bean in this brew' })
    .click();
  const choice = page.locator('bean-modal-select .choice-label').first();
  const second = (await choice.textContent())!.trim();
  expect(second).not.toBe(first);
  await page.locator('bean-modal-select').getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Choose', exact: true }).click();

  // The new bean is announced first, before a keyboard opens on a field.
  await expect(
    page.getByRole('heading', { name: second, level: 3 }),
  ).toBeFocused();
  await expect(page.getByText('Multiple beans: 2')).toBeVisible();
  const firstGroup = page.getByRole('group', { name: first, exact: true });
  const secondGroup = page.getByRole('group', { name: second, exact: true });
  for (const [group, grams] of [
    [firstGroup, '9'],
    [secondGroup, '8,5'],
  ] as const) {
    const dose = group.getByRole('textbox', { name: DOSE, disabled: false });
    await dose.fill(grams);
    await page.keyboard.press('Tab');
  }
  await expect(page.getByText('Ground coffee total (g)')).toBeVisible();
  await expect(
    page.locator('ion-item', { hasText: 'Ground coffee total (g)' }),
  ).toContainText('17.5');
  // The whole dose is no field of its own any more.
  await expect(brewField(page, DOSE)).toHaveCount(2);

  await saveBrew(page);

  const added = (await storedBrews(page)).find(
    (brew) => !before.includes(brew.config.uuid),
  ) as unknown as Record<string, unknown>;
  expect(added.bean).toBe(await uuidOfBean(page, first));
  expect(added.grind_weight).toBe(17.5);
  expect(added.bean_parts).toEqual([
    { bean: await uuidOfBean(page, first), grind_weight: 9 },
    { bean: await uuidOfBean(page, second), grind_weight: 8.5 },
  ]);
});

test('removing a bean in the form and leaving it keeps the stored brew', async ({
  page,
}) => {
  await startWithBrews(page);
  await openAddBrew(page);
  const first = await chosenBean(page);
  await useSecondBean(page);
  const firstDose = page
    .getByRole('group', { name: first, exact: true })
    .getByRole('textbox', { name: DOSE, disabled: false });
  await firstDose.fill('9');
  await firstDose.blur();
  await saveBrew(page);
  const stored = JSON.stringify(await storedBrews(page));

  // The new brew is the newest, on top of the list.
  await brewAction(page, 'Edit');
  await expect(page.getByText('Edit brew')).toBeVisible();
  // The form takes its starting point once it has filled itself in.
  await page.waitForTimeout(1_000);
  const remove = page.getByRole('button', {
    name: `Remove ${first} from this brew`,
  });
  await remove.focus();
  await page.keyboard.press('Enter');
  // One bean left: the form is the single bean form again.
  await expect(page.getByText('Multiple beans: 2')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Use another bean in this brew' }),
  ).toBeFocused();

  await page.keyboard.press('Escape');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText(DISCARD_QUESTION);
  await question.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  expect(JSON.stringify(await storedBrews(page))).toBe(stored);
});

test('repeating a brew of two beans with only the bean repeated takes both beans', async ({
  page,
}) => {
  await startWithBrews(page);
  await openAddBrew(page);
  const first = await chosenBean(page);
  const second = await useSecondBean(page);
  for (const [name, grams] of [
    [first, '9'],
    [second, '8,5'],
  ] as const) {
    await page
      .getByRole('group', { name, exact: true })
      .getByRole('textbox', { name: DOSE, disabled: false })
      .fill(grams);
    await page.keyboard.press('Tab');
  }
  await saveBrew(page);
  const before = (await storedBrews(page)).map((brew) => brew.config.uuid);

  await openBrewParameterPage(page, 'Define repeat parameters');
  await expect(
    page.getByRole('checkbox', { name: 'Bean Type', exact: true }),
  ).toHaveAccessibleDescription(
    'If you brewed with multiple beans, they are all prefilled as long as all of them are still open.',
  );
  await setParameter(page, 'Ground Coffee', false);
  await backToBrews(page);
  // The brew of two beans is the newest, on top of the list.
  await brewAction(page, 'Repeat');

  await expect(page.getByText('Multiple beans: 2')).toBeVisible();
  // 0 g shows as an empty field with its placeholder, like the single dose.
  for (const name of [first, second]) {
    await expect(
      page
        .getByRole('group', { name, exact: true })
        .getByRole('textbox', { name: DOSE, disabled: false }),
    ).toHaveValue('');
  }
  await saveBrew(page);

  const added = (await storedBrews(page)).find(
    (brew) => !before.includes(brew.config.uuid),
  ) as unknown as Record<string, unknown>;
  expect(added.bean_parts).toEqual([
    { bean: await uuidOfBean(page, first), grind_weight: 0 },
    { bean: await uuidOfBean(page, second), grind_weight: 0 },
  ]);
});

test('the last values of a brew of two open beans prefill both beans with their doses', async ({
  page,
}) => {
  await startWithBrews(page);
  await openAddBrew(page);
  const first = await chosenBean(page);
  const second = await useSecondBean(page);
  for (const [name, grams] of [
    [first, '9'],
    [second, '8,5'],
  ] as const) {
    await page
      .getByRole('group', { name, exact: true })
      .getByRole('textbox', { name: DOSE, disabled: false })
      .fill(grams);
    await page.keyboard.press('Tab');
  }
  await saveBrew(page);

  await openBrewParameterPage(page, 'Define default parameters');
  await setParameter(page, 'Preset Values?', true);
  // The hint is read with the switch, not as a stop of its own.
  await expect(
    page.getByRole('checkbox', { name: 'Bean Type', exact: true }),
  ).toHaveAccessibleDescription(
    'If you brewed with multiple beans, they are all prefilled as long as all of them are still open.',
  );
  await backToBrews(page);
  const before = (await storedBrews(page)).map((brew) => brew.config.uuid);

  await openAddBrew(page);
  await expect(page.getByText('Multiple beans: 2')).toBeVisible();
  await saveBrew(page);

  const added = (await storedBrews(page)).find(
    (brew) => !before.includes(brew.config.uuid),
  ) as unknown as Record<string, unknown>;
  expect(added.grind_weight).toBe(17.5);
  expect(added.bean_parts).toEqual([
    { bean: await uuidOfBean(page, first), grind_weight: 9 },
    { bean: await uuidOfBean(page, second), grind_weight: 8.5 },
  ]);
});
