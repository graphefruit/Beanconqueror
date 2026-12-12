import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { openBeansTab } from '../support/beans';
import { SKIPPED_FIRST_RUN_DATA } from '../support/first-run';
import { waitForAnimations } from '../support/layout';
import { seedDatabase } from '../support/seed';
import { compare } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/** Profile › Fields › Beans › On the card, closed and open, against its frames in the concept. */

const APP: Targets = {
  title: 'ion-header [role="heading"]',
  sectionTitle: 'h2.bq-section-title',
  rows: 'ion-list.bq-rows',
  row: 'ion-list.bq-rows ion-item',
  collapse: '#bean-fields-off-head',
  search: 'ion-searchbar',
};
const IN_FRAME: Targets = {
  title: '.bq-head5 h1, h1',
  sectionTitle: 'h2.bq-section-title',
  rows: '.bq-rows',
  row: '.bq-rows .bq-row',
  collapse: '[data-pz="coll"]',
  search: '.pz-search',
};

/** The caption of the frames of this page; the closed card is drawn first, then the open one. */
const CAPTION = 'Auf der Karte · Bohnen';

async function check(
  page: Page,
  testInfo: TestInfo,
  state: 'closed' | 'open',
): Promise<void> {
  const name = `fields-bean-card/${testInfo.project.name}-${state}`;
  const app = await measure(page, APP, conceptFile(`${name}-app`));
  expect(app['sectionTitle'], 'the app is measured').not.toBeNull();
  // The concept draws the page at 390 pt only.
  if (page.viewportSize()!.width !== 390) {
    return;
  }
  const { framePage } = await openFrame(page, 'fields-bean-card');
  const frame = framePage
    .locator('figure.fr5')
    .filter({ has: framePage.locator('figcaption', { hasText: CAPTION }) })
    .nth(state === 'closed' ? 0 : 1)
    .locator('.ph5');
  await frame.scrollIntoViewIfNeeded();
  const drawn = await measure(frame, IN_FRAME, conceptFile(`${name}-frame`));
  await framePage.close();
  const body = `${JSON.stringify(compare(app, drawn), null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-deviations.json`), body);
  await testInfo.attach(`deviations-${state}`, {
    body,
    contentType: 'application/json',
  });
}

test('bean card fields against the concept frames', async ({
  page,
}, testInfo) => {
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    // Follows the browser's colour scheme, which each project sets.
    SETTINGS: [{ ...SKIPPED_FIRST_RUN_DATA.SETTINGS[0], theme_mode: 'DEVICE' }],
  });
  await page.goto('/');
  // The gear of the bean list: the same way on phones and on the tablet.
  await openBeansTab(page);
  await page
    .getByRole('banner')
    .getByRole('link', { name: 'Fields', exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole('button', { name: /^On the card/ }).click();
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
  await expect(page.getByRole('switch').first()).toBeVisible();
  await waitForAnimations(page);
  await check(page, testInfo, 'closed');

  const collapse = page.getByRole('button', { name: /^Never on the card/ });
  await collapse.click();
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await collapse.scrollIntoViewIfNeeded();
  await waitForAnimations(page);
  await check(page, testInfo, 'open');
});
