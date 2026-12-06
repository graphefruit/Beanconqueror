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
 * the single bean as before and edits the parts as tabs once a second bean is
 * used, with the keyboard and named for a screen reader.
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

/** The name of a tab and its panel: the bean, then its dose. */
function beanName(name: string): RegExp {
  const bean = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${bean}(, |$)`);
}

function beanTab(page: Page, name: string) {
  return page.getByRole('tab', { name: beanName(name) });
}

/**
 * The dose of a bean in the panel of its chosen tab. The panel is drawn after
 * the tab is chosen; until then the panel of the tab before is still there.
 */
function shownDose(page: Page, name: string) {
  return page
    .getByRole('tabpanel', { name: beanName(name) })
    .getByRole('textbox', { name: DOSE, disabled: false });
}

/** Adds the first bean offered as another bean of the brew in the form. */
async function useSecondBean(page: Page): Promise<string> {
  const chooser = page.locator('bean-modal-select');
  await page
    .getByRole('button', { name: 'Use another bean in this brew' })
    .first()
    .click();
  // A second call must not read the chooser of the first one while it closes.
  await expect(chooser).toHaveCount(1);
  const choice = chooser.locator('.choice-label').first();
  const second = (await choice.textContent())!.trim();
  await chooser.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);
  return second;
}

test('a brew of two beans is made with the keyboard and saved with the dose of each', async ({
  page,
}) => {
  await startWithBrews(page);
  await openAddBrew(page);
  const first = await chosenBean(page);
  const before = (await storedBrews(page)).map((brew) => brew.config.uuid);

  const second = await useSecondBean(page);
  expect(second).not.toBe(first);

  // The new bean is chosen and focused, before a keyboard opens on a field.
  await expect(beanTab(page, second)).toBeFocused();
  await expect(beanTab(page, second)).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('tablist', { name: 'Multiple beans' }),
  ).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);

  await page.keyboard.press('ArrowLeft');
  await expect(beanTab(page, first)).toBeFocused();
  await expect(beanTab(page, first)).toHaveAttribute('aria-selected', 'true');
  await shownDose(page, first).fill('9');
  await page.keyboard.press('Tab');
  await beanTab(page, second).click();
  await shownDose(page, second).fill('8,5');
  await page.keyboard.press('Tab');

  await expect(beanTab(page, first)).toHaveAccessibleName(`${first}, 9 grams`);
  const total = page.locator('.bean-parts-total');
  await expect(total).toContainText('Ground coffee total (g)');
  await expect(total).toContainText('17.5');
  // The whole dose is no field of its own any more.
  await expect(brewField(page, DOSE)).toHaveCount(1);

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
  await beanTab(page, first).click();
  await shownDose(page, first).fill('9');
  await shownDose(page, first).blur();
  await saveBrew(page);
  const stored = JSON.stringify(await storedBrews(page));

  // The new brew is the newest, on top of the list.
  await brewAction(page, 'Edit');
  await expect(page.getByText('Edit brew')).toBeVisible();
  // The form takes its starting point once it has filled itself in.
  await expect(page.locator('brew-brewing')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  const remove = page.getByRole('button', {
    name: `Remove this bean (${first})`,
  });
  await remove.focus();
  await page.keyboard.press('Enter');
  // One bean left: the form is the single bean form again.
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Bean Type, / }),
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
    await beanTab(page, name).click();
    await shownDose(page, name).fill(grams);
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

  await expect(page.getByRole('tab')).toHaveCount(2);
  // 0 g shows as an empty field with its placeholder, like the single dose.
  for (const name of [first, second]) {
    await beanTab(page, name).click();
    await expect(shownDose(page, name)).toHaveValue('');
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

test('on a small screen the tabs scroll and adding a bean stays in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startWithBrews(page);
  await openAddBrew(page);
  await useSecondBean(page);
  const third = await useSecondBean(page);

  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(beanTab(page, third)).toBeFocused();
  await expect(beanTab(page, third)).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole('button', { name: 'Use another bean in this brew' }),
  ).toBeInViewport({ ratio: 1 });
  // Ionic clips the page, so the frame itself shows a side scroll.
  const frame = await page.locator('.bean-parts').boundingBox();
  expect(frame!.x).toBeGreaterThanOrEqual(0);
  expect(frame!.x + frame!.width).toBeLessThanOrEqual(320);
  const add = await page
    .getByRole('button', { name: 'Use another bean in this brew' })
    .boundingBox();
  expect(add!.width).toBeGreaterThanOrEqual(44);
  expect(add!.height).toBeGreaterThanOrEqual(44);

  // With the first tab chosen, a piece of the third beyond the 16 px faded
  // edge shows there are more.
  await page.keyboard.press('Home');
  const list = page.getByRole('tablist');
  await expect(list).toHaveClass(/more-after/);
  const shown = await list.boundingBox();
  const cut = await page.getByRole('tab').nth(2).boundingBox();
  expect(shown!.x + shown!.width - cut!.x).toBeGreaterThanOrEqual(24);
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
    await beanTab(page, name).click();
    await shownDose(page, name).fill(grams);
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
  await expect(page.getByRole('tab')).toHaveCount(2);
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
