import { expect, test } from './fixtures';
import { axe, settle } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  machineDataSet,
  machineState,
  standInMachines,
} from './support/machine-pages';
import {
  preparationCard,
  preparationCardHead,
  startWithPreparations,
} from './support/preparations';

/** The pages of a machine beside the list of the methods, which stays. */

test('a machine and its schedule and profiles stand beside the list', async ({
  page,
}) => {
  const viewport = page.viewportSize();
  test.skip(
    !viewport || viewport.width < viewport.height,
    'Upright, there is one column',
  );
  const log = await standInMachines(page);
  const { data } = machineDataSet('SANREMO_YOU', {
    params: { firmware: 'custom' },
  });
  await startWithPreparations(page, data);
  await preparationCardHead(page, 'At home').click();
  await page.getByRole('button', { name: /^Set up machine/ }).click();

  const column = page.getByRole('region', { name: 'Set up machine' });
  await expect(column).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Set up machine' }),
  ).toBeFocused();
  await expect(machineState(page)).toHaveText('on');
  await expect(preparationCard(page, 'At home')).toBeVisible();
  await settle(page);
  // Each column has the header and the content of Ionic, which are landmarks of a page.
  const results = await axe(page)
    .include('app-machine-column')
    .disableRules([
      'landmark-banner-is-top-level',
      'landmark-main-is-top-level',
      'landmark-no-duplicate-banner',
      'landmark-no-duplicate-main',
    ])
    .analyze();
  expect(results.violations.map(({ id, nodes }) => [id, nodes])).toEqual([]);

  const schedule = column.getByRole('button', { name: /^Schedule/ });
  await expect(schedule).toContainText('2 time windows');
  await schedule.click();
  await expect(page.getByText('Mo–Fr · 06:45–09:00')).toBeVisible();
  await expect(preparationCard(page, 'At home')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Sanremo YOU' }).click();
  await expect(schedule).toBeFocused();

  await column.getByRole('button', { name: /^Profiles/ }).click();
  await page.getByRole('button', { name: /^Lever/ }).click();
  await page.getByRole('button', { name: /^Londinium Medium/ }).click();
  await expect(page.getByRole('button', { name: 'Save as own' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Profiles' }).click();
  await expect(
    page.getByRole('heading', { name: 'Profiles' }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to Sanremo YOU' }).click();

  await page.getByRole('button', { name: 'Back to At home' }).click();
  await expect(page.getByRole('region', { name: 'At home' })).toBeVisible();
  expect(log.commands()).toEqual([]);
});

test('the back key of Android leads up in the column before it leaves the list', async ({
  page,
}) => {
  const viewport = page.viewportSize();
  test.skip(
    !viewport || viewport.width < viewport.height,
    'Upright, there is one column',
  );
  const log = await standInMachines(page);
  const { data } = machineDataSet('SANREMO_YOU', { second: 'At work' });
  await startWithPreparations(page, data);
  const setUp = page.getByRole('button', { name: /^Set up machine/ });
  const backTo = (name: string) =>
    page.getByRole('button', { name: `Back to ${name}` });
  await preparationCardHead(page, 'At home').click();
  await setUp.click();
  await expect(backTo('At home')).toBeVisible();

  // Another card takes the place of the machine, whose page is then that of this method.
  await preparationCardHead(page, 'At work').click();
  await setUp.click();
  await expect(backTo('At work')).toBeVisible();
  await expect(page.getByText('second.test')).toBeVisible();

  await page.getByRole('button', { name: /^Schedule/ }).click();
  await expect(backTo('Sanremo YOU')).toBeVisible();
  await pressHardwareBack(page);
  await expect(backTo('At work')).toBeVisible();
  await pressHardwareBack(page);
  await expect(page.getByRole('region', { name: 'At work' })).toBeVisible();
  await expect(page).toHaveURL(/\/preparations$/);
  await pressHardwareBack(page);
  await expect(page).toHaveURL(/\/home\/profile$/);
  expect(log.commands()).toEqual([]);
});
