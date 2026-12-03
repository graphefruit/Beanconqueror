import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe, settleAnimations } from './support/axe';
import { startWithSkippedFirstRun } from './support/first-run';
import { showProfileHub } from './support/profile';
import { storedSetting } from './support/settings';

/**
 * The journey through the Profile hub: the eight settings groups with their
 * state, the search over all settings with a switch right in the hit, the jump
 * to the control with focus on it and back to the hit, in light and dark, at
 * 320 and the phone's width, at 200 % text and on a wide tablet with hub and
 * group side by side. The groups themselves are in settings-page.spec.ts.
 */

type Theme = 'light' | 'dark';

const HIT = 'Tare scale on new brew';

async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate(
    (dark) =>
      document.documentElement.classList.toggle('ion-palette-dark', dark),
    theme === 'dark',
  );
}

function hub(page: Page): Locator {
  return page.locator('app-profile');
}

function searchField(page: Page): Locator {
  return hub(page).getByRole('searchbox', { name: 'Search settings' });
}

/** The live region the app speaks its status messages through. */
function liveRegion(page: Page): Locator {
  return page.locator('.cdk-live-announcer-element');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await settleAnimations(page);
    const results = await axe(page)
      // Known: the reset button sits inside the folding header of the graph
      // colours (nested-interactive), left to the rebuilt devices group.
      .exclude('app-settings-graph-colors')
      .analyze();
    expect(
      results.violations.map(
        ({ id, nodes }) =>
          `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
      ),
      theme,
    ).toEqual([]);
  }
  await setTheme(page, 'light');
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
    await expectNoAxeViolations(page);

    // The switch in the hit stores at once.
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect
      .poll(storedSetting(page, 'bluetooth_scale_tare_on_brew'))
      .toBe(false);

    // The arrow opens the group with focus on the setting itself.
    const open = hub(page).getByRole('button', {
      name: `Open ${HIT} in the settings`,
    });
    await open.click();
    await expect(page).toHaveURL(
      /\/home\/profile\/settings\/geraete\?focus=scale\.tareOnOpen$/,
    );
    const control = page
      .locator('app-settings-group-page')
      .getByRole('checkbox', { name: HIT });
    await expect(control).toBeFocused();
    await expect(control).not.toBeChecked();
    await expectNoAxeViolations(page);

    // Back on the hub, focus is on the arrow that led away and the hits stay.
    await page
      .getByRole('banner')
      .filter({ hasText: 'Devices' })
      .getByRole('button', { name: 'back' })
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

  await searchField(page).fill('xylophone');
  await expect(
    hub(page).getByText('No setting matches “xylophone”.'),
  ).toBeVisible();
  await expect(liveRegion(page)).toHaveText('0 results');

  await searchField(page).fill('');
  await expect(hub(page).getByText('Equipment')).toBeVisible();
});

test('the hub and the hits stay whole at 200 % text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await startWithSkippedFirstRun(page);
  await showProfileHub(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  const groups = hub(page).getByRole('link', { name: /^Devices/ });
  await groups.scrollIntoViewIfNeeded();
  await expect(groups).toBeVisible();
  await expectNoSidewaysScroll(page);

  await searchField(page).fill('tara');
  await expect(hub(page).getByRole('switch', { name: HIT })).toBeVisible();
  await expectNoSidewaysScroll(page);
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
    const pane = page.locator('app-profile .group-pane');

    // Devices are open first and marked as the current group.
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Devices' }),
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
    // The tab bar stays at the bottom.
    await expect(
      page.getByRole('tab', { name: /Profile/ }).first(),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await searchField(page).fill('tara');
    await hub(page)
      .getByRole('button', { name: `Open ${HIT} in the settings` })
      .click();
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Devices', exact: true }),
    ).toBeVisible();
    await expect(pane.getByRole('checkbox', { name: HIT })).toBeFocused();
    await expectNoSidewaysScroll(page);
  });
});
