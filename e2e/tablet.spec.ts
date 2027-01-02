import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { setDarkTheme, settle } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import { openBeanChooser } from './support/beans';
import { showFieldsTab } from './support/brew-form';
import { openCardViews } from './support/card-level';
import { answerDiscardQuestion } from './support/discard';
import { startWithFirstBrew } from './support/first-brew';
import { homeStartButton, startWithSkippedFirstRun } from './support/first-run';
import {
  measureLayout,
  measureSheet,
  measureSplit,
  openBeanMenuSheet,
  shortenViewportForKeyboard,
  waitForAnimations,
} from './support/layout';
import { MILLS, startWithMills } from './support/mills';
import { openTab } from './support/navigation';
import {
  createPreparationDataSet,
  openPreparationDetailRow,
  preparationCardHead,
  preparationCards,
  preparationNames,
  PREPARATIONS,
  startWithPreparations,
  storedPreparation,
} from './support/preparations';
import { openFromProfile, profileHub, showProfileHub } from './support/profile';
import { fakeCamera, fakeNfc, openScan } from './support/scan';
import { startWithWaters, WATERS } from './support/waters';

/**
 * Tablet layout rules (tablet projects in playwright.config.ts): content sits in a centred
 * column no wider than --bq-content-max-width, single full-width buttons stop at
 * --bq-button-max-width, sheets are a centred panel no wider than --bq-sheet-max-width,
 * and nothing scrolls sideways. The phone counterpart is phone-landscape.spec.ts.
 */

async function openFields(page: Page): Promise<void> {
  await showProfileHub(page);
  await profileHub(page)
    .getByRole('button', { name: /^Fields / })
    .click();
}

/** The words in the first column of `table` that stand on more than one line. */
function brokenWords(table: Locator): Promise<string[]> {
  return table.evaluate((element) =>
    [...element.querySelectorAll('tbody th')].flatMap((name) => {
      const text = name.firstChild as Text;
      return [...text.data.matchAll(/\S+/g)]
        .filter((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return range.getClientRects().length > 1;
        })
        .map(([word]) => word);
    }),
  );
}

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

/** From this width lists stand beside what they choose (TabletLayoutService). */
const SPLIT_MIN_WIDTH = 900;

/** `beside`: on a wide tablet in two columns, which its own spec measures. */
const areas: {
  name: string;
  beside?: string;
  open: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'home',
    open: async (page) => {
      await expect(homeStartButton(page)).toBeVisible();
    },
  },
  {
    name: 'brews',
    open: (page) => openTab(page, 'Brews'),
  },
  {
    name: 'beans',
    beside: 'bean-list.tablet.spec.ts',
    open: async (page) => {
      await openTab(page, 'Beans');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Beans' }),
      ).toBeVisible();
    },
  },
  {
    name: 'add bean',
    beside: 'bean-list.tablet.spec.ts',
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
    test.skip(
      !!area.beside && page.viewportSize()!.width >= SPLIT_MIN_WIDTH,
      `Beside its list, see ${area.beside}`,
    );
    await startWithSkippedFirstRun(page);
    await area.open(page);

    await expectTabletLayout(page);
  });
}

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

  // The hub and its group fill the width side by side; each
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
  await startWithFirstBrew(page);
  await openBeanMenuSheet(page);

  const panel = await measureSheet(page);
  expect(panel.width).toBeLessThanOrEqual(panel.sheetMaxWidth + 1);
  expect(
    Math.abs(panel.left - (panel.viewportWidth - panel.right)),
  ).toBeLessThan(2);
});

