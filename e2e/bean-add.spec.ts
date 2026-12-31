import { expect, test } from './fixtures';
import { BEANS, ROASTER_NORTH } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCard,
  beanCardHead,
  beanField,
  beanStateCount,
  closeBeanPage,
  dialogsClosed,
  openAddBean,
  saveBean,
  searchBeans,
  startWithBeans,
  storedBean,
  storedBeans,
  suggestionField,
} from './support/beans';
import { chooseInBrewSelect, openAddBrew } from './support/brew-form';
import { tabOrder } from './support/layout';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Adding a bean on the bean page: the name is the only mandatory field, the
 * roaster is suggested from the stored beans, and the new bean is stored
 * with the defaults of a single origin bean.
 */

test('a bean cannot be saved without a name', async ({ page }) => {
  await startWithBeans(page);
  await openAddBean(page);
  // The dialog is named after its title.
  await expect(page.getByRole('dialog', { name: 'Add bean' })).toBeVisible();

  // Without a name "Save" keeps the dialog open and marks the name as missing.
  await suggestionField(page, 'Roaster').fill('Nameless');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(beanField(page, /^Name/)).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  // Scoped to the form: the live announcer may say the same text at the time.
  await expect(beanField(page, /^Name/)).toHaveAccessibleDescription(
    'Please enter a name for these beans.',
  );

  // The roaster was entered, so leaving asks first.
  await closeBeanPage(page);
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();
  await dialogsClosed(page);
  expect(await storedBeans(page)).toHaveLength(14);
});

