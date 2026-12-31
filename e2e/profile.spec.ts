import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { settingSwitch } from './support/settings';

/**
 * The profile tab is a hub: everything that is not a tab of its own sits in
 * three groups (equipment, insights, the settings groups), each entry with an
 * icon, a title and a count, a state or a short description that screen
 * readers hear as part of the link. Below them are the community links and
 * the legal pages. The search and the tablet layout are in
 * profile-hub.spec.ts.
 */

type Theme = 'light' | 'dark';

async function openProfile(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate(
    (dark) =>
      document.documentElement.classList.toggle('ion-palette-dark', dark),
    theme === 'dark',
  );
}

async function switchOnWater(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^General/ }).click();
  const water = page.getByRole('switch', { name: 'Water' });
  await water.click();
  await expect(water).toBeChecked();
  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

async function addGrinder(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Grinders/ }).click();
  await page.getByRole('button', { name: 'Add grinder' }).click();
  await page.getByRole('textbox', { name: /^Name/ }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /^Back( to Profile)?$/ }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

async function archiveGrinder(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Grinders/ }).click();
  const card = page.getByRole('listitem').filter({ hasText: name });
  await card.getByRole('button', { expanded: false }).first().click();
  await card.getByRole('button', { name: /^More actions for / }).click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /^Back( to Profile)?$/ }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

async function addWater(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Water/ }).click();
  await page.getByRole('button', { name: 'Add water', exact: true }).click();
  await page.getByRole('button', { name: /^Pure Coffee Water,/ }).click();
  await page.getByRole('textbox', { name: /^Name/ }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

/** The hub's entries, read from the groups so tab bar and footer are left out. */
function entries(page: Page) {
  return page.locator('app-profile ion-list').getByRole('button');
}

/** The entries of a fresh install; a settings group says its state. */
const ENTRY_NAMES = [
  'Preparations None added yet',
  'Fields What a brew and a bean record',
  'Grinders None added yet',
  'Statistics Your brews and beans in numbers',
  'Calculations Brew ratio, water hardness',
  'Devices No scale set up',
  // Screen readers pause between the parts of a state.
  /^Brewing Rating up to \d+ ?, Autosave (off|after \d+ s)$/,
  /^Beans Currency \w+ ?, Rating up to \d+$/,
  /^Data & backup \w/,
  /^General English ?, Starts with Home$/,
  /^Appearance & accessibility \w/,
  /^Privacy & connections (Nothing leaves the device|Sends: )/,
  'Info & help Bluetooth log file off',
];

test('the hub lists equipment, insights and the eight settings groups with their state', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);
  await expect(entries(page)).toHaveCount(ENTRY_NAMES.length);
  for (const [index, name] of ENTRY_NAMES.entries()) {
    await expect(entries(page).nth(index)).toHaveAccessibleName(name);
  }
});

test('graphs and roasting join the hub once switched on', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);

  await page.getByRole('button', { name: /^General/ }).click();
  for (const name of ['Reference curves', 'Bean Roasting']) {
    // Once on, graphs add "Show archived reference curves" to the same page.
    const toggle = settingSwitch(page, name);
    await toggle.click();
    await expect(toggle).toBeChecked();
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);

  await expect(entries(page)).toHaveCount(ENTRY_NAMES.length + 3);
  // Counted like grinders; without one they say so.
  await expect(entries(page).nth(3)).toHaveAccessibleName(
    'Green beans None added yet',
  );
  await expect(entries(page).nth(4)).toHaveAccessibleName(
    'Roasting Machines None added yet',
  );
  await expect(entries(page).nth(7)).toHaveAccessibleName(
    'Reference curves Curves to brew again',
  );
});

test('the footer names the community links and opens the legal pages', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);

  const content = page.locator('app-profile ion-content');
  for (const name of ['Instagram', 'Facebook', 'GitHub', 'Discord']) {
    const button = content.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.width, `${name} is wide enough to tap`).toBeGreaterThanOrEqual(
      44,
    );
    expect(box.height, `${name} is high enough to tap`).toBeGreaterThanOrEqual(
      44,
    );
  }

  for (const { name, url } of [
    { name: 'Impressum', url: /\/info\/impressum$/ },
    { name: 'Privacy policy', url: /\/info\/privacy$/ },
  ]) {
    await content.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(
      page.getByRole('banner').getByText(name, { exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/home\/profile$/);
  }
});

test('the grinder entry counts the active grinders in its name', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);

  await addGrinder(page, 'Comandante C40');
  await expect(
    page.getByRole('button', { name: 'Grinders 1 grinder', exact: true }),
  ).toBeVisible();
  await addGrinder(page, 'Niche Zero');
  await expect(
    page.getByRole('button', { name: 'Grinders 2 grinders', exact: true }),
  ).toBeVisible();
});

test('archived grinders are left out of the count', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);

  await addGrinder(page, 'Comandante C40');
  await addGrinder(page, 'Niche Zero');
  await archiveGrinder(page, 'Niche Zero');
  await expect(
    page.getByRole('button', { name: 'Grinders 1 grinder', exact: true }),
  ).toBeVisible();
  await archiveGrinder(page, 'Comandante C40');
  await expect(
    page.getByRole('button', { name: 'Grinders None added yet', exact: true }),
  ).toBeVisible();
});

