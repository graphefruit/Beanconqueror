import { writeFileSync } from 'node:fs';

import { expect, test } from '../fixtures';
import { SKIPPED_FIRST_RUN_DATA } from '../support/first-run';
import { waitForAnimations } from '../support/layout';
import { profileHub, showProfileHub } from '../support/profile';
import { seedDatabase } from '../support/seed';
import { compare } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/** The profile hub of a fresh install against its frame in the concept. */

const APP: Targets = {
  title: 'ion-header [role="heading"]',
  search: 'ion-searchbar',
  sectionTitle: 'h2.bq-section-title',
  rows: 'ion-list.bq-rows',
  row: 'ion-list.bq-rows ion-item',
  iconCircle: '.bq-iconcircle',
};
const IN_FRAME: Targets = {
  title: '.bq-head h1',
  search: '.bq-field.srch',
  sectionTitle: 'h2.bq-section-title',
  rows: '.bq-rows',
  row: '.bq-rows .bq-row',
  iconCircle: '.bq-iconcircle',
};

test('profile hub against the concept frame', async ({ page }, testInfo) => {
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    // Follows the browser's colour scheme, which each project sets.
    SETTINGS: [{ ...SKIPPED_FIRST_RUN_DATA.SETTINGS[0], theme_mode: 'DEVICE' }],
  });
  await page.goto('/');
  await showProfileHub(page);
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
  await waitForAnimations(page);

  const name = `profile-hub/${testInfo.project.name}`;
  const app = await measure(profileHub(page), APP, conceptFile(`${name}-app`));
  expect(app['title'], 'the app is measured').not.toBeNull();
  // The concept draws the hub on phones only.
  if (page.viewportSize()!.width > 390) {
    return;
  }

  const { frame } = await openFrame(page, 'profile-hub');
  const drawn = await measure(frame, IN_FRAME, conceptFile(`${name}-frame`));
  expect(drawn['title'], 'the frame is measured').not.toBeNull();

  const deviations = compare(app, drawn);
  const body = `${JSON.stringify(deviations, null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-deviations.json`), body);
  await testInfo.attach('deviations', {
    body,
    contentType: 'application/json',
  });
});
