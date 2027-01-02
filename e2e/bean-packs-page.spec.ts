import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  bagRow,
  bagsPage,
  COFFEE,
  openBagsPage,
  startWithPacks,
} from './support/bean-packs';
import { beanCard, dialogsClosed, storedBeansNamed } from './support/beans';
import { associatedBrewCards } from './support/brew-list';
import { detailName, details } from './support/details';
import { toast, toastButton } from './support/toast';

/** The page of all bags of one coffee: those in stock, the frozen and the archived ones. */

test('leads from the card to all bags, the archived ones folded, and changes nothing stored', async ({
  page,
}) => {
  await startWithPacks(page, { more: true });
  const before = await storedBeansNamed(page, COFFEE);
  const bags = await openBagsPage(page);

  await expect(
    bags
      .getByRole('region', { name: 'Bags', exact: true })
      .getByRole('listitem'),
  ).toHaveCount(4);
  const frozen = bags.getByRole('region', { name: 'Frozen, 1 bag' });
  await expect(frozen.getByRole('button', { name: /^Portion \d/ })).toHaveCount(
    3,
  );
  const fold = bags.getByRole('button', { name: 'In the archive, 1 bag' });
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(
    bags.getByRole('region', { name: 'Grind Setting' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(fold).toBeFocused();
  await expect(
    bags.getByRole('list', { name: 'In the archive' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  await bags.getByRole('button', { name: 'Back' }).click();
  await dialogsClosed(page);
  await expect(bags).toHaveCount(0);
  expect(await storedBeansNamed(page, COFFEE)).toEqual(before);
});

test('leads from the quiet rows of the card to the frozen and to the archived bags', async ({
  page,
}) => {
  await startWithPacks(page, { more: true });
  let bags = await openBagsPage(page, /^1 bag frozen/);
  await expect(bags.getByRole('button', { name: /^Portion 1/ })).toBeFocused();
  await expect(
    bags.getByRole('button', { name: /^Portion 1/ }),
  ).toBeInViewport();

  await bags.getByRole('button', { name: 'Back' }).click();
  await dialogsClosed(page);
  await beanCard(page, COFFEE)
    .getByRole('button', { name: '1 earlier bag in the archive' })
    .click();
  bags = bagsPage(page);
  const fold = bags.getByRole('button', { name: 'In the archive, 1 bag' });
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(fold).toBeFocused();
  await expect(fold).toBeInViewport();
});

test('goes from a bag to all and to another bag without piling up windows, and back the same way', async ({
  page,
}) => {
  await startWithPacks(page);
  const windows = page.getByRole('dialog', { includeHidden: true });
  const allDetails = page.getByRole('menuitem', { name: 'All details' });
  await beanCard(page, COFFEE).getByRole('button').first().click();
  await bagRow(page, 10).click();
  await allDetails.click();
  await expect(detailName(page)).toHaveText(COFFEE);

  await details(page).getByRole('button', { name: 'All bags, 3' }).click();
  const bags = bagsPage(page);
  await bags.getByRole('button', { name: /^Roasted .*, 5 days old/ }).click();
  await allDetails.click();
  await expect(
    details(page).getByText('5 days', { exact: true }),
  ).toBeVisible();
  await expect(windows).toHaveCount(3);

  await details(page).getByRole('button', { name: 'All bags, 3' }).click();
  await expect(windows).toHaveCount(2);
  await expect(
    bags.getByRole('button', { name: 'Separate bags' }),
  ).toBeVisible();

  await pressHardwareBack(page);
  await expect(windows).toHaveCount(1);
  await expect(detailName(page)).toBeVisible();
  await pressHardwareBack(page);
  await expect(windows).toHaveCount(0);
});

test('goes back to the list once the bags are separated, and can take that back', async ({
  page,
}) => {
  await startWithPacks(page);
  const bags = await openBagsPage(page);
  await bags.getByRole('button', { name: 'Separate bags' }).click();

  await expect(bags).toHaveCount(0);
  await dialogsClosed(page);
  await expect(beanCard(page, COFFEE)).toHaveCount(3);
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${COFFEE} ?,.*10 days old`),
    }),
  ).toBeFocused();

  const message = '3 bags separated';
  await expect(toast(page, message)).toBeVisible();
  await toastButton(page, message, 'Undo').click();
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});

test('stays with the focus on the first bag once one of three is taken off', async ({
  page,
}) => {
  await startWithPacks(page);
  const bags = await openBagsPage(page);
  const rows = bags.getByRole('list', { name: 'Bags' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);

  await bags.getByRole('button', { name: /^Roasted .*, 5 days old/ }).click();
  await page.getByRole('menuitem', { name: 'Take off the card' }).click();
  await expect(rows).toHaveCount(2);
  await expect(
    bags.getByRole('button', { name: /^Roasted .*, 10 days old/ }),
  ).toBeFocused();
});

test('leads to the brews of all bags together, as many as it says', async ({
  page,
}) => {
  // High enough for the list to draw all of them.
  await page.setViewportSize({ width: 390, height: 2400 });
  await startWithPacks(page);
  const bags = await openBagsPage(page);
  const way = bags.getByRole('button', { name: /^Brews from all bags, \d+$/ });
  const count = /\d+$/.exec((await way.getAttribute('aria-label')) ?? '')?.[0];

  await way.click();
  const brews = page.getByRole('dialog', {
    name: `Brews from all bags of ${COFFEE}`,
  });
  await expect(brews).toBeVisible();
  await expect(associatedBrewCards(page)).toHaveCount(Number(count));
  // What lies in a window is no child of it here, so it is found from the page.
  await page.getByRole('button', { name: 'Back' }).last().click();
  await expect(brews).toHaveCount(0);
  await expect(way).toBeVisible();
});