test('the search for Bluetooth devices is a dialog of 520 on a wide screen, over the full width at the bottom of a narrower one', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openFromProfile(page, 'Devices');
  await page.getByRole('button', { name: /^Scale/ }).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Search Bluetooth devices' }),
  ).toBeFocused();

  const { left, right, width, top, bottom, viewportWidth } =
    await measureSheet(page);
  const below = page.viewportSize()!.height - bottom;
  if (viewportWidth >= SPLIT_MIN_WIDTH) {
    expect(Math.round(width)).toBe(520);
    expect(Math.abs(left - (viewportWidth - right))).toBeLessThan(2);
    // As high as what it holds, as far from the top as from the bottom.
    expect(Math.abs(top - below)).toBeLessThan(2);
  } else {
    expect([Math.round(left), Math.round(width)]).toEqual([0, viewportWidth]);
    expect(Math.round(below)).toBe(0);
  }
  expect(bottom - top).toBeLessThan(400);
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
  await startWithFirstBrew(page);
  await expect(page.getByRole('button', { name: 'New brew' })).toBeVisible();
  // An open on-screen keyboard shrinks the viewport height, not the screen. Ionic sizes
  // overlays only from a 600px tall viewport, so the panel width must come from the rule.
  await shortenViewportForKeyboard(page, 400);

  await expectTabletLayout(page);

  await openBeanMenuSheet(page);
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
  // Its sections stand one level below its name.
  await expect(
    detail.getByRole('heading', { level: 3, name: 'Grind size per bean' }),
  ).toBeVisible();
  await expect(
    detail.getByRole('heading', { level: 2, name: MILLS.electric }),
  ).toBeVisible();

  await card(MILLS.hand).click();
  await expect(card(MILLS.hand)).toHaveAttribute('aria-current', 'true');
  await expect(card(MILLS.electric)).not.toHaveAttribute('aria-current');
  const hand = page.getByRole('region', { name: MILLS.hand });
  await hand.getByRole('button', { name: 'Edit grinder' }).click();

  // The form takes the place of the detail; the list stays.
  const form = page.getByRole('region', { name: 'Edit grinder' });
  const title = form.getByRole('heading', { level: 2, name: 'Edit grinder' });
  await expect(title).toBeFocused();
  // Below the title of the list; the headings of the form are a level lower again.
  await expect(
    form.getByRole('heading', { name: 'Grind scale' }),
  ).toHaveAttribute('aria-level', '3');
  await expect(card(MILLS.unused)).toBeVisible();
  // The grinder being edited stays marked in the list.
  await expect(card(MILLS.hand)).toHaveAttribute('aria-current', 'true');
  await form
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Dropped');

  // Another grinder with changes asks; "No" keeps the input.
  await card(MILLS.unused).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(
    form.getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue('Dropped');
  await card(MILLS.unused).click();
  await answerDiscardQuestion(page, 'Discard');
  await expect(page.getByRole('region', { name: MILLS.unused })).toBeVisible();
  await expect(card(MILLS.unused)).toBeFocused();

  // Closing without changes goes back to the detail, with the focus on Edit.
  const unused = page.getByRole('region', { name: MILLS.unused });
  await unused.getByRole('button', { name: 'Edit grinder' }).click();
  await form.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(
    unused.getByRole('button', { name: 'Edit grinder' }),
  ).toBeFocused();
  await expect(card(MILLS.hand)).toBeVisible();
});

test('waters: the detail and the form stand in the right column, beside the list', async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width < SPLIT_MIN_WIDTH,
    'list and detail sit side by side only from 900 wide',
  );
  await startWithWaters(page);
  const card = (name: string) =>
    page.getByRole('button', { name: new RegExp(`^${name} ?,`) });
  await card(WATERS.tap).click();

  const detail = page.getByRole('region', { name: WATERS.tap });
  await expect(
    detail.getByRole('heading', { level: 2, name: WATERS.tap }),
  ).toBeVisible();
  await expect(
    detail.getByRole('heading', { level: 3, name: /^Minerals/ }),
  ).toBeVisible();

  await detail.getByRole('button', { name: 'Edit water' }).click();
  const form = page.getByRole('region', { name: 'Edit water' });
  const title = form.getByRole('heading', { level: 2, name: 'Edit water' });
  await expect(title).toBeFocused();
  // Below the title of the list; the headings of the form are a level lower again.
  await expect(
    form.getByRole('heading', { name: /^Minerals/ }),
  ).toHaveAttribute('aria-level', '3');
  await expect(card(WATERS.bottled)).toBeVisible();
  await form.getByRole('button', { name: 'Close', exact: true }).click();

  // The profiles of a new water take the column, too.
  await page.getByRole('button', { name: 'Add water', exact: true }).click();
  const profiles = page.getByRole('region', { name: 'Add water' });
  await expect(
    profiles.getByRole('heading', { name: 'Add water' }),
  ).toHaveAttribute('aria-level', '2');
  await expect(card(WATERS.bottled)).toBeVisible();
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

