import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations, setDarkTheme } from './support/axe';
import { startWithSkippedFirstRun } from './support/first-run';
import { logPage } from './support/info';
import { currentMainNavItem } from './support/navigation';
import { profileHub as hub, showProfileHub } from './support/profile';
import {
  devicePage,
  openDevicePage,
  openSettings,
  SETTINGS_GROUPS,
  SettingsGroup,
  settingsPage,
  settingSwitch,
  storedSetting,
} from './support/settings';
import { liveAnnouncer as liveRegion } from './support/toast';

/**
 * The journey through the Profile hub: the eight settings groups with their
 * state, the search over all settings with a switch right in the hit, the jump
 * to the control with focus on it and back to the hit, in light and dark, at
 * 320 and the phone's width, at 200 % text and on a wide tablet with hub and
 * group side by side. The groups themselves are in settings-page.spec.ts.
 */

const HIT = 'Tare scale on new brew';

function searchField(page: Page): Locator {
  return hub(page).getByRole('searchbox', { name: 'Search settings' });
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
}

for (const width of [320, 412]) {
  test(`find a setting, switch it in the hit and jump to it (${width} wide)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await startWithSkippedFirstRun(page);
    await showProfileHub(page);
    await expectNoAxeViolations(page);

    // Typed word by word: the count is said once typing pauses.
    await searchField(page).fill('tara');
    await expect(liveRegion(page)).toHaveText(/^\d+ results?$/);
    await expect(hub(page).getByText('Equipment')).toHaveCount(0);
    const toggle = hub(page).getByRole('switch', { name: HIT });
    // On for a new installation.
    await expect(toggle).toBeChecked();
    // Where the setting is, said with its switch.
    await expect(toggle).toHaveAccessibleDescription(/^Devices › Scale/);
    await expectNoAxeViolations(page);

    // The switch in the hit stores at once.
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect
      .poll(storedSetting(page, 'bluetooth_scale_tare_on_brew'))
      .toBe(false);

    // The arrow opens the page of the scale with focus on the setting itself.
    const open = hub(page).getByRole('button', {
      name: `Open ${HIT} in the settings`,
    });
    await open.click();
    await expect(page).toHaveURL(
      /\/home\/profile\/settings\/geraete\/waage\?focus=scale\.tareOnOpen$/,
    );
    const control = devicePage(page).getByRole('switch', { name: HIT });
    await expect(control).toBeFocused();
    await expect(control).not.toBeChecked();
    await expectNoAxeViolations(page);

    // Back on the hub, focus is on the arrow that led away and the hits stay.
    await devicePage(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click();
    await expect(page).toHaveURL(/\/home\/profile$/);
    await expect(open).toBeFocused();
    await expectNoSidewaysScroll(page);
  });
}

test('a search without hits says so, and clearing it shows the hub again', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  // Named on the native field itself: Ionic names it "search text" and passes
  // no name on from its host (the placeholder alone is no name for TalkBack).
  await expect(searchField(page)).toHaveAttribute(
    'aria-label',
    'Search settings',
  );

  await searchField(page).fill('xylophone');
  await expect(
    hub(page).getByText('No setting matches “xylophone”.'),
  ).toBeVisible();
  await expect(liveRegion(page)).toHaveText('0 results');

  await hub(page).getByRole('button', { name: 'Reset search' }).click();
  await expect(hub(page).getByText('Equipment')).toBeVisible();
  await expect(searchField(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('');

  await searchField(page).fill('xylophone');
  await searchField(page).fill('');
  await expect(hub(page).getByText('Equipment')).toBeVisible();
});

test('the search lines up with the cards, a gutter of 16 from the edges', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  const field = (await searchField(page).boundingBox())!;
  const card = (await hub(page).getByRole('list').first().boundingBox())!;
  const width = page.viewportSize()!.width;

  // As the search of the lists (list-head) and the cards below it.
  expect(field.x).toBeCloseTo(16, 0);
  expect(width - (field.x + field.width)).toBeCloseTo(16, 0);
  expect(field.x).toBeCloseTo(card.x, 0);
});

test('the search stays in reach while the hub scrolls, and closed it leaves the hub where it was', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  const last = hub(page).getByRole('button', { name: /^Info & help/ });
  await last.scrollIntoViewIfNeeded();
  const before = (await last.boundingBox())!.y;
  const open = hub(page).getByRole('button', { name: 'Search settings' });
  await open.click();
  await expect(searchField(page)).toBeFocused();
  await searchField(page).fill('tara');
  await expect(hub(page).getByRole('switch', { name: HIT })).toBeVisible();

  await hub(page).getByRole('button', { name: 'Close search' }).click();
  await expect(open).toBeFocused();
  await expect
    .poll(async () => Math.abs((await last.boundingBox())!.y - before))
    .toBeLessThanOrEqual(1);
});

test('the hub and the hits stay whole at 200 % text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  const groups = hub(page).getByRole('button', { name: /^Devices/ });
  await groups.scrollIntoViewIfNeeded();
  await expect(groups).toBeVisible();
  await expectNoSidewaysScroll(page);

  await searchField(page).fill('tara');
  await expect(hub(page).getByRole('switch', { name: HIT })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a setting higher than the page is jumped to with its name below the head', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const name = 'Reduce motion';
  await searchField(page).fill(name);
  await hub(page)
    .getByRole('button', { name: `Open ${name} in the settings` })
    .click();
  // The hub keeps its hit of the same name while it leaves.
  const control = settingSwitch(settingsPage(page), name);
  await expect(control).toBeFocused();
  const head = await page
    .getByRole('banner')
    .filter({ hasText: 'Appearance' })
    .boundingBox();
  await expect
    .poll(
      async () =>
        (await settingsPage(page)
          .getByText(name, { exact: true })
          .boundingBox())!.y,
    )
    .toBeGreaterThanOrEqual(head!.y + head!.height);
});

test.describe('wide tablet', () => {
  test.use({
    viewport: { width: 1024, height: 768 },
    screen: { width: 1024, height: 768 },
  });

  test('shows the chosen group beside the hub and jumps there from the search', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await showProfileHub(page);
    const pane = hub(page).getByRole('region');

    // Devices are open first and marked as the current group.
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Devices', exact: true }),
    ).toBeVisible();
    // The group shown is named current, as the screen reader says it.
    const brewing = hub(page).getByRole('button', { name: /^Brewing/ });
    await expect(
      hub(page).getByRole('button', { name: /^Devices.*, current$/ }),
    ).toBeVisible();
    await brewing.click();
    await expect(brewing).toHaveAccessibleName(/, current$/);
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Brewing', exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/home\/profile$/);
    // The main navigation stays, on a wide tablet as the rail.
    await expect(currentMainNavItem(page, 'Profile')).toBeVisible();
    await expectNoAxeViolations(page);

    // A setting of the group opens beside the hub with focus on it.
    await searchField(page).fill('display active');
    const wakeLock = 'Keep display active while brewing';
    await hub(page)
      .getByRole('button', { name: new RegExp(`^Open ${wakeLock}`) })
      .click();
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Brewing', exact: true }),
    ).toBeVisible();
    await expect(settingSwitch(pane, wakeLock)).toBeFocused();
    await expect(page).toHaveURL(/\/home\/profile$/);

    // A device setting opens on the page of its device, beside the hub too.
    await searchField(page).fill('tara');
    await hub(page)
      .getByRole('button', { name: `Open ${HIT} in the settings` })
      .click();
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Scale', exact: true }),
    ).toBeVisible();
    await expect(pane.getByRole('switch', { name: HIT })).toBeFocused();
    await expect(page).toHaveURL(/\/home\/profile$/);
    await expectNoSidewaysScroll(page);
  });

  test('opens the pages of the devices and the logs beside the hub, one heading level below its title', async ({
    page,
  }) => {
    // axe in light and dark on every page.
    test.slow();
    await startWithSkippedFirstRun(page);
    await showProfileHub(page);
    const pane = hub(page).getByRole('region');
    const title = (name: string) =>
      pane.getByRole('heading', { level: 2, name, exact: true });

    // One h1 for the screen; the group's sections one level below its title.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(
      pane.getByRole('heading', { level: 3, name: 'Bluetooth devices' }),
    ).toBeVisible();
    await expect(pane.getByRole('heading', { level: 2 })).toHaveCount(1);

    for (const [row, heading] of [
      [/^Scale/, 'Scale'],
      [/^Pressure sensor/, 'Pressure sensor'],
      [/^Thermometer/, 'Thermometer'],
      [/^Refractometer/, 'Refractometer'],
      [/^Known devices/, 'Known devices'],
      [/^Live graph/, 'Live graph'],
    ] as const) {
      await pane.getByRole('button', { name: row }).click();
      await expect(title(heading)).toBeFocused();
      await expect(page).toHaveURL(/\/home\/profile$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(pane.getByRole('heading', { level: 2 })).toHaveCount(1);
      await expectNoAxeViolations(page);

      // Back in the pane leads to the devices, on the row that opened the
      // page; the hub stays.
      await pane.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(title('Devices')).toBeVisible();
      await expect(pane.getByRole('button', { name: row })).toBeFocused();
    }

    // The live graph section stays one level below as well.
    await pane.getByRole('button', { name: /^Live graph/ }).click();
    await expect(pane.getByRole('heading', { level: 3 }).first()).toBeVisible();
    await expect(pane.getByRole('heading', { level: 2 })).toHaveCount(1);
  });
});

test('every settings group, the logs and the folded rows of the devices pass axe in light and dark', async ({
  page,
}) => {
  // axe in light and dark on every page.
  test.slow();
  await startWithSkippedFirstRun(page);
  for (const group of Object.keys(SETTINGS_GROUPS) as SettingsGroup[]) {
    await openSettings(page, group);
    await expectNoAxeViolations(page);
  }

  // The entries of the log, in their colours.
  await page.getByRole('button', { name: /^Logs/ }).click();
  await expect(logPage(page).getByRole('listitem').first()).toBeVisible();
  await expectNoAxeViolations(page);

  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: /^Troubleshooting & expert/ })
    .click();
  // Sliders are dimmed while the page scrolls and shortly after.
  await expect(
    devicePage(page).getByRole('slider', { name: /command delay/i }),
  ).toBeEnabled();
  await expectNoAxeViolations(page);
});

test('the hint of a Sanremo graph is readable and the log switch fills in red', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openDevicePage(page, 'Live graph');
  await devicePage(page)
    .getByRole('button', { name: 'Water dispensed', exact: true })
    .click();
  await expect(
    devicePage(page)
      .getByText(/supported for the Sanremo YOU/)
      .first(),
  ).toBeVisible();
  // Sliders take no touch while the page scrolls; the opening scrolled it.
  await expect(devicePage(page).getByRole('slider').first()).toBeEnabled();
  // The hint's contrast, in light and dark.
  await expectNoAxeViolations(page);

  await devicePage(page)
    .getByRole('button', { name: 'Back to Devices', exact: true })
    .click();
  const log = settingsPage(page).getByRole('switch', {
    name: /^Bluetooth log file active/,
  });
  await log.click();
  await expect(log).toBeChecked();
  // On is red, in light and dark.
  const fillAndRed = () =>
    log.evaluate((toggle) => {
      const probe = document.createElement('div');
      probe.style.color = 'var(--bq-action-primary)';
      document.body.append(probe);
      const red = getComputedStyle(probe).color;
      probe.remove();
      const icon = toggle.shadowRoot!.querySelector('.toggle-icon')!;
      return [getComputedStyle(icon).backgroundColor, red];
    });
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    // Ionic fades the fill when the theme changes.
    await expect
      .poll(
        async () => {
          const [fill, red] = await fillAndRed();
          return fill === red ? 'red' : `${fill} instead of ${red}`;
        },
        { message: dark ? 'dark' : 'light' },
      )
      .toBe('red');
  }
});