test('a new bean is stored with its values and can be brewed', async ({
  page,
}) => {
  await startWithBeans(page);
  await openAddBean(page);

  await beanField(page, /^Name/).fill('Test Kenia');

  // The roasters of the stored beans are suggested.
  await suggestionField(page, 'Roaster').pressSequentially('Rös');
  const suggestion = page.getByRole('option', {
    name: new RegExp(`^${ROASTER_NORTH}`),
  });
  await expect(suggestion).toBeVisible();
  // The list closes shortly after the field is left; a tap delivers the
  // press and the release at once, as a finger does.
  await suggestion.tap();
  await expect(suggestionField(page, 'Roaster')).toHaveValue(ROASTER_NORTH);

  // The weight stays as typed, with a decimal comma, and is stored as a number.
  await beanField(page, /^Weight/).fill('250,5');
  await beanField(page, /^Weight/).blur();
  await expect(beanField(page, /^Weight/)).toHaveValue('250,5');

  // "Today" sets the roast date, which then shows as a value to change.
  await page
    .getByRole('group', { name: 'Roast date' })
    .getByRole('button', { name: 'Today' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Roast date: 01.03.2026' }),
  ).toBeVisible();

  await saveBean(page);
  await expect(toast(page, 'Bean added successfully')).toBeVisible();
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(8);
  await searchBeans(page, 'Kenia');
  const card = beanCard(page, 'Test Kenia');
  await expect(card).toContainText('250.5 g of 250.5 g');
  await expect(beanCardHead(page, 'Test Kenia')).toHaveAccessibleName(
    /, Remaining 250\.5 of 250\.5 grams$/,
  );

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const bean = await storedBean(page, 'Test Kenia');
  expect(bean).toMatchObject({
    roaster: ROASTER_NORTH,
    weight: 250.5,
    beanMix: 'SINGLE_ORIGIN',
    roast: 'UNKNOWN',
    finished: false,
    frozenDate: '',
  });
  // The time of the tap; the clock runs on from the time it was set to.
  const roasted =
    new Date(bean.roastingDate).getTime() - BEAN_TEST_NOW.getTime();
  expect(roasted).toBeGreaterThanOrEqual(0);
  expect(roasted).toBeLessThan(60_000);
  // A single origin bean has exactly one, empty, variety.
  expect(bean.bean_information).toHaveLength(1);
  expect(bean.config.rev).toBe(1);
  expect(bean.config.updated_by).toBe(device?.device_id);

  await page.getByRole('tab', { name: 'Brews' }).click();
  await openAddBrew(page);
  await chooseInBrewSelect(page, 'Bean Type', 'Test Kenia');
});

test('buying a bean again asks for the new roast date and keeps the rest', async ({
  page,
}) => {
  await startWithBeans(page);
  expect((await storedBean(page, BEANS.alpha)).roastingDate).not.toBe('');

  await beanAction(page, BEANS.alpha, 'Buy again');

  await expect(beanField(page, /^Name/)).toHaveValue(BEANS.alpha);
  await expect(beanField(page, /^Weight/)).toHaveValue('250');
  const roastDate = page.getByRole('group', { name: 'Roast date' });
  await expect(roastDate.getByRole('button', { name: 'Today' })).toBeVisible();
  await expect(
    roastDate.getByRole('button', { name: 'Yesterday' }),
  ).toBeVisible();
});

// West and east of the time zones the suite runs in.
for (const timezoneId of ['America/Los_Angeles', 'Pacific/Auckland']) {
  test.describe(`in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('a roast date in the future is said at the field and is not saved', async ({
      page,
    }) => {
      await startWithBeans(page);
      await openAddBean(page);
      await beanField(page, /^Name/).fill('Early Kenia');
      await page
        .getByRole('group', { name: 'Roast date' })
        .getByRole('button', { name: 'Today' })
        .click();
      const date = page.getByRole('button', { name: /^Roast date: \d/ });
      await expect(date).toHaveAccessibleDescription('');

      // The day before, "today" lies ahead.
      await page.clock.setSystemTime(BEAN_TEST_NOW.getTime() - 86_400_000);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(date).toHaveAccessibleDescription(
        'The roast date is in the future.',
      );
      await expect(date).toBeFocused();
      expect(await storedBeans(page)).toHaveLength(14);

      await page
        .getByRole('button', { name: 'Roast date: Remove date' })
        .click();
      await saveBean(page);
      expect((await storedBean(page, 'Early Kenia')).roastingDate).toBe('');
    });
  });
}

test.describe('on the smallest phone with large text', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('a refused roast date comes into view with its message', async ({
    page,
  }) => {
    await startWithBeans(page);
    await openAddBean(page);
    await beanField(page, /^Name/).fill('Early Kenia');
    await page
      .getByRole('group', { name: 'Roast date' })
      .getByRole('button', { name: 'Today' })
      .click();
    const date = page.getByRole('button', { name: /^Roast date: \d/ });
    await page.clock.setSystemTime(BEAN_TEST_NOW.getTime() - 86_400_000);
    // At the lower edge, the focus alone would leave the message hidden.
    await date.evaluate((button) => button.scrollIntoView({ block: 'end' }));
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(date).toBeFocused();
    // Scrolling stops at whole pixels: a fraction of one may be cut.
    await expect(
      page
        .getByRole('paragraph')
        .filter({ hasText: 'The roast date is in the future.' }),
    ).toBeInViewport({ ratio: 0.99 });
    await expect(date).toBeInViewport({ ratio: 0.99 });
  });
});

test('Tab moves through the bean form in screen order', async ({ page }) => {
  await startWithBeans(page);
  await openAddBean(page);

  const fields = [
    beanField(page, /^Name/),
    suggestionField(page, 'Roaster'),
    page.getByRole('button', { name: 'Today' }),
    beanField(page, /^Weight/),
    beanField(page, 'Cost'),
  ];
  // Starting at the dialog header.
  expect(
    await tabOrder(page, fields, 60),
    'fields in the order Tab reaches them',
  ).toEqual([0, 1, 2, 3, 4]);
});

test('the labels of the bean form share one size and colour, the date choices stand below theirs', async ({
  page,
}) => {
  await startWithBeans(page);
  await openAddBean(page);
  await page.getByRole('button', { name: /^More fields/ }).click();
  // The open date lies in "More fields": the reading below waits for it.
  await expect(
    page.getByRole('group', { name: 'Bag open date' }),
  ).toBeVisible();

  // Label styles and boxes are no roles: read in the page. The switch's
  // label lies in its shadow root and is styled by the app's blocks.
  const form = await page.evaluate(() => {
    const page = [...document.querySelectorAll('app-bean-form')].at(-1)!;
    const look = (selector: string) => {
      const element = page.querySelector(selector);
      const label =
        element?.shadowRoot?.querySelector('[part="label"]') ?? element;
      if (!label) {
        return `${selector} missing`;
      }
      const style = getComputedStyle(label);
      return `${style.fontSize} ${style.color}`;
    };
    const below = (key: string) => {
      const label = page
        .querySelector(`#bean-form-${key} .label`)
        ?.getBoundingClientRect();
      const today = page
        .querySelector(`#bean-form-${key} .quick button`)
        ?.getBoundingClientRect();
      return !!label && !!today
        ? today.top + today.height / 2 > label.bottom &&
            Math.abs(today.left - label.left) <= 2
        : `${key} missing`;
    };
    return {
      looks: [
        '#bean-form-decaffeinated',
        '#bean-form-roastingDate .label',
        '#bean-form-rating .amount-label',
      ].map(look),
      name: look('#bean-form-name .label'),
      below: ['roastingDate', 'openDate'].map(below),
    };
  });
  expect(form.looks).toEqual([form.name, form.name, form.name]);
  expect(form.below).toEqual([true, true]);

  // A name is one line: Enter adds no line break.
  const field = beanField(page, /^Name/);
  await field.fill('Kiambu');
  await field.press('Enter');
  await field.pressSequentially(' AA');
  await expect(field).toHaveValue('Kiambu AA');
});
