import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { scan } from './support/axe';
import { seedFirstBrew } from './support/first-brew';
import { startWithSkippedFirstRun } from './support/first-run';
import { tabKey } from './support/keyboard';
import { currentMainNavItem, mainNavItem } from './support/navigation';
import { mainTabName, text } from './support/texts';

/**
 * The main navigation by screen: tablets (shortest screen side from 600px) with a viewport from
 * 900px wide show a rail at the start edge instead of the tab bar, with the same sections in the
 * same order; a portrait tablet and a phone turned sideways keep the tab bar. The screen is set
 * with the viewport: the tablet mark depends on it (TabletLayoutService).
 */

const SECTIONS = ['Home', 'Brews', 'Beans', 'Profile'];

function screenOf(width: number, height: number) {
  return { viewport: { width, height }, screen: { width, height } };
}

function mainNav(page: Page, name = 'Main'): Locator {
  return page.getByRole('navigation', { name });
}

function railLinks(page: Page): Locator {
  return mainNav(page).getByRole('link');
}

function tabs(page: Page): Locator {
  return mainNav(page).getByRole('tab');
}

/** The sections in order, by the names screen readers read (with the hint of a red mark). */
async function expectSections(items: Locator): Promise<void> {
  await expect(items).toHaveCount(SECTIONS.length);
  for (const [index, label] of SECTIONS.entries()) {
    await expect(items.nth(index)).toHaveAccessibleName(mainTabName(label));
  }
}

/** Whether an area is drawn behind the symbol of a section. */
function hasPill(item: Locator): Promise<boolean> {
  return item.evaluate((element) => {
    // A tab is a button in the shadow root of its host.
    const root = element.getRootNode();
    const host = root instanceof ShadowRoot ? root.host : element;
    const ground = getComputedStyle(
      host.querySelector('ion-icon')!,
    ).backgroundColor;
    return !ground.endsWith(', 0)');
  });
}

/** The section shown has an area behind its symbol, no other has one. */
async function expectPillBehind(items: Locator, shown: number): Promise<void> {
  for (let index = 0; index < SECTIONS.length; index++) {
    await expect.poll(() => hasPill(items.nth(index))).toBe(index === shown);
  }
}

test.describe('a landscape tablet', () => {
  test.use(screenOf(1024, 768));

  test('shows the rail instead of the tab bar, and the screen beside it', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);

    await expect(mainNav(page)).toHaveCount(1);
    await expectSections(railLinks(page));
    await expect(tabs(page)).toHaveCount(0);
    await expect(currentMainNavItem(page, 'Home')).toBeVisible();

    const rail = (await mainNav(page).boundingBox())!;
    const title = (await page
      .getByRole('heading', { level: 1 })
      .filter({ visible: true })
      .boundingBox())!;
    expect(title.x).toBeGreaterThanOrEqual(rail.x + rail.width);
  });

  test('marks the shown section and keeps focus on the link chosen', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);

    const brews = mainNavItem(page, 'Brews');
    await brews.click();
    await expect(page).toHaveURL(/\/home\/brews$/);
    await expect(brews).toHaveAttribute('aria-current', 'page');
    await expect(mainNavItem(page, 'Home')).not.toHaveAttribute('aria-current');
    await expect(brews).toBeFocused();

    // Keyboard: the next link takes focus, Enter opens its section.
    const beans = mainNavItem(page, 'Beans');
    await page.keyboard.press(tabKey(page));
    await expect(beans).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/home\/beans$/);
    await expect(beans).toHaveAttribute('aria-current', 'page');
    await expect(beans).toBeFocused();
  });

  test('tells the section by a pill, also in high contrast', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await mainNavItem(page, 'Beans').click();

    await expectPillBehind(railLinks(page), 2);
    await page.emulateMedia({ forcedColors: 'active' });
    await expectPillBehind(railLinks(page), 2);
  });

  test('has no accessibility violations in light and dark', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);

    expect(await scan(page), 'light').toEqual([]);
    await page.evaluate(() =>
      document.documentElement.classList.add('ion-palette-dark'),
    );
    expect(await scan(page), 'dark').toEqual([]);
  });

  test.describe('with the largest text in German', () => {
    test.use({ textSize: '200%' });

    test('wraps the labels instead of cutting them', async ({ page }) => {
      await seedFirstBrew(page, new Date(), (data) => {
        data.SETTINGS[0].language = 'de';
      });
      await page.goto('/');

      const links = mainNav(page, text('de', 'A11Y.MAIN_NAVIGATION')).getByRole(
        'link',
      );
      await expect(links).toHaveCount(SECTIONS.length);
      const cut = await links.evaluateAll((elements) =>
        elements
          .filter(
            (link) =>
              link.scrollWidth > link.clientWidth + 1 ||
              link.scrollHeight > link.clientHeight + 1,
          )
          .map((link) => link.textContent?.trim()),
      );
      expect(cut).toEqual([]);
    });
  });
});

test.describe('a portrait tablet', () => {
  test.use(screenOf(768, 1024));

  test('keeps the tab bar', async ({ page }) => {
    await startWithSkippedFirstRun(page);

    await expectSections(tabs(page));
    await expect(railLinks(page)).toHaveCount(0);
  });

  test('tells the section by a pill in the tab bar, also in high contrast', async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);

    await expectPillBehind(tabs(page), 0);
    await page.emulateMedia({ forcedColors: 'active' });
    await expectPillBehind(tabs(page), 0);
  });
});

test.describe('a phone turned sideways', () => {
  // As wide as a landscape tablet, but its shortest side makes it a phone.
  test.use(screenOf(932, 430));

  test('keeps the tab bar', async ({ page }) => {
    await startWithSkippedFirstRun(page);

    await expectSections(tabs(page));
    await expect(railLinks(page)).toHaveCount(0);
  });
});
