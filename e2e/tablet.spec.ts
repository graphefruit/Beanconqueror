import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openBeanChooser } from './support/beans';
import { startWithFirstBrew } from './support/first-brew';
import { startWithSkippedFirstRun } from './support/first-run';
import {
  measureLayout,
  measureSheet,
  measureSplit,
  openImportSheet,
  shortenViewportForKeyboard,
  waitForAnimations,
} from './support/layout';
import { MILLS, startWithMills } from './support/mills';
import { openTab } from './support/navigation';
import {
  preparationCards,
  preparationNames,
  startWithPreparations,
} from './support/preparations';
import { openFromProfile, profileHub, showProfileHub } from './support/profile';

/**
 * Tablet layout rules (tablet projects in playwright.config.ts): content sits in a centred
 * column no wider than --bq-content-max-width, single full-width buttons stop at
 * --bq-button-max-width, sheets are a centred panel no wider than --bq-sheet-max-width,
 * and nothing scrolls sideways. The phone counterpart is phone-landscape.spec.ts.
 */

async function expectTabletLayout(page: Page): Promise<void> {
  await waitForAnimations(page);
  const layout = await measureLayout(page);

  expect(layout.maxWidth).toBeGreaterThan(0);
  expect(layout.overflowing, 'horizontal scrolling').toEqual([]);
  expect(layout.blocks.length).toBeGreaterThan(0);

  const columnLeft = layout.pageLeft + (layout.pageWidth - layout.maxWidth) / 2;
  const columnRight = columnLeft + layout.maxWidth;
  for (const block of layout.blocks) {
    expect(block.left, `${block.name} left edge`).toBeGreaterThanOrEqual(
      columnLeft - 1,
    );
    expect(block.right, `${block.name} right edge`).toBeLessThanOrEqual(
      columnRight + 1,
    );
  }
  for (const button of layout.blockButtons) {
    expect(button.width, `"${button.name}" width`).toBeLessThanOrEqual(
      layout.buttonMaxWidth + 1,
    );
  }
}

const areas: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: 'home',
    open: async (page) => {
      await expect(
        page.getByRole('button', { name: 'Add brew' }),
      ).toBeVisible();
    },
  },
  {
    name: 'brews',
    open: (page) => openTab(page, 'Brews'),
  },
  {
    name: 'beans',
    open: async (page) => {
      await openTab(page, 'Beans');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Beans' }),
      ).toBeVisible();
    },
  },
  {
    name: 'add bean',
    open: async (page) => {
      await openTab(page, 'Beans');
      await page.getByRole('button', { name: 'Add bean' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
    },
  },
];

for (const area of areas) {
  test(`${area.name} keeps its content in the centred column`, async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await area.open(page);

    await expectTabletLayout(page);
  });
}

/** From this width the Profile tab shows the hub beside its group (TabletLayoutService). */
const SPLIT_MIN_WIDTH = 900;

test('settings keep their content in the centred column, or beside the hub on a wide tablet', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  if (page.viewportSize()!.width < SPLIT_MIN_WIDTH) {
    await openFromProfile(page, 'General');
    await expect(
      page.getByRole('button', { name: /^Language Settings/ }),
    ).toBeVisible();
    await expectTabletLayout(page);
    return;
  }

  await showProfileHub(page);
  await profileHub(page)
    .getByRole('button', { name: /^General/ })
    .click();
  const group = profileHub(page).getByRole('region');
  await expect(
    group.getByRole('button', { name: /^Language Settings/ }),
  ).toBeVisible();
  await waitForAnimations(page);

  // The hub and its group fill the width side by side (K5 tablet frame); each
  // column keeps only its card gutter, the group gets what the hub leaves,
  // and neither scrolls sideways.
  const split = await measureSplit(group);
  expect(split.hub.left).toBeGreaterThanOrEqual(-1);
  expect(split.group.right).toBeLessThanOrEqual(split.viewportWidth + 1);
  expect(split.hubCardLeft).toBeGreaterThanOrEqual(split.cardInset - 1);
  expect(split.groupCardRight).toBeLessThanOrEqual(
    split.viewportWidth - split.cardInset + 1,
  );
  expect(split.group.left).toBeGreaterThanOrEqual(split.hub.right - 1);
  expect(split.group.right - split.group.left).toBeGreaterThan(
    split.hub.right - split.hub.left,
  );
  expect([split.hub.sideways, split.group.sideways]).toEqual([false, false]);
  expect(split.outside, 'rows of the group outside its pane').toBe(0);
  const layout = await measureLayout(page);
  expect(layout.overflowing, 'horizontal scrolling').toEqual([]);
  for (const button of layout.blockButtons) {
    expect(button.width, `"${button.name}" width`).toBeLessThanOrEqual(
      layout.buttonMaxWidth + 1,
    );
  }
});

test('a sheet opens as a centred panel narrower than the screen', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openImportSheet(page);

  const panel = await measureSheet(page);
  expect(panel.width).toBeLessThanOrEqual(panel.sheetMaxWidth + 1);
  expect(
    Math.abs(panel.left - (panel.viewportWidth - panel.right)),
  ).toBeLessThan(2);
});

