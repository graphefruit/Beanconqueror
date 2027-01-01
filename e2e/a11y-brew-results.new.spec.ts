import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { setDarkTheme } from './support/axe';
import {
  BEVERAGE,
  brewField,
  doneButton,
  openAddBrew,
  resumeButton,
  startBrew,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import { isLinedAtItsEnd } from './support/overlays';

/** Opens a new brew that is asked for all that these tests are about. */
async function openForm(page: Page, settings: object = {}): Promise<void> {
  await startWithFirstBrew(page, new Date(), (data) => {
    Object.assign(data.SETTINGS[0], settings);
    Object.assign(data.SETTINGS[0].manage_parameters, {
      tds: true,
      rating: true,
      note: true,
    });
  });
  await openAddBrew(page);
}

/** What helps with the results is there once the brew is over. */
async function brewIt(page: Page): Promise<void> {
  await startBrew(page);
  await doneButton(page).click();
  await expect(resumeButton(page)).toBeVisible();
}

const key = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', { name, exact: true });
const title = (page: Page): Locator =>
  page.getByRole('heading', { level: 1 }).last();
const value = (page: Page, text: string): Locator =>
  page.getByRole('group', { name: text, exact: true });

/** It is on top with the focus on its title, or in its field, and has no fault in either theme. */
async function expectSheet(page: Page, heading: string): Promise<void> {
  await expect(title(page)).toHaveText(heading);
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectScreenContract(page, { heading });
  }
}

test('the beverage is worked out from its vessel, and each amount has a unit of its own', async ({
  page,
}) => {
  const SHEET = 'Units and calculator';
  await openForm(page);
  await brewIt(page);
  await key(page, SHEET).click();
  await expect(title(page)).toBeFocused();
  await expectSheet(page, SHEET);

  const units = page.getByRole('radiogroup', {
    name: 'Unit of Beverage quantity',
  });
  await units.getByRole('radio', { name: 'Millilitres (ml)' }).click();
  await expect(units.getByRole('radio', { checked: true })).toHaveText(
    /Millilitres/,
  );
  const takeOver = key(page, /^Take over/);
  await expect(takeOver).toHaveAttribute('aria-disabled', 'true');
  await brewField(page, 'Total weight').fill('459.5');
  await brewField(page, 'Vessel weight').fill('238');
  await expect(value(page, 'Calculated weight: 221.5 grams')).toBeVisible();
  await takeOver.click();

  await expect(title(page)).toHaveText('New brew');
  await expect(brewField(page, BEVERAGE)).toHaveValue('221.5');
  await expect(brewField(page, 'Beverage quantity millilitres')).toBeVisible();
  await expect(key(page, SHEET)).toBeFocused();
});

test('Brix becomes TDS, and that leads to the chart of the extraction', async ({
  page,
}) => {
  await openForm(page);
  await brewField(page, /^Dose/).fill('15');
  await brewIt(page);
  await brewField(page, BEVERAGE).fill('221.5');
  await key(page, 'Calculate Brix to TDS').click();
  await expect(brewField(page, 'Degrees Brix')).toBeFocused();
  await expectSheet(page, 'Calculate Brix to TDS');

  await brewField(page, 'Degrees Brix').fill('1.8');
  await key(page, 'Take over TDS').click();
  await expect(brewField(page, 'TDS percent')).toHaveValue('1.43');

  const chart = key(page, 'Show extraction chart');
  await chart.click();
  await expect(title(page)).toBeFocused();
  await expectSheet(page, 'Extraction Chart');
  await expect(
    page.getByRole('img', {
      name: /^Extraction chart: TDS 1\.43 %, .* target/,
    }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('New brew');
  await expect(chart).toBeFocused();
});

// For the eye, and here because this spec runs in WebKit too, which alone has drawn it.
for (const width of [320, 390]) {
  test(`a calculator has no line above its keys once nothing lies below them, ${width} wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openForm(page);
    await brewIt(page);
    // The sheets end exactly on the edge of their keys then. Asked until they have come to
    // rest: one that still grows as it is scrolled has something below its keys again.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '131%';
    });

    await key(page, 'Units and calculator').click();
    await expect(title(page)).toHaveText('Units and calculator');
    await expect.poll(() => isLinedAtItsEnd(page)).toBe(false);
    await page.keyboard.press('Escape');

    await key(page, 'Calculate Brix to TDS').click();
    await expect(title(page)).toHaveText('Calculate Brix to TDS');
    await expect.poll(() => isLinedAtItsEnd(page)).toBe(false);
  });
}

test('a brew is rated in stars, and a rating that is taken back is one left out', async ({
  page,
}) => {
  await openForm(page);
  const stars = page.getByRole('radiogroup', { name: 'Rating' });
  const star = (name: string) => stars.getByRole('radio', { name });
  await expect(page.getByText('Not rated', { exact: true })).toHaveCount(0);

  await star('3 of 5').click();
  await page.keyboard.press('ArrowRight');
  await expect(star('4 of 5')).toBeChecked();
  await expect(star('4 of 5')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(stars.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(stars).toHaveAccessibleDescription('Not rated');
  await expectScreenContract(page, { heading: 'New brew' });
});

test('a brew is rated in points between two keys, from the middle of the scale on', async ({
  page,
}) => {
  await openForm(page, { brew_rating: 100, brew_rating_steps: 1 });
  const points = brewField(page, 'Rating, of 100');
  await expect(points).toHaveValue('');

  await key(page, /^Rating .*, increase$/).click();
  await expect(points).toHaveValue('50');
  const less = key(page, /^Rating .*, decrease$/);
  await less.hover();
  await page.mouse.down();
  await expect
    .poll(async () => Number(await points.inputValue()))
    .toBeLessThan(47);
  await page.mouse.up();
  await points.fill('87');
  await points.blur();
  await expect(points).toHaveValue('87');

  await points.fill('0');
  await points.blur();
  await expect(points).toHaveValue('');
  await expect(page.getByText('Not rated', { exact: true })).toBeVisible();
  await expectScreenContract(page, { heading: 'New brew' });
});
