import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  GREEN_BEANS,
  greenBeanCard,
  startWithGreenBeans,
} from './support/roasting';

/**
 * The green coffee on a tablet: list and details side by side when it lies
 * across, a card chooses what the right column shows; upright as on a phone.
 */

test('a card chooses the green bean of the right column, which edits and offers its sheet', async ({
  page,
}) => {
  await startWithGreenBeans(page);
  const viewport = page.viewportSize();
  test.skip(
    !viewport || viewport.width < viewport.height,
    'Upright, the list is as on a phone',
  );
  const pane = page.getByRole('region', { name: GREEN_BEANS.ethiopia });
  // The first of the list is chosen at first.
  await expect(pane).toBeVisible();

  const head = greenBeanCard(page, GREEN_BEANS.brazil)
    .getByRole('button', { name: new RegExp(`^${GREEN_BEANS.brazil}`) })
    .first();
  await head.click();
  await expect(head).toHaveAttribute('aria-current', 'true');
  const brazil = page.getByRole('region', { name: GREEN_BEANS.brazil });
  await expect(brazil).toBeVisible();
  await expect(
    brazil.getByRole('button', { name: 'Roast', exact: true }),
  ).toBeVisible();

  await brazil
    .getByRole('button', { name: `More actions for ${GREEN_BEANS.brazil}` })
    .click();
  // Beside the list the bar edits: the sheet has no details and no Edit.
  await expect(
    page.getByRole('menuitem', { name: 'Edit', exact: true }),
  ).toHaveCount(0);
  // Ionic puts the content of the dialog into it through a slot.
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await dialogsClosed(page);

  // Edit opens in the right column, as with the machines, not as a dialog.
  await brazil.getByRole('button', { name: 'Edit green bean' }).click();
  await expect(
    page.getByRole('heading', { name: 'Edit green bean' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .filter({ visible: true })
    .click();
  await expect(
    page
      .getByRole('region', { name: GREEN_BEANS.brazil })
      .getByRole('button', { name: 'Edit green bean' }),
  ).toBeFocused();
});

test('upright, a card opens as on a phone', async ({ page }) => {
  await startWithGreenBeans(page);
  const viewport = page.viewportSize();
  test.skip(
    !viewport || viewport.width > viewport.height,
    'Across, list and details stand side by side',
  );
  const head = greenBeanCard(page, GREEN_BEANS.brazil)
    .getByRole('button', { name: new RegExp(`^${GREEN_BEANS.brazil}`) })
    .first();
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
});
