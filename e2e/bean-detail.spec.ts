import { expect, test } from './fixtures';
import { BEANS, createBeanDataSet } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCard,
  beanField,
  dialogsClosed,
  findBean,
  openBeansTab,
  searchBeans,
  startWithBeans,
  storedBean,
} from './support/beans';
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
import { seedDatabase } from './support/seed';
import { expectNoClippedText } from './support/small-screen';

/**
 * The bean details as a dialog over the list: the bar names the kind of the
 * entry as the only level-1 heading, with Back, Edit and "…"; the head shows
 * the bean like its card, with the rest of the bag; the values stand in
 * groups, each a region with a level-3 heading and a term–value list; the
 * main action is the last button of the footer.
 */

test('the details of a blend show its values in groups and each variety with its share', async ({
  page,
}) => {
  await startWithBeans(page);

  // Details are the first entry of the sheet "More actions".
  await findBean(page, BEANS.blend);
  await beanAction(page, BEANS.blend, 'All details');
  await expect(detailTitle(page)).toHaveText('Bean');
  await expect(detailName(page)).toHaveText(BEANS.blend);

  expect(await detailGroupNames(page)).toEqual(
    expect.arrayContaining(['Roast', 'Origin', 'Purchase']),
  );
  expect(await detailTerms(detailGroup(page, 'Origin'))).toEqual([
    'Variety 1 · 50 %',
    'Variety 2 · 30 %',
    'Variety 3 · 20 %',
  ]);
  await expect(detailValue(page, 'Cost')).toHaveText(/30\.00/);
  await expect(detailMainButton(page)).toHaveAccessibleName('Brew');

  await detailBarButton(page, 'Back').click();
  await dialogsClosed(page);
});

test('a bean edited from its details is shown with the new values', async ({
  page,
}) => {
  await startWithBeans(page);
  await searchBeans(page, 'Gamma');
  await beanAction(page, BEANS.blend, 'All details');
  await expect(detailName(page)).toHaveText(BEANS.blend);

  await detailBarButton(page, 'Edit').click();
  await expect(page.getByRole('banner').getByText('Edit bean')).toBeVisible();
  await beanField(page, /^Name/).fill('Gamma Neu');
  await page.getByRole('button', { name: 'Save' }).click();

  // The form closes, the details stay open and follow the stored bean.
  await expect(detailName(page)).toHaveText('Gamma Neu');
  expect((await storedBean(page, 'Gamma Neu')).bean_information).toHaveLength(
    3,
  );

  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await detailBarButton(page, 'Back').click();
  await dialogsClosed(page);
  await expect(beanCard(page, 'Gamma Neu')).toBeVisible();
});

test('the sheet of the details offers what the card offers, without details and editing', async ({
  page,
}) => {
  await startWithBeans(page);
  await searchBeans(page, 'Gamma');
  await beanAction(page, BEANS.blend, 'All details');

  await detailBarButton(page, 'More').click();
  await expect(page.getByRole('menuitem', { name: 'Brew' })).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'All details', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('menuitem', { name: 'Edit', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect(detailName(page)).toHaveText(BEANS.blend);
});

test('the bar gives its title the room between Back and Edit on the smallest phone', async ({
  page,
}) => {
  // Where the title was cut to "Brühu…".
  await page.setViewportSize({ width: 320, height: 568 });
  await startWithBeans(page);
  await searchBeans(page, 'Gamma');
  await beanAction(page, BEANS.blend, 'All details');
  await expect(detailName(page)).toHaveText(BEANS.blend);

  const back = (await detailBarButton(page, 'Back').boundingBox())!;
  const edit = (await detailBarButton(page, 'Edit').boundingBox())!;
  const title = (await detailTitle(page).boundingBox())!;
  expect(title.x - (back.x + back.width)).toBeLessThanOrEqual(8);
  expect(edit.x - (title.x + title.width)).toBeLessThanOrEqual(8);
});

test('the main action of the details is a pill of 48 in 600', async ({
  page,
}) => {
  await startWithBeans(page);
  await searchBeans(page, 'Gamma');
  await beanAction(page, BEANS.blend, 'All details');
  await expect(detailName(page)).toHaveText(BEANS.blend);

  const main = detailMainButton(page);
  expect((await main.boundingBox())!.height).toBeCloseTo(48, 0);
  await expect(main).toHaveCSS('font-weight', '600');
  // Round at the ends, as the main actions of the forms.
  await expect(main).toHaveCSS('border-top-left-radius', '9999px');
});

test('the details lead on to the brews, and a frozen bean is brewed with or thawed', async ({
  page,
}) => {
  await startWithBeans(page);
  await findBean(page, BEANS.alpha);
  await beanAction(page, BEANS.alpha, 'All details');
  await expect(detailName(page)).toHaveText(BEANS.alpha);
  const foot = details(page).getByRole('contentinfo').getByRole('button');
  await expect(foot).toHaveCount(2);
  await expect(foot.first()).toHaveAccessibleName('Buy again');
  await expect(foot.last()).toHaveAccessibleName('Brew');
  await expect(detailValue(page, 'Cost')).toHaveText(
    /12\.50.*\(.*50\.00.*\/kg\)/,
  );
  await expect(
    details(page).getByRole('button', { name: 'Share as image' }),
  ).toBeVisible();
  await details(page)
    .getByRole('button', { name: /^Brews of this bean, 2/ })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Brews', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await detailBarButton(page, 'Back').click();
  await dialogsClosed(page);

  await searchBeans(page, BEANS.frozen);
  await beanAction(page, BEANS.frozen, 'All details');
  await expect(foot.first()).toHaveAccessibleName('Brew');
  await expect(foot.last()).toHaveAccessibleName('Thaw');
  await expect(detailHead(page)).toContainText('frozen since');
});

test.describe('on the smallest phone at 200 % text', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('a long name and both actions are read whole', async ({ page }) => {
    const name = 'Äthiopien Yirgacheffe Aricha Naturaufbereitung Spätlese 2026';
    const data = createBeanDataSet({ now: BEAN_TEST_NOW });
    await page.clock.install({ time: BEAN_TEST_NOW });
    await seedDatabase(page, {
      ...data,
      BEANS: data.BEANS.map((bean) =>
        bean.name === BEANS.alpha ? { ...bean, name } : bean,
      ),
    });
    await page.goto('/');
    await openBeansTab(page);
    await searchBeans(page, 'Yirgacheffe');
    await beanAction(page, name, 'All details');
    await expect(detailName(page)).toHaveText(name);

    await expectNoClippedText(details(page));
    const foot = details(page).getByRole('contentinfo').getByRole('button');
    for (const key of await foot.all()) {
      await expect(key).toBeInViewport({ ratio: 1 });
    }
  });
});
