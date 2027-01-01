import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations, setDarkTheme } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  brewAction,
  doneButton,
  expectBrewFormOpen,
  openAddBrew,
  startBrew,
} from './support/brew-form';
import { brewCards } from './support/brew-list';
import { startWithFirstBrew, type FirstBrewData } from './support/first-brew';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton } from './support/toast';

/**
 * A brew is stored once, by hand or by itself. What the app has to say and to ask then stands over
 * the list behind its form, and the next brew waits for the answers.
 */
const KENYA = 'Kenya';
const GUJI = 'Guji';

const forms = (page: Page) => page.getByRole('dialog');
const save = (page: Page) =>
  page.getByRole('button', { name: 'Save', exact: true });
const newBrew = (page: Page) => page.getByRole('button', { name: 'New brew' });
/** The sheet that asks whether the bean goes to the archive, by all of its name. */
const question = (page: Page, bean: string, place = '') =>
  page.getByRole('dialog', {
    name: `Archive “${bean}”?${place}`,
    exact: true,
  });
const answer = (page: Page, name: 'Keep' | 'Archive') =>
  page.getByRole('button', { name, exact: true });

interface Bean {
  readonly name: string;
  readonly finished: boolean;
  readonly rating: number;
}

const inStock = async (page: Page) =>
  ((await readStoredValue<Bean[]>(page, 'BEANS')) ?? [])
    .filter(({ finished }) => !finished)
    .map(({ name }) => name);

async function expectNoFault(page: Page): Promise<void> {
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectNoAxeViolations(page);
  }
}

/**
 * A brew of 10 g and 8 g of two beans, which the next one takes over. It leaves 3 g and 4 g in
 * their bags.
 */
function twoBags(data: FirstBrewData): void {
  const [bean] = data.BEANS;
  const [brew] = data.BREWS;
  const [settings] = data.SETTINGS;
  const taken = settings.default_last_coffee_parameters;
  Object.assign(bean, { name: KENYA, weight: 23 });
  const config = { ...bean.config, uuid: 'guji' };
  data.BEANS.push({ ...bean, name: GUJI, weight: 20, config });
  Object.assign(brew, {
    bean_parts: [
      { bean: bean.config.uuid, grind_weight: 10 },
      { bean: config.uuid, grind_weight: 8 },
    ],
  });
  settings.manage_parameters.set_last_coffee_brew = true;
  Object.assign(taken, { bean_type: true, grind_weight: true });
  Object.assign(settings, { fast_brew_repeat: true });
}

test('is stored once for two taps, and the form gives way to the list', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openAddBrew(page);

  await save(page).dblclick();

  await expect(forms(page)).toHaveCount(0);
  await expect(toast(page, 'Brew saved')).toBeVisible();
  await expect(newBrew(page)).toBeFocused();
  await expect(brewCards(page)).toHaveCount(2);
  expect(await readStoredValue<object[]>(page, 'BREWS')).toHaveLength(2);

  // Its message would lie over the bar that starts the next one.
  await newBrew(page).click();
  await expectBrewFormOpen(page);
  await expect(toast(page, 'Brew saved')).toHaveCount(0);
});

test.describe('a brew that saves itself', () => {
  const start = async (page: Page, seconds: number) => {
    await startWithFirstBrew(page, new Date(), (data) => {
      twoBags(data);
      Object.assign(data.SETTINGS[0], {
        brew_save_automatic_active: true,
        brew_save_automatic_active_delay: seconds,
      });
    });
    await openAddBrew(page);
    await startBrew(page);
    await doneButton(page).click();
  };

  test('counts down to that, until somebody says "Not yet"', async ({
    page,
  }) => {
    await start(page, 90);
    const now = page.getByRole('button', { name: 'Save now' });
    await expect(now).toBeVisible();
    await expect(page.getByText(/^Saving brew in \d+\ss$/)).toBeVisible();
    await expectNoFault(page);

    await page
      .getByRole('button', { name: 'Not yet, keep the brew open' })
      .click();

    await expect(now).toHaveCount(0);
    await expect(save(page)).toBeVisible();
    await expect(page.getByText(/^Saving brew in/)).toHaveCount(0);
  });

  test('is in the list then, and asks nothing, as nobody may be there', async ({
    page,
  }) => {
    await start(page, 1);

    await expect(forms(page)).toHaveCount(0);
    await expect(toast(page, 'Brew saved')).toBeVisible();
    await expect(brewCards(page)).toHaveCount(2);
    await expect(question(page, KENYA, ', 1 of 2')).toHaveCount(0);
    expect(await inStock(page)).toEqual([KENYA, GUJI]);
  });
});

test.describe('the bags that a brew has emptied', () => {
  const WAYS: Readonly<Record<string, (page: Page) => Promise<void>>> = {
    'saved by hand': async (page) => {
      await openAddBrew(page);
      await save(page).click();
    },
    'repeated without its form': (page) => brewAction(page, 'Fast brew repeat'),
  };

  test.beforeEach(({ page }) => startWithFirstBrew(page, new Date(), twoBags));

  for (const [way, saveBrew] of Object.entries(WAYS)) {
    test(`are asked about one after the other, ${way}, and one message takes both back`, async ({
      page,
    }) => {
      await saveBrew(page);

      await expect(question(page, KENYA, ', 1 of 2')).toBeVisible();
      await expect(
        page.getByRole('heading', { name: `Archive “${KENYA}”?` }),
      ).toBeFocused();
      await expectNoFault(page);
      await answer(page, 'Archive').click();
      await expect(question(page, GUJI, ', 2 of 2')).toBeVisible();
      await answer(page, 'Archive').click();

      await expect(forms(page)).toHaveCount(0);
      expect(await inStock(page)).toEqual([]);
      await toastButton(
        page,
        `“${KENYA}” and “${GUJI}” archived`,
        'Undo',
      ).click();
      await expect.poll(() => inStock(page)).toEqual([KENYA, GUJI]);
    });
  }

  test('stay in stock where a sheet is wiped away, with the rating that was given', async ({
    page,
  }) => {
    await WAYS['saved by hand'](page);
    await expect(question(page, KENYA, ', 1 of 2')).toBeVisible();
    await page.getByRole('radio', { name: '4 of 5' }).click();

    await pressHardwareBack(page);
    await expect(question(page, GUJI, ', 2 of 2')).toBeVisible();
    await answer(page, 'Keep').click();

    await expect(forms(page)).toHaveCount(0);
    await expect(newBrew(page)).toBeFocused();
    expect(await inStock(page)).toEqual([KENYA, GUJI]);
    const beans = await readStoredValue<Bean[]>(page, 'BEANS');
    expect(beans?.map(({ rating }) => rating)).toEqual([4, 0]);
  });

  test('keep the next brew waiting until both are answered', async ({
    page,
  }) => {
    const form = page.getByRole('heading', { name: 'New brew' });
    await WAYS['saved by hand'](page);
    await expect(form).toHaveCount(0);

    // As a link or the widget does it, whatever lies over the button.
    await page
      .getByRole('button', { name: 'New brew', includeHidden: true })
      .last()
      .dispatchEvent('click');
    await expect(question(page, KENYA, ', 1 of 2')).toBeVisible();
    await answer(page, 'Keep').click();
    await expect(question(page, GUJI, ', 2 of 2')).toBeVisible();
    await expect(form).toHaveCount(0);
    await answer(page, 'Archive').click();

    await expectBrewFormOpen(page);
    await expect(form).toBeVisible();
  });
});
