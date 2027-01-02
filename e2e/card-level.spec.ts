import { expect, test } from './fixtures';
import { BEANS, ROASTER_NORTH } from './support/bean-data';
import {
  beanCard,
  beanCardHead,
  openBeansTab,
  startWithBeans,
} from './support/beans';
import {
  brewCard,
  brewCardHead,
  brewCardLabels,
  brewCardLine,
  startWithBrews,
} from './support/brew-list';
import { viewButton, viewChoice, viewSheet } from './support/card-level';
import { cardSubline } from './support/list-cards';
import { openTab } from './support/navigation';

/*
 * The sheet "View" of the brew and the bean list: three views of the cards,
 * chosen per list and kept on this device, and a row to edit them.
 */

test.use({ viewport: { width: 390, height: 2000 } });

test('the brew list shows the values of the chosen view and keeps it after a reload', async ({
  page,
}) => {
  await startWithBrews(page);
  const button = viewButton(page);
  await expect(button).toHaveAccessibleName('View: Standard');
  await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  const card = brewCard(page, 'favourite');
  await expect(card).toBeVisible();
  const standard = await brewCardLabels(card);
  // The rating in the head, the recipe as pairs.
  await expect(card.getByText('Rating 4 of 5')).toBeAttached();
  expect(standard[0]).toBe('Dose → amount');
  expect(standard.length).toBeGreaterThan(2);
  expect(standard).not.toContain('Bean age');

  await button.click();
  await expect(viewChoice(page, 'Standard')).toBeChecked();
  await expect(viewChoice(page, 'Compact')).toHaveAccessibleName(
    /^Compact Header and Dose, Amount of water/,
  );
  await expect(
    viewSheet(page).getByRole('radiogroup', { name: 'View' }),
  ).toBeVisible();
  await expect(
    viewSheet(page).getByRole('button', { name: /^Edit views/ }),
  ).toHaveAccessibleName('Edit views, per method · values above: template');
  // The card that leads to editing keeps 12 off the card of the views, read
  // once the sheet has come to rest; the group of views ends up to one pixel
  // inside its card.
  const views = viewSheet(page).getByRole('radiogroup', { name: 'View' });
  const editRow = viewSheet(page).getByRole('button', { name: /^Edit views/ });
  const gap = async () => {
    const [above, below] = [
      await views.boundingBox(),
      await editRow.boundingBox(),
    ];
    return Math.round(
      (below?.y ?? 0) - ((above?.y ?? 0) + (above?.height ?? 0)),
    );
  };
  await expect.poll(gap).toBeGreaterThanOrEqual(12);
  expect(await gap()).toBeLessThanOrEqual(13);
  await viewChoice(page, 'Compact').click();
  await expect(viewSheet(page)).toBeHidden();
  await expect(button).toHaveAccessibleName('View: Compact');
  await expect(button).toBeFocused();

  // Compact: the head and one line; opened, the rest of standard.
  await expect.poll(() => brewCardLabels(card)).toEqual([]);
  await expect.poll(() => brewCardLine(card)).toMatch(/ Amount$/);
  await brewCardHead(card).click();
  await expect
    .poll(async () => (await brewCardLabels(card, true)).length)
    .toBeGreaterThan(0);
  // Opened, the rest of standard; dose and quantity stay in the line. A
  // value the brew lacks is left out there, so a pair of standard may stand
  // alone.
  const opened = await brewCardLabels(card, true);
  expect(opened).toContain('Grind Setting');
  expect(opened).not.toContain('Dose → amount');

  await viewButton(page).click();
  await viewChoice(page, 'Detailed').click();
  // Detailed: every value the brew has, beyond the six of standard.
  await expect.poll(() => brewCardLabels(card)).toContain('Bean age');
  expect((await brewCardLabels(card)).length).toBeGreaterThan(standard.length);

  await page.reload();
  await openTab(page, 'Brews');
  await expect(viewButton(page)).toHaveAccessibleName('View: Detailed');
});

test('the sheet is used with the keyboard: arrows move, Enter chooses, Escape keeps the view', async ({
  page,
}) => {
  await startWithBrews(page);
  const button = viewButton(page);
  await button.focus();
  await page.keyboard.press('Enter');
  await viewChoice(page, 'Standard').focus();

  // The arrows only move the choice; the sheet stays open.
  await page.keyboard.press('ArrowDown');
  await expect(viewSheet(page)).toBeVisible();
  await expect(viewChoice(page, 'Detailed')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(viewSheet(page)).toBeHidden();
  await expect(button).toHaveAccessibleName('View: Detailed');
  await expect(button).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(viewSheet(page)).toBeVisible();
  await viewChoice(page, 'Detailed').focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  await expect(viewSheet(page)).toBeHidden();
  await expect(button).toHaveAccessibleName('View: Detailed');
  await expect(button).toBeFocused();
});

test('"Edit views" of the brew list opens the views of the brew card', async ({
  page,
}) => {
  await startWithBrews(page);
  await viewButton(page).click();
  await viewSheet(page)
    .getByRole('button', { name: /^Edit views/ })
    .click();
  await expect(page).toHaveURL(/\/home\/brews\/card-views$/);
  await expect(
    page
      .getByRole('heading', { level: 1, name: 'Views' })
      .filter({ visible: true }),
  ).toBeVisible();
});

test('the bean list shows name, age and rest in compact, the roaster in standard, and leads to the bean card from "Edit views"', async ({
  page,
}) => {
  await startWithBeans(page);
  const card = beanCard(page, BEANS.alpha);
  // Compact as delivered: age and rest in one line below the name.
  await expect(viewButton(page)).toHaveAccessibleName('View: Compact');
  await expect(card).toContainText(/10\sdays old/);
  await expect(card).not.toContainText(ROASTER_NORTH);
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAccessibleName(
    // Chrome puts a space after the last word of the name.
    new RegExp(
      `^${BEANS.alpha} ?, Remaining 213\\.5 of 250 grams, 10 days old, Favourite$`,
    ),
  );

  await viewButton(page).click();
  await viewChoice(page, 'Standard').click();
  await expect(viewButton(page)).toHaveAccessibleName('View: Standard');
  await expect(card).toContainText(ROASTER_NORTH);
  await expect(card).toContainText(/10\sdays old/);
  await viewButton(page).click();
  await viewChoice(page, 'Compact').click();
  // The list shows it once it is stored.
  await expect(viewButton(page)).toHaveAccessibleName('View: Compact');

  await page.reload();
  await openBeansTab(page);
  await expect(viewButton(page)).toHaveAccessibleName('View: Compact');
  await viewButton(page).click();
  await viewSheet(page)
    .getByRole('button', { name: /^Edit views/ })
    .click();
  // In the stack of the beans: Back returns to their list.
  await expect(page).toHaveURL(/\/home\/beans\/card$/);
  await expect(
    page.getByRole('radio', { name: 'Card', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('heading', { name: 'What does the card show?' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Back' })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/home\/beans$/);
  await expect(viewButton(page)).toHaveAccessibleName('View: Compact');
});