test('methods: edited in the right column, asks before changes are lost', async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width < SPLIT_MIN_WIDTH,
    'list and detail sit side by side only from 900 wide',
  );
  await startWithPreparations(page);
  const card = (name: string) => preparationCardHead(page, name);
  const detail = (name: string) => page.getByRole('region', { name });
  await card(PREPARATIONS.v60).click();
  await detail(PREPARATIONS.v60)
    .getByRole('button', { name: 'Edit preparation' })
    .click();

  // The form takes the place of the detail; the list stays, the method marked in it.
  const form = page.getByRole('region', { name: 'Edit preparation' });
  const title = form.getByRole('heading', {
    level: 2,
    name: 'Edit preparation',
  });
  await expect(title).toBeFocused();
  // Below the title of the list; the headings of the form are a level lower again.
  await expect(
    form.getByRole('heading', { name: 'Accessories' }),
  ).toHaveAttribute('aria-level', '3');
  await expect(card(PREPARATIONS.v60)).toHaveAttribute('aria-current', 'true');
  const name = form.getByRole('textbox', { name: 'Name' });
  await name.fill('Dropped');

  // Another method with changes asks; the input stays until it is given up.
  await card(PREPARATIONS.jebena).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(name).toHaveValue('Dropped');
  await card(PREPARATIONS.jebena).click();
  await answerDiscardQuestion(page, 'Discard');
  await expect(detail(PREPARATIONS.jebena)).toBeVisible();
  await expect(card(PREPARATIONS.jebena)).toBeFocused();
  await expect(card(PREPARATIONS.v60)).toBeVisible();

  // Saving and closing go back to the detail, with the focus on Edit.
  const edit = (method: string) =>
    detail(method).getByRole('button', { name: 'Edit preparation' });
  await edit(PREPARATIONS.jebena).click();
  await name.fill('Ibrik');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(edit('Ibrik')).toBeFocused();
  await expect(card('Ibrik')).toHaveAttribute('aria-current', 'true');
  await edit('Ibrik').click();
  await form.getByRole('button', { name: 'Close editing' }).click();
  await expect(edit('Ibrik')).toBeFocused();
});

test('methods: copied in the right column, where the copy shows once it is saved', async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width < SPLIT_MIN_WIDTH,
    'list and detail sit side by side only from 900 wide',
  );
  await startWithPreparations(page);
  const card = (name: string) => preparationCardHead(page, name);
  const detail = (name: string) => page.getByRole('region', { name });
  const copy = `Copy of ${PREPARATIONS.v60}`;
  await card(PREPARATIONS.v60).click();
  const duplicate = async () => {
    await detail(PREPARATIONS.v60)
      .getByRole('button', { name: `More actions for ${PREPARATIONS.v60}` })
      .click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  };
  await duplicate();

  const form = page.getByRole('region', { name: 'Edit preparation' });
  const name = form.getByRole('textbox', { name: 'Name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue(copy);
  await expect(card(PREPARATIONS.v60)).toHaveAttribute('aria-current', 'true');
  await name.fill('Dropped');
  await card(PREPARATIONS.jebena).click();
  await answerDiscardQuestion(page, 'Discard');
  await expect(detail(PREPARATIONS.jebena)).toBeVisible();

  await card(PREPARATIONS.v60).click();
  await duplicate();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(card(copy)).toHaveAttribute('aria-current', 'true');
  await expect(
    detail(copy).getByRole('button', { name: 'Edit preparation' }),
  ).toBeFocused();
});

