import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { openAddBrew, showBrewsTab } from './support/brew-form';
import {
  devicePage,
  openDevicePage,
  startOnSettings,
  storedSetting,
  type StoredSettings,
} from './support/settings';
import { toast } from './support/toast';

/**
 * Two scales by brewing style: their page lists them with their role,
 * each has a page of its own with "Use for", and a brew looks for the scale
 * of its method. The browser has no Bluetooth: a scale is never found here.
 * Settings from before two scales keep working, and nothing is written for
 * them at the start.
 */

// The browser has no Bluetooth plugin; a search logs that it could not start.
test.use({ allowedConsoleErrors: [/startScanWithOptions/] });

const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';
const G = 'AA:BB:CC:DD:EE:01';

function scale(id: string, name: string, type = 'DECENT') {
  return {
    kind: 'SCALE',
    type,
    id,
    name,
    label: '',
    last_connected: 1_764_000_000,
    platform: '',
  };
}

function withTwoScales(settings: StoredSettings): void {
  settings.scale_id = E;
  settings.scale_type = 'DECENT';
  settings.known_bluetooth_devices = [
    scale(E, 'Decent Scale'),
    scale(F, 'LUNAR-F', 'LUNAR'),
  ];
  settings.scale_setups = [
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ];
}

/** Lets the clock run until `locator` shows: the start connection and the scale search take their time. */
async function untilShown(page: Page, locator: Locator): Promise<void> {
  await expect
    .poll(
      async () => {
        if ((await locator.count()) === 0) {
          await page.clock.fastForward(1000);
        }
        return locator.count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
}

/** The rows of the scales on the scale page. */
function scaleRows(page: Page) {
  return devicePage(page).getByRole('button', {
    name: /^(Decent Scale|LUNAR-F|LUNAR-G),/,
  });
}

test('two scales are listed with their role, and "Use for" swaps the roles with undo', async ({
  page,
}) => {
  await startOnSettings(page, withTwoScales, 'Devices');
  await openDevicePage(page, 'Scale');

  await expect(scaleRows(page)).toHaveCount(2);
  await expect(scaleRows(page).nth(0)).toHaveAccessibleName(
    'Decent Scale, EE0E, for everything',
  );
  await expect(scaleRows(page).nth(1)).toHaveAccessibleName(
    'LUNAR-F, EE0F, for Filter',
  );
  // Below the name: the end of its id and the role; a word only when connected.
  await expect(devicePage(page).getByText('EE0F · for Filter')).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', {
      name: /^Separate scale for espresso or filter/,
    }),
  ).toHaveCount(0);
  await expectNoAxeViolations(page);

  await scaleRows(page).nth(1).click();
  await expect(page).toHaveURL(/\/home\/profile\/settings\/geraete\/waage-2$/);
  // The scale page stays below until the new page slid in.
  await expect(
    page.getByRole('heading', { level: 2, name: 'LUNAR-F', exact: true }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByText('not connected', { exact: true }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', { name: 'Connect', exact: true }),
  ).toHaveAccessibleDescription('Connecting disconnects the other scale.');
  await expect(
    devicePage(page).getByRole('button', { name: 'Rename · Forget' }),
  ).toBeVisible();

  await devicePage(page)
    .getByRole('button', { name: /^Use for/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Use for, LUNAR-F' });
  await expect(sheet).toBeVisible();
  // The dialog role sits in the shadow root of ion-modal and its rows are
  // slotted, so they are found through their group, not below the dialog.
  const rows = page.getByRole('radiogroup', { name: 'Use for' });
  const radios = rows.getByRole('radio');
  await expect(radios).toHaveCount(3);
  const filter = rows.getByRole('radio', { name: 'Filter', exact: true });
  await expect(filter).toBeChecked();
  await expect(filter).toBeFocused();
  await expect(
    rows.getByRole('radio', { name: 'Everything', exact: true }),
  ).toHaveAccessibleDescription(
    'When no other scale fits. Until now Decent Scale – it becomes “Filter”.',
  );
  await expectNoAxeViolations(page);

  // The arrow keys only move the focus; Space takes the role.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(
    rows.getByRole('radio', { name: 'Everything', exact: true }),
  ).toBeFocused();
  await expect(sheet).toBeVisible();
  await expect.poll(storedSetting(page, 'scale_setups')).toEqual([
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ]);
  await page.keyboard.press('Space');

  await expect(sheet).toBeHidden();
  // The scale that gives "Everything" up keeps the global values in its entry.
  await expect.poll(storedSetting(page, 'scale_setups')).toEqual([
    {
      id: E,
      role: 'filter',
      stay_connected: false,
      command_delay: 50,
      acaia_mode: 'V2',
      acaia_heartbeat: 1000,
    },
    { id: F, role: 'all' },
  ]);
  // Older versions connect the scale for everything.
  await expect.poll(storedSetting(page, 'scale_id')).toBe(F);
  const message = toast(page, 'Decent Scale is now used for: Filter');
  await expect(message).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(storedSetting(page, 'scale_setups')).toEqual([
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ]);
  await expect.poll(storedSetting(page, 'scale_id')).toBe(E);
});

test('a scale from before two scales is the one for everything, and nothing is written at the start', async ({
  page,
}) => {
  await startOnSettings(
    page,
    (settings) => {
      settings.scale_id = E;
      settings.scale_type = 'DECENT';
      settings.known_bluetooth_devices = [scale(E, 'Decent Scale')];
    },
    'Devices',
  );
  await openDevicePage(page, 'Scale');

  // All of it is here, with the offer of another one and no list.
  await expect(
    devicePage(page).getByRole('heading', { level: 2, name: 'Decent Scale' }),
  ).toBeVisible();
  await expect(scaleRows(page)).toHaveCount(0);
  await expect(
    devicePage(page).getByRole('button', {
      name: /^Separate scale for espresso or filter/,
    }),
  ).toBeVisible();
  // Its values are there, too, without a role to choose.
  await expect(
    devicePage(page).getByText('not connected', { exact: true }),
  ).toBeVisible();
  await devicePage(page)
    .getByRole('button', { name: /^Troubleshooting & expert/ })
    .click();
  await expect(
    devicePage(page).getByRole('slider', { name: /command delay/i }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', { name: /^Use for/ }),
  ).toHaveCount(0);
  // After the start connection (3 s, then its search) nothing was stored for the roles.
  await page.clock.fastForward(15_000);
  expect(await storedSetting(page, 'scale_setups')()).toBeUndefined();
  expect(await storedSetting(page, 'scale_id')()).toBe(E);
});

test('a scale an older version switched to takes the role of the scale it replaced', async ({
  page,
}) => {
  await startOnSettings(
    page,
    (settings) => {
      withTwoScales(settings);
      // An older version left the scale for everything with "Switch device".
      settings.scale_id = G;
      (settings.known_bluetooth_devices as unknown[]).push(
        scale(G, 'LUNAR-G', 'LUNAR'),
      );
    },
    'Devices',
  );
  await openDevicePage(page, 'Scale');

  await expect(scaleRows(page)).toHaveCount(2);
  await expect(scaleRows(page).nth(0)).toHaveAccessibleName(
    'LUNAR-G, EE01, for everything',
  );
  await expect(scaleRows(page).nth(1)).toHaveAccessibleName(
    'LUNAR-F, EE0F, for Filter',
  );
  // Read, not written: the stored setups stay as the older version left them.
  expect(await storedSetting(page, 'scale_setups')()).toEqual([
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ]);
});

test('a brew looks for the scale of its method and offers the other one when it is unreachable', async ({
  page,
}) => {
  await startOnSettings(page, withTwoScales);
  await showBrewsTab(page);
  await openAddBrew(page);

  // The V60 is a pour over: the scale for filter; the browser never finds it.
  const missing = page.getByRole('group', {
    name: 'LUNAR-F, Scale for Filter, unreachable',
  });
  await untilShown(page, missing);
  await expect(
    missing.getByRole('button', { name: 'Try again, LUNAR-F' }),
  ).toBeVisible();
  const other = missing.getByRole('button', {
    name: 'Use Decent Scale for this brew',
  });
  await expect(other).toHaveText('Use Decent Scale');

  await other.click();
  // The other scale is looked for now, only for this brew; the roles stay.
  await untilShown(
    page,
    page.getByRole('group', {
      name: 'Decent Scale, Scale for everything, unreachable',
    }),
  );
  expect(await storedSetting(page, 'scale_setups')()).toEqual([
    { id: E, role: 'all' },
    { id: F, role: 'filter' },
  ]);
});
