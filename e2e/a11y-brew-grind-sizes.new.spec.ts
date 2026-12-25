import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { setDarkTheme } from './support/axe';
import { brewField, openAddBrew } from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';

const SHEET = 'Grind settings with this bean';
const DAY = 86_400;

/** Opens a new brew on a grinder that counts in halves, filled like the first of these brews. */
async function openGroundAt(page: Page, ...sizes: string[]): Promise<void> {
  await startWithFirstBrew(page, new Date(), (data) => {
    const [settings] = data.SETTINGS;
    settings.manage_parameters.set_last_coffee_brew = true;
    settings.default_last_coffee_parameters.grind_size = true;
    settings.default_last_coffee_parameters.mill = true;
    Object.assign(data.MILL[0], {
      grind_scale: { kind: 'number', step: 0.5, min: 0, max: 50 },
    });
    const [brew] = data.BREWS;
    data.BREWS = sizes.map((grind_size, at) => {
      const { unix_timestamp, created_at } = brew.config;
      const config = {
        ...brew.config,
        uuid: `brew-${at}`,
        unix_timestamp: unix_timestamp - at * DAY,
        created_at: created_at - at * DAY * 1000,
      };
      return { ...brew, grind_size, brew_time: 28, config };
    });
  });
  await openAddBrew(page);
}

const grindSize = (page: Page) => brewField(page, /^Grind Setting/);

test('the grind size is set by a step, a key that is held and a tap on the last ones', async ({
  page,
}) => {
  await openGroundAt(page, '14.5', '14', '16');
  await expect(grindSize(page)).toHaveValue('14.5');

  await page.getByRole('button', { name: 'Finer, to 14', exact: true }).click();
  await expect(grindSize(page)).toHaveValue('14');
  await expect(
    page.getByText('Grind setting 14', { exact: true }),
  ).toBeAttached();

  const coarser = page.getByRole('button', { name: /^Coarser, to/ });
  await coarser.hover();
  await page.mouse.down();
  await expect
    .poll(async () => Number(await grindSize(page).inputValue()))
    .toBeGreaterThan(15);
  await page.mouse.up();
  // It stands still then, and only that one is said in the end.
  const held = await grindSize(page).inputValue();
  await expect(
    page.getByText(`Grind setting ${held}`, { exact: true }),
  ).toBeAttached();
  await expect(grindSize(page)).toHaveValue(held);

  await page
    .getByRole('button', { name: 'Use grind setting 14.5', exact: true })
    .click();
  await expect(grindSize(page)).toHaveValue('14.5');
});

test('"last" shows what each grind size of the bean has brought, and a tap takes one', async ({
  page,
}) => {
  await openGroundAt(page, '14.5', '14', '16');
  const last = page.getByRole('button', { name: /^last/ });

  await last.click();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(SHEET);
  await expect(title).toBeFocused();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectScreenContract(page, { heading: SHEET });
  }

  await page
    .getByRole('button', { name: /^Use grind setting 16, .*28 seconds/ })
    .click();

  await expect(page.getByRole('heading', { name: SHEET })).toHaveCount(0);
  await expect(grindSize(page)).toHaveValue('16');
  await expect(last).toBeFocused();
});

test('a sentence goes to a card of its own once it is left, and a number back', async ({
  page,
}) => {
  await openGroundAt(page, '14.5');
  const steps = page.getByRole('button', { name: /^Finer/ });

  await grindSize(page).click();
  await page.keyboard.type('between 3 and 4');
  await expect(grindSize(page)).toBeFocused();
  await expect(steps).toBeVisible();
  await page.keyboard.press('Enter');

  await expect(steps).toHaveCount(0);
  await expect(grindSize(page)).toHaveValue('between 3 and 4');
  await expectScreenContract(page, { heading: 'New brew' });

  await grindSize(page).fill('15');
  await grindSize(page).blur();
  await expect(steps).toBeVisible();
  await expect(grindSize(page)).toHaveValue('15');
});
