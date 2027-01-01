import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import {
  openSettings,
  sectionSwitches,
  sectionToggles,
  settingSwitch,
} from './support/settings';
import { readStoredValue } from './support/stored-values';
import { mainTabName } from './support/texts';

/**
 * The optional sections are switched in the settings group General of the
 * profile: roasting, water and graphs. Grinders are always there and have no switch.
 * That the settings no longer repeat the switches is checked by their unit
 * tests.
 */

interface StoredSettings {
  show_water_section: boolean;
  manage_parameters: { water: boolean };
}

async function storedSettings(page: Page): Promise<StoredSettings> {
  const settings = await readStoredValue<StoredSettings[]>(page, 'SETTINGS');
  return settings![0]!;
}

async function openSections(page: Page): Promise<void> {
  await openSettings(page, 'General');
}

const SWITCHES = [
  { name: 'Bean Roasting', description: 'Green beans, roasting machines' },
  { name: 'Water', description: 'Water recipes and their minerals' },
  { name: 'Reference curves', description: 'Curves to brew again' },
];

test('the profile opens the section switches and leads back', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openSections(page);

  const banner = page.getByRole('banner').filter({ hasText: 'General' });
  const switches = sectionSwitches(page);
  await expect(switches).toHaveCount(SWITCHES.length);
  // The name is the title alone; the explanation below it is read as the
  // switch's description, so moving through the list stays quick.
  for (const [index, { name, description }] of SWITCHES.entries()) {
    await expect(switches.nth(index)).toHaveAccessibleName(name);
    await expect(switches.nth(index)).toHaveAccessibleDescription(description);
    await expect(switches.nth(index)).not.toBeChecked();
  }
  await expect(
    page.getByRole('tab', { name: mainTabName('Profile') }),
  ).toHaveAttribute('aria-selected', 'true');

  await banner.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});

test('water switched on by keyboard joins the profile, records the water and stays on', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openSections(page);

  const water = settingSwitch(page, 'Water');
  await water.focus();
  await page.keyboard.press('Space');
  await expect(water).toBeChecked();
  await expect
    .poll(async () => {
      const settings = await storedSettings(page);
      return [settings.show_water_section, settings.manage_parameters.water];
    })
    .toEqual([true, true]);
  // Every method is saved with it behind a spinner, which leaves the focus there.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(water).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);
  await expect(page.getByRole('button', { name: /^Water/ })).toBeVisible();

  await page.reload();
  await openSections(page);
  await expect(settingSwitch(page, 'Water')).toBeChecked();
});

test('a section switched off leaves the profile again', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openSections(page);
  // Once on, graphs add "Show archived reference curves" to the same page.
  const graphs = settingSwitch(page, 'Reference curves');
  await graphs.click();
  await expect(graphs).toBeChecked();
  await graphs.click();
  await expect(graphs).not.toBeChecked();

  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);
  await expect(
    page.getByRole('button', { name: /^Reference curves/ }),
  ).toHaveCount(0);
});

test('the switches are not cut off at 200 % text size', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openSections(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  const switches = sectionToggles(page);
  await expect(switches).toHaveCount(SWITCHES.length);
  const clipped = await switches.evaluateAll((toggles) =>
    toggles.flatMap((toggle) =>
      [
        ...toggle.shadowRoot!.querySelectorAll(
          '.label-text-wrapper, .helper-text',
        ),
      ]
        .filter(
          (part) =>
            part.scrollWidth > part.clientWidth + 1 ||
            part.getBoundingClientRect().right > window.innerWidth,
        )
        .map((part) => part.textContent?.trim()),
    ),
  );
  expect(clipped).toEqual([]);
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
});