test('fields: the overview beside what a row opens, which stays with its tab when the tablet is turned', async ({
  page,
}) => {
  const { width, height } = page.viewportSize()!;
  const across = { width: Math.max(width, height), height: 768 };
  const upright = { width: 768, height: across.width };
  await page.setViewportSize(across);
  await startWithPreparations(page);
  await openFields(page);

  const list = page.getByRole('button', { name: /^Template / });
  const row = page.getByRole('button', {
    name: new RegExp(`^${PREPARATIONS.v60} `),
  });
  const pane = page.getByRole('region', { name: PREPARATIONS.v60 });
  const back = page.getByRole('button', { name: 'Back', exact: true });
  await expect(
    page.getByRole('region', { name: 'Choose template, method or bean' }),
  ).toBeVisible();

  await row.click();
  await expect(pane).toBeVisible();
  await expect(row).toHaveAccessibleName(/Shown beside the list\.$/);
  await expect(row).toBeFocused();
  // One way back: that of the overview.
  await expect(back).toHaveCount(1);
  const split = await measureSplit(pane);
  expect([split.hub.sideways, split.group.sideways, split.outside]).toEqual([
    false,
    false,
    0,
  ]);
  // The cards keep their gutter only, as those of the list.
  expect(
    Math.abs(split.group.right - split.groupCardRight - split.gutter),
  ).toBeLessThan(2);
  await showFieldsTab(page, 'Prefill');

  // The focus does not go with the list.
  await row.focus();
  // Upright it stands alone with a Back of its own, to the row it was opened from.
  await page.setViewportSize(upright);
  await expect(list).toBeHidden();
  const tab = (name: string) => pane.getByRole('radio', { name, exact: true });
  await expect(tab('Prefill')).toBeChecked();
  await expect(
    pane.getByRole('heading', { name: 'Fields', exact: true }),
  ).toBeFocused();
  await back.click();
  await expect(row).toBeFocused();
  await expect(pane).toBeHidden();

  // Opened upright and turned: beside the overview, at the tab it was left at.
  await row.click();
  await expect(
    pane.getByRole('heading', { name: 'Fields', exact: true }),
  ).toBeFocused();
  await expect(tab('Form')).toBeChecked();
  await showFieldsTab(page, 'Card');
  await page.setViewportSize(across);
  await expect(list).toBeVisible();
  await expect(tab('Card')).toBeChecked();

  // The key of Android leaves the overview, not the column first.
  await pressHardwareBack(page);
  await expect(page).toHaveURL(/\/home\/profile$/);
});

test('fields: the form and the card of a bean stand beside the overview, whose row follows the tab', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await startWithPreparations(page);
  await openFields(page);
  const pane = page.getByRole('region', { name: 'Bean', exact: true });
  const row = (name: RegExp) => page.getByRole('button', { name });

  await row(/^In the form /).click();
  await expect(pane).toBeVisible();
  await expect(row(/^In the form /)).toHaveAccessibleName(
    /Shown beside the list\.$/,
  );
  await pane.getByRole('switch', { name: 'Cost in the form' }).click();
  await expect(row(/^In the form 23 fields/)).toBeVisible();

  await showFieldsTab(page, 'Card');
  await expect(row(/^On the card /)).toHaveAccessibleName(
    /Shown beside the list\.$/,
  );
  await expect(row(/^In the form /)).not.toHaveAccessibleName(
    /Shown beside the list\.$/,
  );
  await expect(
    pane.getByRole('switch', { name: 'Notes', exact: true }),
  ).toHaveCount(1);
});

