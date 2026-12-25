import { expect, test } from './fixtures';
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

/**
 * The bean chooser of a brew lists the beans in its dialog, which scrolls;
 * only the beans near the screen are rendered.
 */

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
  const list = page.locator(`${BEAN_CHOOSER} ${VIRTUAL_LIST}`);
  const rows = list.getByRole('listitem');
  // While the form is still settling a tap can get lost.
  await expect(async () => {
    await brewBean(page).click({ force: true, timeout: 2000 });
    await expect(rows.first()).toBeVisible({ timeout: 3000 });
  }).toPass();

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