test('a single full-width action in a sheet stops at the button limit', async ({
  page,
}) => {
  // The filter and sort controls only show once there is a bean.
  await startWithFirstBrew(page);
  // The bean chooser keeps the sheet; the bean list has "Sort and filter".
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Filter beans' }).click();

  // The host element: the button role sits on the native button in its shadow root.
  const apply = page
    .locator('ion-modal.modal-sheet ion-button')
    .filter({ hasText: 'Apply filter' });
  await expect(apply).toBeVisible();
  await waitForAnimations(page);

  const { button, room, buttonMaxWidth } = await apply.evaluate((host) => {
    const rect = host.getBoundingClientRect();
    const parent = host.parentElement!.getBoundingClientRect();
    return {
      button: { left: rect.left, right: rect.right, width: rect.width },
      room: { left: parent.left, right: parent.right, width: parent.width },
      buttonMaxWidth: parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          '--bq-button-max-width',
        ),
      ),
    };
  });
  // Without the limit the button would fill its row; the row must be wider for the
  // check to mean anything.
  expect(room.width).toBeGreaterThan(buttonMaxWidth + 1);
  expect(button.width).toBeLessThanOrEqual(buttonMaxWidth + 1);
  expect(
    Math.abs(button.left - room.left - (room.right - button.right)),
  ).toBeLessThan(2);
});

test('the column and the sheet panel stay while the keyboard shortens the viewport', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await expect(page.getByRole('button', { name: 'Add brew' })).toBeVisible();
  // An open on-screen keyboard shrinks the viewport height, not the screen. Ionic sizes
  // overlays only from a 600px tall viewport, so the panel width must come from the rule.
  await shortenViewportForKeyboard(page, 400);

  await expectTabletLayout(page);

  await openImportSheet(page);
  const panel = await measureSheet(page);
  expect(panel.width).toBeLessThanOrEqual(panel.sheetMaxWidth + 1);
  expect(
    Math.abs(panel.left - (panel.viewportWidth - panel.right)),
  ).toBeLessThan(2);
});

test('grinders: the list beside the detail, edited in the right column, asks before changes are lost', async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width < SPLIT_MIN_WIDTH,
    'list and detail sit side by side only from 900 wide',
  );
  await startWithMills(page);
  const card = (name: string) =>
    page.getByRole('button', { name: new RegExp(`^${name}( ?, |$)`) });
  const detail = page.getByRole('region', { name: MILLS.electric });

  // The first grinder by name is shown and marked in the list.
  await expect(card(MILLS.electric)).toHaveAttribute('aria-current', 'true');
  await expect(
    detail.getByRole('heading', { level: 2, name: MILLS.electric }),
  ).toBeVisible();

  await card(MILLS.hand).click();
  await expect(card(MILLS.hand)).toHaveAttribute('aria-current', 'true');
  await expect(card(MILLS.electric)).not.toHaveAttribute('aria-current');
  const hand = page.getByRole('region', { name: MILLS.hand });
  await hand.getByRole('button', { name: 'Edit', exact: true }).click();

  // The form takes the place of the detail; the list stays.
  const form = page.getByRole('region', { name: 'Edit grinder' });
  const title = form.getByRole('heading', { level: 2, name: 'Edit grinder' });
  await expect(title).toBeFocused();
  await expect(card(MILLS.unused)).toBeVisible();
  // The grinder being edited stays marked in the list.
  await expect(card(MILLS.hand)).toHaveAttribute('aria-current', 'true');
  await form
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Dropped');

  // Another grinder with changes asks; "No" keeps the input.
  await card(MILLS.unused).click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(
    form.getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue('Dropped');
  await card(MILLS.unused).click();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByRole('region', { name: MILLS.unused })).toBeVisible();
  await expect(card(MILLS.unused)).toBeFocused();

  // Closing without changes goes back to the detail, with the focus on Edit.
  const unused = page.getByRole('region', { name: MILLS.unused });
  await unused.getByRole('button', { name: 'Edit', exact: true }).click();
  await form.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(
    unused.getByRole('button', { name: 'Edit', exact: true }),
  ).toBeFocused();
  await expect(card(MILLS.hand)).toBeVisible();
});

test('methods: the list beside the detail, a card chooses the method shown', async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width < SPLIT_MIN_WIDTH,
    'list and detail sit side by side only from 900 wide',
  );
  await startWithPreparations(page);
  const head = (index: number) =>
    preparationCards(page).nth(index).getByRole('button').first();

  // The first method is shown and marked in the list.
  await expect(head(0)).toHaveAttribute('aria-current', 'true');
  // Read only once the list is drawn: the names are not awaited.
  const [first, second] = await preparationNames(page);
  await expect(
    page
      .getByRole('region', { name: first })
      .getByRole('heading', { level: 2, name: first }),
  ).toBeVisible();

  await head(1).click();
  await expect(head(1)).toHaveAttribute('aria-current', 'true');
  await expect(head(0)).not.toHaveAttribute('aria-current');
  await expect(page.getByRole('region', { name: second })).toBeVisible();
});