test('the water entry counts the water recipes in its name', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);
  await switchOnWater(page);

  await addWater(page, 'Tap water');
  await expect(
    page.getByRole('button', { name: 'Water 1 water', exact: true }),
  ).toBeVisible();
  await addWater(page, 'Filtered water');
  await expect(
    page.getByRole('button', { name: 'Water 2 waters', exact: true }),
  ).toBeVisible();
});

for (const { entry, url, shows, back } of [
  {
    entry: /^Preparations/,
    url: /\/home\/profile\/preparations$/,
    shows: { role: 'button', name: 'Add preparation' },
    back: 'button',
  },
  {
    entry: /^Grinders/,
    url: /\/home\/profile\/mills$/,
    shows: { role: 'button', name: 'Add grinder' },
    back: 'button',
  },
  {
    entry: /^Water/,
    url: /\/home\/profile\/water$/,
    shows: { role: 'button', name: 'Add water' },
    back: 'history',
  },
  {
    entry: /^Statistics/,
    url: /\/home\/profile\/statistic$/,
    shows: { role: 'button', name: /^General \d+ key figures/ },
    back: 'history',
  },
  {
    entry: /^General/,
    url: /\/home\/profile\/settings\/allgemein$/,
    shows: { role: 'button', name: /^Language Settings/ },
    back: 'button',
  },
] as const) {
  test(`the entry ${String(entry)} opens its page and leads back`, async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await openProfile(page);
    if (String(entry).includes('Water')) {
      await switchOnWater(page);
    }

    await page.getByRole('button', { name: entry }).click();
    await expect(page).toHaveURL(url);
    await expect(
      page.getByRole(shows.role, { name: shows.name }),
    ).toBeVisible();
    if (back === 'button') {
      // The redesigned lists name the page they lead back to.
      await page.getByRole('button', { name: /^Back( to Profile)?$/ }).click();
    } else {
      await page.goBack();
    }
    await expect(page).toHaveURL(/\/home\/profile$/);
    await expect(page.getByRole('button', { name: entry })).toBeVisible();
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`the groups sit on the card surface of the ${theme} theme`, async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await openProfile(page);
    await setTheme(page, theme);

    const colors = await page.evaluate(() => {
      const resolve = (value: string): string => {
        const probe = document.createElement('div');
        probe.style.color = value;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      };
      const tokens = getComputedStyle(document.documentElement);
      const card = document.querySelector('app-profile ion-list.bq-rows')!;
      const title = document.querySelector('app-profile .bq-section-title')!;
      const name = card.querySelector('ion-label')!;
      return {
        card: getComputedStyle(card).backgroundColor,
        cardToken: resolve(tokens.getPropertyValue('--bq-surface-card').trim()),
        title: getComputedStyle(title).color,
        titleToken: resolve(
          tokens.getPropertyValue('--bq-text-primary').trim(),
        ),
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        titleWeight: Number(getComputedStyle(title).fontWeight),
        nameSize: parseFloat(getComputedStyle(name).fontSize),
        nameWeight: Number(getComputedStyle(name).fontWeight),
      };
    });
    expect(colors.card).toBe(colors.cardToken);
    // A heading leads its rows: in full ink, larger and stronger than a name.
    expect(colors.title).toBe(colors.titleToken);
    expect(colors.titleSize).toBeGreaterThan(colors.nameSize);
    expect(colors.titleWeight).toBeGreaterThan(colors.nameWeight);
  });
}

test('the title of the tab starts at the edge of the cards, as that of a list', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);

  const seen = await page.evaluate(() => {
    const words = document.querySelector('app-profile ion-title [role]')!;
    const card = document.querySelector('app-profile ion-list.bq-rows')!;
    return {
      off:
        words.getBoundingClientRect().left - card.getBoundingClientRect().left,
      weight: getComputedStyle(words).fontWeight,
    };
  });
  expect(Math.abs(seen.off)).toBeLessThanOrEqual(1);
  expect(seen.weight).toBe('600');
});

test('no entry is cut off at 200 % text size', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openProfile(page);
  await switchOnWater(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  await expect(entries(page)).toHaveCount(ENTRY_NAMES.length + 1);
  const viewport = page.viewportSize()!;
  for (const link of await entries(page).all()) {
    await link.scrollIntoViewIfNeeded();
    const problems = await link.evaluate((element, width) => {
      const root = element.getRootNode();
      const item = root instanceof ShadowRoot ? root.host : element;
      const found: string[] = [];
      const box = item.getBoundingClientRect();
      if (box.left < 0 || box.right > width) {
        found.push(`item outside the screen (${box.left}–${box.right})`);
      }
      const label = item.querySelector('ion-label')!;
      for (const part of [label, ...label.querySelectorAll('p')]) {
        if (
          part.scrollWidth > part.clientWidth + 1 ||
          part.scrollHeight > part.clientHeight + 1
        ) {
          found.push(`"${part.textContent.trim()}" is clipped`);
        }
      }
      return found;
    }, viewport.width);
    expect(problems).toEqual([]);
  }
});