test('fields: what the views store for a method is shown beside the overview and stays with the next switch there', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await startWithPreparations(page);
  await openFields(page);
  const row = page.getByRole('button', {
    name: new RegExp(`^${PREPARATIONS.v60} `),
  });
  const pane = page.getByRole('region', { name: PREPARATIONS.v60 });
  await row.click();
  await expect(
    pane.getByText('As the template', { exact: true }),
  ).toBeVisible();

  await openCardViews(page);
  await row.click();
  await pane
    .getByRole('button', { name: /^All of Standard one level down/ })
    .click();
  await expect(pane.getByText('Own fields', { exact: true })).toBeVisible();
  const method = async () =>
    (await storedPreparation(page, PREPARATIONS.v60)) as unknown as Record<
      string,
      Record<string, boolean>
    >;
  await expect
    .poll(async () => (await method()).use_custom_parameters)
    .toBe(true);
  const { visible_list_view_parameters: before } = await method();

  await openTab(page, 'Profile');
  await expect(pane.getByText('Own fields', { exact: true })).toBeVisible();
  await pane.getByRole('switch', { name: 'Rating in the form' }).click();
  await expect
    .poll(async () => (await method()).manage_parameters.rating)
    .toBe(false);
  expect((await method()).visible_list_view_parameters).toEqual(before);
});

