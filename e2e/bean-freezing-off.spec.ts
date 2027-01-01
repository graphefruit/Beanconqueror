import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  beanCard,
  beanCardHead,
  beanNames,
  searchBeans,
  showBeanSegment,
  startWithBeans,
} from './support/beans';

/**
 * Freezing can be switched off while beans still are in the freezer. The list keeps offering
 * and finding them, and they are brewed with straight away, as nothing is thawed then.
 */
test('frozen beans stay in the list with freezing switched off, and are brewed with', async ({
  page,
}) => {
  await startWithBeans(page, { settings: { freeze_coffee_beans: false } });
  await searchBeans(page, 'eta frost');
  await expect.poll(() => beanNames(page)).toEqual([BEANS.frozen]);
  await searchBeans(page, '');

  await showBeanSegment(page, 'Frozen');
  await beanCardHead(page, BEANS.frozen).click();
  const keys = beanCard(page, BEANS.frozen).getByRole('group', {
    name: `Actions for ${BEANS.frozen}`,
  });
  await expect(keys.getByRole('button', { name: 'Brew' })).toBeVisible();
  await expect(keys.getByRole('button', { name: 'Thaw' })).toHaveCount(0);
  await expect(beanCard(page, BEANS.frozen)).toContainText('Vakuumiert');

  await beanCardHead(page, BEANS.portion).click();
  await expect(
    beanCard(page, BEANS.portion).getByRole('button', {
      name: 'Brew, Portion 1, ZP1',
    }),
  ).toBeVisible();
});
