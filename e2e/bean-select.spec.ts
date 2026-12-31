import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { doubleTextSize } from './support/axe';
import {
  BEAN_CHOOSER,
  beanOfRow,
  brewBean,
  openAddBrew,
  takeTappedBean,
} from './support/brew-form';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';
import { NEW_BREW } from './tools/new-brew';

/**
 * The bean chooser of a brew lists the beans in its dialog, which scrolls;
 * only the beans near the screen are rendered.
 */

/** The list of the chooser, opened from the form of a brew. */
async function openChooser(page: Page): Promise<Locator> {
  const list = page.locator(`${BEAN_CHOOSER} ${VIRTUAL_LIST}`);
  // While the form is still settling a tap can get lost.
  await expect(async () => {
    await brewBean(page).click({ force: true, timeout: 2000 });
    await expect(list.getByRole('listitem').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
  return list;
}

test('the last bean of a long list can be chosen', async ({ page }) => {
  await seedDatabase(
    page,
    generateDataSet({
      brews: 10,
      beans: 80,
      archivedBeanShare: 0,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await openAddBrew(page);
  const list = await openChooser(page);
  const rows = list.getByRole('listitem');

  const total = Number(await rows.first().getAttribute('aria-setsize'));
  expect(await rows.count()).toBeLessThan(total);

  await scrollToEnd(list);
  const last = rows.last();
  await expect(last).toHaveAttribute('aria-posinset', String(total));
  await expect(last).toBeInViewport();
  const name = await beanOfRow(last);
  await last.getByRole('radio').click();
  await takeTappedBean(last);

  await expect(brewBean(page)).toHaveAccessibleName(new RegExp(name));
});

test('the search field of the chooser is whole on a small phone with large text', async ({
  page,
}) => {
  test.skip(NEW_BREW, 'the chooser of the new form has another head');
  await page.setViewportSize({ width: 320, height: 568 });
  await seedDatabase(
    page,
    generateDataSet({
      brews: 10,
      beans: 5,
      archivedBeanShare: 0,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await openAddBrew(page);
  await openChooser(page);
  const chooser = page.locator(BEAN_CHOOSER);
  await doubleTextSize(page);

  const field = chooser.getByRole('searchbox').filter({ visible: true });
  await expect(field).toBeInViewport({ ratio: 1 });
  for (const name of ['Filter beans', 'Sort beans']) {
    const button = chooser
      .getByRole('button', { name })
      .filter({ visible: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    // Measured again until the chooser has slid in.
    await expect(async () => {
      const fieldBox = (await field.boundingBox())!;
      const { x, y } = (await button.boundingBox())!;
      expect(
        x >= fieldBox.x + fieldBox.width || y >= fieldBox.y + fieldBox.height,
        `"${name}" lies beside or below the field`,
      ).toBe(true);
    }).toPass({ timeout: 5000 });
  }
});

test('a bean tapped while the chooser slides in stays chosen', async ({
  page,
}) => {
  await seedDatabase(
    page,
    generateDataSet({
      brews: 10,
      beans: 5,
      archivedBeanShare: 0,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await openAddBrew(page);

  // Slowed down tenfold, the chooser surely is still sliding in at the tap.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
  await page.evaluate((chooser) => {
    const state = window as unknown as { chooserEntered: boolean };
    state.chooserEntered = false;
    // Only the chooser: the brew form itself may finish presenting meanwhile.
    document.addEventListener('ionModalDidPresent', (event) => {
      if ((event.target as HTMLElement).querySelector(chooser)) {
        state.chooserEntered = true;
      }
    });
  }, BEAN_CHOOSER);
  const entered = () =>
    page.evaluate(
      () => (window as unknown as { chooserEntered: boolean }).chooserEntered,
    );

  // The form begins with the bean of the last brew, whose row is chosen.
  const other = page
    .locator(`${BEAN_CHOOSER} ${VIRTUAL_LIST}`)
    .getByRole('listitem')
    .filter({ has: page.getByRole('radio', { checked: false }) })
    .first();
  await brewBean(page).click({ force: true });
  await expect(other).toBeInViewport({ ratio: 1, timeout: 15_000 });
  const name = await beanOfRow(other);
  const row = page
    .locator(`${BEAN_CHOOSER} ${VIRTUAL_LIST}`)
    .getByRole('listitem')
    .filter({ hasText: name });
  // Forced: the row is still moving, and a finger does not wait for it.
  await row.getByRole('radio').click({ force: true });
  expect(await entered()).toBe(false);

  await expect.poll(entered, { timeout: 15_000 }).toBe(true);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await takeTappedBean(row);

  await expect(brewBean(page)).toHaveAccessibleName(new RegExp(name));
});