for (const width of [951, 1024]) {
  test(`fields: beside the overview at ${width} every name of the table stays whole, and the first change moves no row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 951 ? 669 : 768 });
    // With a column for a new brew beside that for a repeated one.
    const data = createPreparationDataSet();
    Object.assign(data.SETTINGS[0], {
      manage_parameters: { set_last_coffee_brew: true },
    });
    await startWithPreparations(page, data);
    await openFields(page);
    await page
      .getByRole('button', { name: new RegExp(`^${PREPARATIONS.v60} `) })
      .click();
    const pane = page.getByRole('region', { name: PREPARATIONS.v60 });

    await showFieldsTab(page, 'Prefill');
    const table = pane.getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader')).toHaveCount(2);
    expect(await brokenWords(table)).toEqual([]);

    await showFieldsTab(page, 'Form');
    await settle(page);
    const list = pane.getByRole('list').last();
    await expect(
      list.getByText('without own fields only for espresso').first(),
    ).toBeVisible();
    const places = () =>
      list
        .getByRole('listitem')
        .evaluateAll((rows) =>
          rows.map((row) => Math.round(row.getBoundingClientRect().height)),
        );
    const before = await places();
    const line = (region: Locator) =>
      region.evaluate((column) =>
        [...column.querySelectorAll('app-header')].map(
          (bar) =>
            getComputedStyle(bar.closest('ion-header')!, '::after').display,
        ),
      );
    expect(await line(pane)).toEqual(['none']);
    await pane.getByRole('switch', { name: 'Rating in the form' }).click();
    await expect(pane.getByText('Own fields', { exact: true })).toBeVisible();
    await settle(page);
    expect(await places()).toEqual(before);

    // Once its head has rolled away, the bar ends in the line, as that of the list beside it.
    await list.getByRole('listitem').last().scrollIntoViewIfNeeded();
    await expect.poll(() => line(pane)).toEqual(['block']);
  });
}

test('fields: alone in the place of the overview, the key of Android leads to it first', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await startWithPreparations(page);
  await openFields(page);
  const list = page.getByRole('button', { name: /^Template / });
  await list.click();
  await expect(list).toBeHidden();

  await pressHardwareBack(page);
  await expect(list).toBeFocused();
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  await pressHardwareBack(page);
  await expect(page).toHaveURL(/\/home\/profile$/);
});

test('fields: opened from the form of a method they stand alone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await startWithPreparations(page);
  await preparationCardHead(page, PREPARATIONS.v60).click();
  await page
    .getByRole('region', { name: PREPARATIONS.v60 })
    .getByRole('button', { name: 'Edit preparation' })
    .click();
  await page.getByRole('button', { name: /^Fields, / }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: PREPARATIONS.v60 }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Template / })).toHaveCount(0);
});

test('the keys of a warning stand beside each other from the edge of its text', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  Object.assign(data.SETTINGS[0], {
    manage_parameters: { set_last_coffee_brew: true },
  });
  await startWithPreparations(page, data);
  const wide = page.viewportSize()!.width >= SPLIT_MIN_WIDTH;
  // It has fields of its own, in which nothing is prefilled.
  if (wide) {
    await preparationCardHead(page, PREPARATIONS.jebena).click();
    await page.getByRole('button', { name: /^Fields/ }).click();
  } else {
    await openPreparationDetailRow(page, PREPARATIONS.jebena, /^Fields/);
  }
  await showFieldsTab(page, 'Prefill');
  // Each place is read on its own, so the sheet must have come to rest.
  await settle(page);

  const box = async (part: Locator) => (await part.boundingBox())!;
  const text = await box(page.getByText(/^The template switches it on/));
  const choose = await box(page.getByRole('button', { name: 'Select here' }));
  const lead = await box(page.getByRole('button', { name: 'Go to template' }));
  expect(Math.abs(choose.x - text.x)).toBeLessThanOrEqual(1);
  expect(lead.y).toBe(choose.y);
  expect(
    Math.abs(lead.x + lead.width - (text.x + text.width)),
  ).toBeLessThanOrEqual(1);
});

test('"Scan pack" dims the whole camera picture around the finder, not only the column', async ({
  page,
  native,
}) => {
  await fakeCamera(native);
  await fakeNfc(native, 'none');
  await startWithSkippedFirstRun(page);
  await openScan(page, 'Scan pack, camera');
  await expect(
    page.getByText('Point the camera at the QR code on the pack.'),
  ).toBeAttached();
  // The page fades in inside the shadow root of ion-modal, which
  // waitForAnimations does not see; half faded, the dimming reads too light.
  await settle(page);

  // The camera lies behind the transparent page; the browser shows white
  // there. Beside the column, as beside the finder, the picture is dimmed.
  // The finder is a picture without a role.
  const box = await page.evaluate(() => {
    const { x, y, width, height } = document
      .querySelector('app-bean-scan .finder')!
      .getBoundingClientRect();
    return { x, y, width, height };
  });
  const viewport = page.viewportSize()!;
  const shot = await page.screenshot({
    clip: { x: 0, y: box.y + box.height / 2, width: viewport.width, height: 1 },
  });
  const brightness = await page.evaluate(
    async ({ data, xs }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const scale = image.width / innerWidth;
      return xs.map((x) => {
        const [r, g, b] = context.getImageData(
          Math.round(x * scale),
          0,
          1,
          1,
        ).data;
        return (r + g + b) / 3;
      });
    },
    {
      data: shot.toString('base64'),
      xs: [8, box.x - 8, box.x + box.width / 2, viewport.width - 8],
    },
  );
  const [edge, besideFinder, inFinder, otherEdge] = brightness;
  expect(inFinder, 'the finder stays clear').toBeGreaterThan(200);
  expect(besideFinder).toBeLessThan(100);
  expect(edge).toBeLessThan(100);
  expect(otherEdge).toBeLessThan(100);
});

test('"Enter code" over the camera dims it like any dialog and keeps its edge', async ({
  page,
  native,
}) => {
  await fakeCamera(native);
  await fakeNfc(native, 'none');
  await startWithSkippedFirstRun(page);
  await openScan(page, 'Scan pack, camera');
  await page.getByRole('button', { name: 'Enter code' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Code or link', disabled: false }),
  ).toBeFocused();
  await waitForAnimations(page);

  // Ionic drops the backdrop of a modal over another modal.
  const dialog = () =>
    page.evaluate(() => {
      const modal = document.querySelector('ion-modal#bean-scan-code-sheet')!;
      const backdrop = modal.shadowRoot!.querySelector('ion-backdrop')!;
      const content = modal.shadowRoot!.querySelector('[part~="content"]')!;
      const style = getComputedStyle(content);
      return {
        dimming: Number(getComputedStyle(backdrop).opacity),
        border: style.borderTopWidth,
        edge: style.boxShadow,
      };
    });
  const light = await dialog();
  expect(light.dimming).toBeGreaterThan(0.3);
  expect(light.border).toBe('0px');

  // In dark mode the scrim and the dialog are close, so a hairline on top
  // keeps its edge without adding to its height.
  await setDarkTheme(page, true);
  const dark = await dialog();
  expect(dark.border).toBe('0px');
  expect(dark.edge).toMatch(/0px -1px 0px/);
});
