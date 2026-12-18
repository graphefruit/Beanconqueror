import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import {
  BREW_TEST_START,
  brewAction,
  brewField,
  brewList,
  fillBrewField,
  leaveBrewForm,
  openAddBrew,
  saveBrew,
  WATER,
} from './support/brew-form';
import { brewCards } from './support/brew-list';
import {
  detailBarButton,
  detailGroup,
  detailGroupNames,
  detailHead,
  detailMainButton,
  detailName,
  details,
  detailTerms,
  detailTitle,
  detailValue,
} from './support/details';
import { startWithFirstBrew } from './support/first-brew';
import { localDateTime } from './support/local-time';
import { toast } from './support/toast';

/**
 * Characterization of the brew journey as it works today: add, show in list
 * and details, edit, repeat, cancel (with a question once something was entered)
 * and delete. The brew form will be rebuilt;
 * these tests pin the user-visible behavior the rebuild has to keep.
 * Each test starts with one bean (Ethiopia Yirgacheffe Natural), a V60, one
 * grinder (Comandante C40) and one brew of 18 g / 300 g.
 */

const DISCARD_QUESTION = /Brewing information has been modified/;

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
});

test('a new brew shows its entered values in the list and in the details', async ({
  page,
}) => {
  await openAddBrew(page);
  // The only bean, method and grinder are preselected.
  await expect(
    page.getByRole('button', { name: 'Preparation, V60' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Bean Type, Ethiopia Yirgacheffe Natural',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Grinder, Comandante C40' }),
  ).toBeVisible();

  await fillBrewField(page, 'Grind Setting', '14 clicks');
  await fillBrewField(page, 'Dose (g)', '15.5');
  await fillBrewField(page, 'Brew Temperature', '94');
  await fillBrewField(page, WATER, '250');
  await fillBrewField(page, 'Notes', 'Juicy, bright');
  const rating = page.getByRole('slider', { name: /Rating/ });
  await rating.focus();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(rating).toHaveAttribute('aria-valuenow', '3');
  await saveBrew(page);

  await expect(toast(page, 'Brew added successfully')).toBeVisible();
  await expect(brewCards(page)).toHaveCount(2);
  // Newest brew first; the card reads the rating in its head, then dose and
  // water as one value, ratio and time as one, the grind setting.
  const newest = brewCards(page).first();
  await expect(newest).toContainText('Rating 3 of 5');
  await expect(newest).toContainText('Dose and Amount of water');
  await expect(newest).toContainText('15.5 g and 250 g');
  await expect(newest).toContainText('1 to 16.1 and not recorded');
  await expect(
    newest.getByRole('definition').filter({ hasText: '14 clicks' }),
  ).toBeVisible();

  await brewAction(page, 'Details');
  // The values stand in topical groups, whatever order the form has; the
  // bean names the head and has a row of its own that opens it.
  await expect(detailName(page)).toHaveText('Ethiopia Yirgacheffe Natural');
  await expect(detailName(page).getByRole('button')).toHaveCount(0);
  // The rating stands in the head; the result leads to cupping the brew.
  expect(await detailGroupNames(page)).toEqual([
    'Beans',
    'Recipe',
    'Grinding',
    'Result',
    'Equipment',
    'Note',
  ]);
  // Dose and water as one value; the brew time is not recorded, so the
  // ratio stands alone.
  expect(await detailTerms(detailGroup(page, 'Recipe'))).toEqual([
    'Dose → amount',
    'Brew ratio',
    'Brew Temperature',
  ]);
  expect(await detailTerms(detailGroup(page, 'Grinding'))).toEqual([
    'Grinder',
    'Grind Setting',
  ]);
  // Bean, grinder and method are buttons named by term and value that open
  // them.
  for (const name of [
    'Bean Type, Ethiopia Yirgacheffe Natural',
    'Grinder, Comandante C40',
    'Preparation, V60',
  ]) {
    await expect(
      details(page)
        .getByRole('definition')
        .getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
  // Written as the card writes them; a value not recorded is left out.
  await expect(detailValue(page, 'Dose → amount')).toContainText(
    /15\.5\sg[^]*250\sg/,
  );
  await expect(detailValue(page, 'Grind Setting')).toHaveText('14 clicks');
  await expect(detailValue(page, 'Brew Temperature')).toHaveText(/94\s°C/);
  await expect(detailHead(page)).toContainText('★ 3');
  await expect(detailGroup(page, 'Note')).toContainText('Juicy, bright');
  // The day in the format of the settings, the time with 24 hours.
  const [day, time] = localDateTime(BREW_TEST_START).split(' ');
  const head = detailHead(page);
  await expect(head).toContainText(day);
  await expect(head).toContainText(time);

  // The row of the bean, its term included, opens the bean: a tap on the
  // term lands on the button over the whole row.
  const beanTerm = await details(page)
    .getByRole('term')
    .filter({ hasText: 'Bean Type' })
    .boundingBox();
  expect(beanTerm).not.toBeNull();
  await page.mouse.click(beanTerm!.x + 4, beanTerm!.y + beanTerm!.height / 2);
  await expect(detailTitle(page)).toHaveText('Bean');
  await expect(detailName(page)).toHaveText('Ethiopia Yirgacheffe Natural');
  await detailBarButton(page, 'Back').click();
  await expect(detailTitle(page)).toHaveText('Brew');
});

test('editing a brew opens it with its values and saves the change', async ({
  page,
}) => {
  await brewAction(page, 'Edit');
  await expect(page.getByText('Edit brew')).toBeVisible();
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
  await expect(brewField(page, WATER)).toHaveValue('300');

  await fillBrewField(page, 'Dose (g)', '20');
  await saveBrew(page);

  await expect(toast(page, 'Brew has been edited')).toBeVisible();
  await expect(brewCards(page)).toHaveCount(1);
  await expect(brewList(page)).toContainText('20 g and 300 g');
  await expect(brewList(page)).toContainText('1 to 15.0');
});

test('repeating a brew opens a new brew pre-filled from it', async ({
  page,
}) => {
  await brewAction(page, 'Repeat');
  await expect(
    page.getByRole('heading', { name: 'New brew', exact: true }),
  ).toBeVisible();
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
  await expect(brewField(page, WATER)).toHaveValue('300');
  await expect(
    page.getByRole('button', { name: 'Preparation, V60' }),
  ).toBeVisible();

  await saveBrew(page);
  await expect(brewCards(page)).toHaveCount(2);
  await expect(
    brewCards(page).filter({
      hasText: '18 g and 300 g',
    }),
  ).toHaveCount(2);
});

test('the brew details offer repeat and edit', async ({ page }) => {
  await brewAction(page, 'Details');
  await expect(detailMainButton(page)).toHaveAccessibleName('Repeat');
  await detailMainButton(page).click();
  await expect(
    page.getByRole('heading', { name: 'New brew', exact: true }),
  ).toBeVisible();
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
  await leaveBrewForm(page);

  await detailBarButton(page, 'Edit').click();
  await expect(page.getByText('Edit brew')).toBeVisible();
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
});

test('leaving an untouched new or repeated brew closes it without asking', async ({
  page,
}) => {
  // The form takes its starting point only once it has filled itself in;
  // leaving earlier would never ask and prove nothing. The settle leaves room
  // for anything it still sets after that.
  await openAddBrew(page);
  await expect(
    page.getByRole('button', { name: 'Preparation, V60' }),
  ).toBeVisible();
  await page.waitForTimeout(1_000);
  await leaveBrewForm(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // A repeated brew is filled in from the last one: still no input.
  await brewAction(page, 'Repeat');
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
  await expect(brewField(page, WATER)).toHaveValue('300');
  await page.waitForTimeout(1_000);
  await pressHardwareBack(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('leaving a new brew with input asks first, on cancel and on back', async ({
  page,
}) => {
  await openAddBrew(page);
  await fillBrewField(page, 'Dose (g)', '17');
  const question = page.getByRole('alertdialog');

  await pressHardwareBack(page);
  await expect(question).toContainText(DISCARD_QUESTION);
  await question.getByRole('button', { name: 'No' }).click();
  await expect(question).toHaveCount(0);
  await expect(brewField(page, 'Dose (g)')).toHaveValue('17');

  await leaveBrewForm(page);
  await expect(question).toContainText(DISCARD_QUESTION);
  await question.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(brewCards(page)).toHaveCount(1);
});

test('leaving an edited brew asks first', async ({ page }) => {
  await brewAction(page, 'Edit');
  await expect(page.getByText('Edit brew')).toBeVisible();
  await fillBrewField(page, 'Dose (g)', '17');

  await page.keyboard.press('Escape');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText(DISCARD_QUESTION);
  await question.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(brewList(page)).toContainText('18 g and 300 g');
});

test('deleting a brew asks first and removes it', async ({ page }) => {
  await brewAction(page, 'Delete');
  const confirm = page.getByRole('alertdialog', { name: /Delete brew\?/ });
  await confirm.getByRole('button', { name: 'No' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(brewCards(page)).toHaveCount(1);

  await brewAction(page, 'Delete');
  await confirm.getByRole('button', { name: 'Yes' }).click();
  await expect(toast(page, 'Brew has been deleted')).toBeVisible();
  // The Home tab has the same empty-state text; only the Brews tab is shown.
  await expect(
    page.getByText('No brews added yet').filter({ visible: true }),
  ).toHaveCount(1);
  await expect(brewCards(page)).toHaveCount(0);
  // Once the action sheet and the confirmation have closed, the list must not
  // stay hidden from screen readers.
  await expect
    .poll(() =>
      page
        .locator('brew')
        .evaluate(
          (list) => list.closest('[aria-hidden="true"], [inert]') === null,
        ),
    )
    .toBe(true);
  await expect(brewList(page)).toBeVisible();
});
