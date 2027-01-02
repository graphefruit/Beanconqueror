import { expect, test } from './fixtures';
import { doubleTextSize } from './support/axe';
import { BEANS } from './support/bean-data';
import { bagRow, COFFEE, startWithPacks } from './support/bean-packs';
import {
  beanAction,
  beanCard,
  beanCardHead,
  beanField,
  beanListView,
  dialogsClosed,
  searchBeans,
  startWithBeans,
  storedBean,
  storedBeansNamed,
} from './support/beans';
import { detailName, details } from './support/details';
import { answerDiscardQuestion } from './support/discard';
import { toast, toastBox, toastButton } from './support/toast';

/** Buying a bag again: only its roast date is new, and it joins the bags of its coffee. */

test('the next bag takes today and the values of the one before, and stands on one card with it', async ({
  page,
}) => {
  await startWithBeans(page);
  await beanAction(page, BEANS.alpha, 'Buy again');

  await expect(
    page.getByRole('heading', { level: 1, name: 'Buy again' }),
  ).toBeVisible();
  await expect(beanField(page, /^Weight/)).toHaveValue('250');
  const roastDate = page.getByRole('group', { name: 'Roast date' });
  const today = roastDate.getByRole('button', { name: 'Today' });
  await expect(today).toBeFocused();
  await today.click();
  await page.getByRole('button', { name: 'Add bag' }).click();
  await dialogsClosed(page);

  await expect(toast(page, 'Bag added')).toBeVisible();
  const card = beanCard(page, BEANS.alpha);
  await expect(card).toHaveCount(1);
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(card.getByRole('listitem')).toHaveCount(2);
  const added = card.getByRole('button', { name: /^Roasted .*[, ]0 days old/ });
  await expect(added).toBeFocused();
  // Not below the message, which covers the end of the list.
  const row = (await added.boundingBox())!;
  const message = (await toast(page, 'Bag added').boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(message.y);

  const bags = await storedBeansNamed(page, BEANS.alpha);
  expect(bags.map(({ weight }) => weight)).toEqual([250, 250]);
  expect(bags[1].note).toBe('');

  await toastButton(page, 'Bag added', 'Undo').click();
  await expect(card.getByRole('listitem')).toHaveCount(0);
  expect(await storedBeansNamed(page, BEANS.alpha)).toHaveLength(1);
});

test('without the switch the new bag has a card of its own', async ({
  page,
}) => {
  await startWithBeans(page);
  await beanAction(page, BEANS.alpha, 'Buy again');
  await page
    .getByRole('switch', { name: 'Combine with the other bag' })
    .click();
  await page.getByRole('button', { name: 'Add bag' }).click();
  await dialogsClosed(page);

  await expect(beanCard(page, BEANS.alpha)).toHaveCount(2);
});

test('all fields go on with what was typed, and the new bag joins the others', async ({
  page,
}) => {
  await startWithPacks(page);
  await beanAction(page, COFFEE, 'Buy again');
  await beanField(page, /^Weight/).fill('500');
  await page.getByRole('button', { name: /^All fields/ }).click();

  await expect(page.getByRole('heading', { name: 'Add bean' })).toBeVisible();
  await expect(beanField(page, /^Weight/)).toHaveValue('500');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  await expect(toast(page, 'Bag added')).toBeVisible();
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await expect(beanCard(page, COFFEE).getByRole('listitem')).toHaveCount(4);
  await expect(bagRow(page, 10)).toBeVisible();
});

test('a bag that the search hides is shown on request', async ({ page }) => {
  await startWithBeans(page);
  const { roaster } = await storedBean(page, BEANS.alpha);
  await searchBeans(page, roaster);
  await beanAction(page, BEANS.alpha, 'Buy again');
  await page.getByRole('button', { name: /^Carried over/ }).click();
  await beanField(page, /^Roaster/).fill('Elsewhere');
  await page.getByRole('button', { name: 'Add bag' }).click();
  await dialogsClosed(page);

  await expect(beanCard(page, BEANS.alpha)).not.toContainText('2 bags');
  await toastButton(page, 'Bag added', 'Show').click();
  await expect(beanCard(page, BEANS.alpha)).toContainText('2 bags');
  await expect(
    page
      .getByRole('button', { name: /^Roasted|^Bought|^no roast date/i })
      .first(),
  ).toBeVisible();
});

test('bought from the details, they close and the list shows the bag', async ({
  page,
}) => {
  await startWithBeans(page);
  await beanAction(page, BEANS.alpha, 'All details');
  await expect(detailName(page)).toHaveText(BEANS.alpha);
  await details(page)
    .getByRole('button', { name: 'Buy again', exact: true })
    .click();
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Add bag' }).click();
  await dialogsClosed(page);

  await expect(
    beanCard(page, BEANS.alpha).getByRole('button', {
      name: /^Roasted .*[, ]0 days old/,
    }),
  ).toBeFocused();

  // Undo takes the row with the focus away.
  await toastButton(page, 'Bag added', 'Undo').click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Beans' }),
  ).toBeFocused();
});

test('not to be joined with all fields, the bag stands alone and Undo takes it back', async ({
  page,
}) => {
  await startWithPacks(page);
  await beanAction(page, COFFEE, 'Buy again');
  await beanField(page, /^Weight/).fill('500');
  await page
    .getByRole('switch', { name: 'Combine with the other bags' })
    .click();
  await page.getByRole('button', { name: /^All fields/ }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  await expect(beanCard(page, COFFEE)).toHaveCount(2);
  await toastButton(page, 'Bag added', 'Undo').click();
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
});

for (const { width, height, large, name } of [
  { width: 390, height: 844, large: false, name: COFFEE },
  { width: 1180, height: 820, large: false, name: COFFEE },
  { width: 951, height: 669, large: false, name: COFFEE },
  { width: 390, height: 844, large: true, name: BEANS.alpha },
  { width: 320, height: 568, large: true, name: BEANS.alpha },
  { width: 320, height: 700, large: true, name: BEANS.ethiopia },
  // Further down the list.
  { width: 320, height: 640, large: true, name: BEANS.small },
]) {
  test(`the new row of ${name} is in view at ${width}${large ? ' with large text' : ''}`, async ({
    page,
    isMobile,
    browserName,
  }) => {
    test.skip(browserName === 'webkit' && isMobile && width > 900, 'a tablet');
    await page.setViewportSize({ width, height });
    await (name === COFFEE ? startWithPacks(page) : startWithBeans(page));
    if (large) {
      await doubleTextSize(page);
    }
    if (width > 900) {
      // Beside the details the first tap chooses the card, the next one opens it.
      await beanCardHead(page, name).click();
    }
    await beanAction(page, name, 'Buy again');
    await page.getByRole('button', { name: 'Today' }).click();
    await page.getByRole('button', { name: 'Add bag' }).click();
    await dialogsClosed(page);

    await expect(toast(page, 'Bag added')).toBeVisible();
    const added = beanCard(page, name).getByRole('button', {
      name: /^Roasted .*[, ]0 days old/,
    });
    await expect(added).toBeFocused();
    const row = (await added.boundingBox())!;
    const list = (await beanListView(page).boundingBox())!;
    const message = await toastBox(page, 'Bag added');
    expect(row.y).toBeGreaterThanOrEqual(list.y);
    expect(row.y + row.height).toBeLessThanOrEqual(message.top);
  });
}
