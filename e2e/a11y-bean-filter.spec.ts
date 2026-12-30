import { expect, test } from './fixtures';
import { openBeanChooser, startWithBeans } from './support/beans';
import { textStops } from './support/screen-reader';

test('a screen reader stops once on each field of the bean filter', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Filter beans' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter beans' });
  await expect(
    page.getByRole('button', { name: /^Roast type, / }),
  ).toBeAttached();
  const labels = [
    'Roast type',
    'Roaster',
    'Roast date',
    'Degree of roast',
    'Rating',
  ];
  await expect
    .poll(async () =>
      (await textStops(filter)).filter((stop) =>
        labels.some((label) => stop.startsWith(label)),
      ),
    )
    .toEqual([]);
});

test('the choices of the bean sort are buttons that tell which one is chosen', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Sort beans' }).click();
  const byName = page.getByRole('button', { name: 'Bean name', exact: true });
  const descending = page.getByRole('button', {
    name: 'Descending',
    exact: true,
  });
  const extended = page.getByRole('button', { name: 'Extended sort' });

  await expect(byName).toHaveAttribute('aria-pressed', 'false');
  await expect(extended).toHaveAttribute('aria-expanded', 'false');

  await byName.focus();
  await page.keyboard.press('Enter');
  await expect(byName).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Ascending', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(descending).toHaveAttribute('aria-pressed', 'false');

  await extended.click();
  await expect(extended).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByRole('button', { name: 'Weight', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
});

test('the ranges of the bean filter say what they set', async ({ page }) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Filter beans' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Filter beans' }),
  ).toBeVisible();
  // Ionic slots the fields into the dialog: the page is their scope.
  const filter = page;
  for (const label of ['Degree of roast', 'Rating']) {
    await expect(
      filter.getByRole('slider', { name: `${label}, from` }),
    ).toHaveAttribute('aria-valuetext', /^[\d.,]+$/);
    await expect(
      filter.getByRole('slider', { name: `${label}, to` }),
    ).toBeVisible();
  }
  for (const name of ['Roast date from', 'Roast date to']) {
    await expect(filter.getByRole('textbox', { name })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    );
  }
});

test('a roast date of the filter is removed with its button, by keyboard as well', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Filter beans' }).click();
  const from = page.getByRole('textbox', { name: 'Roast date from' });
  const remove = page.getByRole('button', {
    name: 'Roast date from: Remove date',
  });
  await expect(from).toHaveValue('');
  await expect(remove).toHaveCount(0);

  await from.click();
  await expect(from).not.toHaveValue('');
  await remove.focus();
  await page.keyboard.press('Enter');

  // Ionic on iOS shows a copy of a focused field while it scrolls it into view.
  await expect(from).toHaveCount(1);
  await expect(from).toHaveValue('');
  await expect(from).toBeFocused();
  await expect(remove).toHaveCount(0);
});

test('both roast dates are set by a tap each on the smallest phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.getByRole('button', { name: 'Filter beans' }).click();

  // The button below the first date makes the sheet long enough to scroll.
  for (const name of ['Roast date from', 'Roast date to']) {
    await page.getByRole('textbox', { name }).click();
    await expect(
      page.getByRole('button', { name: `${name}: Remove date` }),
    ).toBeVisible();
  }
});
