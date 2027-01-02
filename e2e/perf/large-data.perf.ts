import { readFile } from 'node:fs/promises';

import { test as plainTest, type Page, type TestInfo } from '@playwright/test';
import { BlobReader, configure, TextWriter, ZipReader } from '@zip.js/zip.js';

import { expect, test } from '../fixtures';
import { buildBackupZip } from '../support/backup-zip';
import { beanAction, beanFilterButton } from '../support/beans';
import {
  BREW_FORM,
  brewList,
  brewSelect,
  expectBrewFormOpen,
  fillBrewField,
  openBrewSelect,
  tapAddBrew,
  uncovered,
} from '../support/brew-form';
import { brewCardHead, brewCardOf } from '../support/brew-list';
import { homeBrewCount } from '../support/dashboard';
import { completeFirstRun } from '../support/first-run';
import { importSheet } from '../support/import-sheet';
import { openFromProfile } from '../support/profile';
import { statisticScreen } from '../support/statistics';
import { readStoredValue } from '../support/stored-values';
import {
  isOpenBrew,
  NOTE_SEARCH_TERM,
  withBrewsLeftWithoutStandardMill,
  withBusyBean,
  type SyntheticDataSet,
  type SyntheticSettings,
} from '../support/synthetic-data';
import { VIRTUAL_LIST } from '../support/virtual-list';
import { BUDGETS, FIXED_DELAYS, type Budget, type PerfTier } from './budgets';
import {
  busyNote,
  CPU_THROTTLING,
  downloadAfterInput,
  installPerfObserver,
  markFileChange,
  measureMachineLoad,
  measureTap,
  report,
  scrollListBy,
  spinnerGoneAfterInput,
  throttleCpu,
  waitUntilSettled,
  watchSpinner,
  type TapTiming,
} from './perf';
import { dataSet, END_DATE, startWithData, tabBar } from './start';

/**
 * How the app copes with the data of long-time users: start, lists, search, statistics, export
 * and import with 7,000, 15,000 and 30,000 brews under CPU throttling. Every value is checked
 * against the budgets in `budgets.ts`; a test fails only after all of its values are reported.
 * `PERF_TIERS=50000` measures other numbers of brews, without budgets.
 */

const TIERS = (process.env.PERF_TIERS?.split(',').map(Number) ??
  Object.keys(BUDGETS).map(Number)) as PerfTier[];

/** The row of a page in the overview of the statistics. */
function statisticRow(page: Page, name: string) {
  return page
    .locator('statistic')
    .getByRole('button', { name: new RegExp(`^${name}\\b`) });
}

/**
 * Chooses "Custom" from the first day of the month of the first brew to today on a page of the
 * statistics, and closes the sheet; the tap on Close is the input that is measured.
 */
async function chooseWholeStock(
  page: Page,
  brews: readonly { config: { unix_timestamp: number } }[],
): Promise<void> {
  const first = new Date(
    Math.min(...brews.map((brew) => brew.config.unix_timestamp)) * 1000,
  );
  const month = first.toLocaleString('en-US', { month: 'long' });
  const shown = `${month} ${first.getFullYear()}`;
  await statisticScreen(page, 'page')
    .getByRole('button', { name: /^Period\b/ })
    .click();
  const sheet = statisticScreen(page, 'period sheet');
  await sheet.getByRole('radio', { name: /^Custom\b/ }).click();
  await sheet.getByRole('button', { name: /^From\b/ }).click();
  const visible = { visible: true };
  // The button over the calendar names the month it shows.
  const header = page
    .getByRole('button', { name: 'Show month and year selection' })
    .filter(visible);
  // About five years back, a month at a time. Ionic scrolls to the month before the one it has
  // settled on, so a tap during that scroll gets lost: each tap waits until the header changes.
  for (let step = 0; step < 80; step++) {
    const current = (await header.innerText()).trim();
    if (current === shown) {
      break;
    }
    await page
      .getByRole('button', { name: 'Previous month' })
      .filter(visible)
      .click();
    await expect(header).not.toHaveText(current);
  }
  await expect(header).toHaveText(shown);
  await page
    .getByRole('button', { name: new RegExp(`${month} 1\\b`) })
    .filter(visible)
    .click();
  await expect(
    sheet.getByRole('button', { name: /^From\b/ }),
  ).toHaveAccessibleName(
    new RegExp(
      `${first.toLocaleString('en-US', { month: 'short' })} 1, ${first.getFullYear()}`,
    ),
  );
  await sheet.getByRole('button', { name: 'Close' }).click();
}

/**
 * The data set of `tier` with other `settings`. Built per call, so the data of the other tests
 * stays as it is.
 */
function dataSetWithSettings(
  tier: PerfTier,
  settings: Partial<SyntheticSettings>,
) {
  const base = dataSet(tier).data;
  const data: SyntheticDataSet = {
    ...base,
    SETTINGS: [{ ...base.SETTINGS[0], ...settings }],
  };
  return { data, json: JSON.stringify(data) };
}

/** Brews of the bean that the deletion test removes. */
const BREWS_OF_DELETED_BEAN = 200;
const DELETED_BEAN_NAME = 'Bean with many brews';

/**
 * The data set of `tier` in which one available bean has `BREWS_OF_DELETED_BEAN` brews of only
 * this bean (`withBusyBean`). Built per call, so the data of the other tests stays as it is.
 */
function dataSetWithBusyBean(tier: PerfTier) {
  const base = dataSet(tier).data;
  const bean = base.BEANS.find((b) => !b.finished);
  if (!bean) {
    throw new Error('the data set has no available bean');
  }
  const data = withBusyBean(base, bean.config.uuid, BREWS_OF_DELETED_BEAN, {
    name: DELETED_BEAN_NAME,
  });
  return { data, json: JSON.stringify(data) };
}

/**
 * Screen heights the brew list test scrolls: fewer than the list of 7,000 brews has, so every
 * tier scrolls the same distance in a few seconds instead of up to two minutes to its end.
 */
const SCROLL_SCREENS = 300;

/** The export test waits for the download this long beyond the export budget. */
const EXPORT_TIMEOUT_RESERVE = 10_000;

const delays: Partial<Record<keyof Budget, number>> = FIXED_DELAYS;

/** Green beans of a home roaster with a large stock, a fifth of them archived. */
const GREEN_BEAN_COUNT = 500;
const ROASTING_MACHINE_COUNT = 5;

/**
 * `data` with the roasting section switched on, `GREEN_BEAN_COUNT` green beans on five roasting
 * machines, and every bean roasted from one of them: two roasts per green bean. The green beans
 * and machines are only in `stored`, as the synthetic data set has no type for them.
 */
function greenCoffeeStock(data: SyntheticDataSet) {
  const config = (kind: string, index: number) => ({
    ...data.SETTINGS[0].config,
    uuid: `${kind}-0000-4000-8000-${String(index).padStart(12, '0')}`,
  });
  const machines = Array.from({ length: ROASTING_MACHINE_COUNT }, (_, i) => ({
    name: `Roaster ${i + 1}`,
    note: '',
    finished: false,
    attachments: [],
    config: config('roaster', i),
  }));
  const greenBeans = Array.from({ length: GREEN_BEAN_COUNT }, (_, i) => ({
    name: `Green ${i + 1}`,
    note: '',
    date: data.BEANS[i % data.BEANS.length].buyDate,
    config: config('green', i),
    aromatics: '',
    weight: 5_000,
    finished: i % 5 === 4,
    cost: 60,
    attachments: [],
    cupping_points: '',
    decaffeinated: false,
    url: '',
    ean_article_number: '',
    rating: i % 6,
    bean_information: data.BEANS[i % data.BEANS.length].bean_information,
  }));
  const beans = data.BEANS.map((bean, i) => ({
    ...bean,
    bean_roast_information: {
      ...bean.bean_roast_information,
      bean_uuid: greenBeans[i % GREEN_BEAN_COUNT].config.uuid,
      roaster_machine: machines[i % ROASTING_MACHINE_COUNT].config.uuid,
      green_bean_weight: 280,
    },
  }));
  const roasted: SyntheticDataSet = { ...data, BEANS: beans };
  return {
    data: roasted,
    stored: {
      ...roasted,
      SETTINGS: [{ ...data.SETTINGS[0], show_roasting_section: true }],
      GREEN_BEANS: greenBeans,
      ROASTING_MACHINES: machines,
    },
  };
}

/** What the fields of the brew form are changed to: choices with more than 1,000 brews each. */
const CHANGED_TO = {
  Preparation: 'V60',
  Grinder: 'Conical hand grinder',
} as const;

/**
 * Changes a field of the open brew form and measures from the tap that takes `option` until its
 * chooser has left the page and the form has settled. The frames count until the page is quiet,
 * because the form may go on with the fields that follow the change.
 */
async function changeInForm(
  page: Page,
  field: string,
  option: string,
): Promise<TapTiming> {
  const select = brewSelect(page, field);
  await expect(select).not.toHaveAccessibleName(`${field}, ${option}`);
  const take = await openBrewSelect(page, field, option);
  const changed = await measureTap(
    page,
    () => take.click(),
    { selector: uncovered(BREW_FORM.fields) },
    'quiet',
  );
  await expect(select).toHaveAccessibleName(`${field}, ${option}`);
  return changed;
}

/** `sleep(50)` in `BrewAddComponent` after the spinner shows, before the brew is stored. */
const BREW_SAVE_DELAY = 50;

/** Compares a value with its budget, after taking off the app's fixed wait in that flow. */
function checkBudget(
  name: keyof Budget,
  value: number,
  budget: Budget,
  testInfo: TestInfo,
) {
  const delay = delays[name] ?? 0;
  if (delay > 0) {
    expect
      .soft(
        value,
        `${name} is shorter than the app's fixed wait (FIXED_DELAYS)`,
      )
      .toBeGreaterThanOrEqual(delay);
  }
  const without = delay > 0 ? ` without the fixed ${delay} ms` : '';
  expect
    .soft(
      value - delay,
      `${name}${without} (budget ${budget[name]} ms${busyNote(testInfo)})`,
    )
    .toBeLessThanOrEqual(budget[name]);
}

// No browser needed: checks the budgets themselves.
plainTest('no budget is below the one for fewer brews', () => {
  // The work grows with the number of brews.
  const budgets = Object.values(BUDGETS);
  for (let i = 1; i < budgets.length; i++) {
    for (const name of Object.keys(budgets[i]) as (keyof Budget)[]) {
      expect(budgets[i][name], name).toBeGreaterThanOrEqual(
        budgets[i - 1][name],
      );
    }
  }
});

/** A tap on the message, from which is measured, and its end, which a user waits for or swipes. */
async function endMessage(page: Page): Promise<void> {
  /* eslint-disable playwright/no-raw-locators -- the element itself is ended, as large as the screen */
  const message = page.locator('ion-toast');
  await message.locator('.toast-message').click();
  /* eslint-enable playwright/no-raw-locators */
  await message.evaluate((toast) =>
    (toast as HTMLElement & { dismiss(): Promise<boolean> }).dismiss(),
  );
}

for (const tier of TIERS) {
  test.describe(`${tier} brews`, () => {
    const budget: Budget | undefined = BUDGETS[tier];
    // The budgets are set for 4x throttling; other values only produce measurements.
    const checkBudgets = CPU_THROTTLING === 4 && budget !== undefined;

    test('start until the home screen is interactive', async ({
      page,
    }, testInfo) => {
      const { start } = await startWithData(page, tier, testInfo);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'start', { ...start });
      if (checkBudgets) {
        checkBudget('startVisible', start.visible, budget, testInfo);
        checkBudget('startInteractive', start.settled, budget, testInfo);
      }
    });

    // UPDATE_19 points every brew at the grinder Standard: the most it can have to do.
    test('start that points all brews at the grinder Standard', async ({
      page,
    }, testInfo) => {
      const data = withBrewsLeftWithoutStandardMill(dataSet(tier).data);
      const { start } = await startWithData(page, tier, testInfo, {
        data,
        json: JSON.stringify(data),
      });
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'start-standard-grinder', { ...start });
      // Reading all brews takes longer than a poll may; the version entry is small.
      await expect
        .poll(async () =>
          (
            await readStoredValue<typeof data.VERSION>(page, 'VERSION')
          )?.[0].updatedDataVersions.includes('UPDATE_19'),
        )
        .toBe(true);
      const brews = await readStoredValue<{ mill: string }[]>(page, 'BREWS');
      expect(brews?.length).toBe(data.BREWS.length);
      expect(brews?.every((b) => b.mill === data.MILL[0].config.uuid)).toBe(
        true,
      );
      if (checkBudgets) {
        checkBudget('startVisible', start.visible, budget, testInfo);
        checkBudget('startInteractive', start.settled, budget, testInfo);
      }
    });

    test(`brew list opens and scrolls ${SCROLL_SCREENS} screens`, async ({
      page,
    }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);
      const open = data.BREWS.filter((b) => isOpenBrew(data, b));
      const newest = open[open.length - 1];

      await tabBar(page).getByRole('tab', { name: 'Brews' }).click();
      // The newest current brew is the first card of the one list.
      const first = `${VIRTUAL_LIST} app-brew-card[data-brew="${newest.config.uuid}"]`;
      const list = await waitUntilSettled(page, { selector: first }, 'input');
      const scroll = await scrollListBy(page, first, SCROLL_SCREENS);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'brew list', {
        open: list.settled,
        openLongestTask: list.longestTask,
        ...Object.fromEntries(
          Object.entries(scroll).map(([key, value]) => [
            `scroll${key[0].toUpperCase()}${key.slice(1)}`,
            value,
          ]),
        ),
      });
      if (checkBudgets) {
        checkBudget('brewListOpen', list.settled, budget, testInfo);
        checkBudget('brewListScroll', scroll.perScreen, budget, testInfo);
        checkBudget(
          'brewListScrollLongestFrame',
          scroll.longestFrame,
          budget,
          testInfo,
        );
      }
    });

    test('search in the brew list', async ({ page }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);
      const open = data.BREWS.filter((b) => isOpenBrew(data, b));
      const matches = open.filter((b) =>
        b.note.toLowerCase().includes(NOTE_SEARCH_TERM),
      );

      await tabBar(page).getByRole('tab', { name: 'Brews' }).click();
      await expect(brewList(page).getByRole('listitem').first()).toBeVisible();
      const searchField = brewList(page).getByRole('searchbox');
      // The budget starts after the field's debounce, so FIXED_DELAYS has to match it.
      expect(
        await searchField.evaluate(
          (field) =>
            (field.closest('ion-searchbar') as { debounce?: number } | null)
              ?.debounce ?? 0,
        ),
      ).toBe(FIXED_DELAYS.search);
      await searchField.fill(NOTE_SEARCH_TERM);
      // The line below the search shows up with the hits; before, nothing narrowed the list.
      const search = await waitUntilSettled(
        page,
        { selector: 'brew app-active-chips' },
        'input',
      );
      // The archived hits count too where the settings show the archive.
      const hits = [
        matches,
        data.BREWS.filter((b) =>
          b.note.toLowerCase().includes(NOTE_SEARCH_TERM),
        ),
      ]
        .map((list) => list.length.toLocaleString('en-US'))
        .join('|');
      await expect(
        brewList(page).getByText(new RegExp(`^(${hits}) of `)),
      ).toBeVisible();
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'search', {
        ...search,
        work: search.settled - FIXED_DELAYS.search,
      });

      // Cleared, the list shows all current brews again from the top: the newest one without the
      // term was not among the hits.
      const plain = [...open]
        .reverse()
        .find((b) => !b.note.toLowerCase().includes(NOTE_SEARCH_TERM));
      await searchField.fill('');
      const clear = await waitUntilSettled(
        page,
        {
          selector: `${VIRTUAL_LIST} app-brew-card[data-brew="${plain?.config.uuid}"]`,
        },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'search clear', {
        ...clear,
        work: clear.settled - FIXED_DELAYS.searchClear,
      });
      if (checkBudgets) {
        checkBudget('search', search.settled, budget, testInfo);
        checkBudget('searchClear', clear.settled, budget, testInfo);
      }
    });

    // The first form after the start also reads the beans, methods and grinders for its first
    // choice; the longest frame is how long the tap stays unanswered.
    test('brew form opens', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      const form = await measureTap(page, () => tapAddBrew(page), {
        selector: BREW_FORM.fields,
      });
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'brew form open', { ...form });
      if (checkBudgets) {
        checkBudget('brewFormOpen', form.settled, budget, testInfo);
        checkBudget(
          'brewFormOpenLongestFrame',
          form.longestFrame,
          budget,
          testInfo,
        );
      }
    });

    // The form starts with the values of the last brew and may look through all brews for those of
    // the new choice. One form per field: another preparation can bring its grinder along. No
    // budgets yet (budgets.ts).
    for (const [field, option] of Object.entries(CHANGED_TO)) {
      test(`changing the ${field.toLowerCase()} in the open brew form`, async ({
        page,
      }, testInfo) => {
        await startWithData(
          page,
          tier,
          testInfo,
          dataSetWithSettings(tier, {
            manage_parameters: { set_last_coffee_brew: true },
          }),
        );
        await tapAddBrew(page);
        await waitUntilSettled(page, { selector: BREW_FORM.fields }, 'input');
        // The grinder of the last brew; without its values the form starts with another one.
        await expect(brewSelect(page, 'Grinder')).toHaveAccessibleName(
          'Grinder, Flat burr grinder',
        );
        const changed = await changeInForm(page, field, option);
        await measureMachineLoad(testInfo, 'after');
        report(testInfo, tier, `${field.toLowerCase()} change`, { ...changed });
      });
    }

    // Saving writes the brew collection, and adding checks whether the bean's package is used
    // up, over all brews. No budget yet: it is set from the first runs on an idle machine.
    test('saving a new brew', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      await tabBar(page).getByRole('tab', { name: 'Brews' }).click();
      // The floating button of the Brews page: while the tab change still runs, the one of Home
      // is the visible one, and it is hidden a moment later.
      await brewList(page).getByRole('button', { name: 'New brew' }).click();
      await expectBrewFormOpen(page);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      // From the tap until the toast says so and the main thread is quiet.
      const saved = await waitUntilSettled(
        page,
        { selector: 'ion-toast' },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'brew save', {
        ...saved,
        work: saved.settled - BREW_SAVE_DELAY,
      });
      expect((await readStoredValue<unknown[]>(page, 'BREWS'))?.length).toBe(
        tier + 1,
      );
    });

    test('saving an edited brew', async ({ page }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);
      const open = data.BREWS.filter((b) => isOpenBrew(data, b));
      const newest = open[open.length - 1];

      await tabBar(page).getByRole('tab', { name: 'Brews' }).click();
      const card = brewCardOf(page, newest.config.uuid);
      await brewCardHead(card).click();
      await card.getByRole('button', { name: 'Edit', exact: true }).click();
      const grams = Math.round(newest.grind_weight) + 1;
      await fillBrewField(page, /^Dose/, String(grams));
      await page.getByRole('button', { name: 'Save' }).click();
      const saved = await waitUntilSettled(
        page,
        { selector: 'ion-toast' },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'brew edit', { ...saved });
      const brews = await readStoredValue<
        { config: { uuid: string }; grind_weight: number }[]
      >(page, 'BREWS');
      expect(
        brews?.find((b) => b.config.uuid === newest.config.uuid)?.grind_weight,
      ).toBe(grams);
    });

    test('bean list opens', async ({ page }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);
      const available = data.BEANS.filter((b) => !b.finished).length;

      await tabBar(page).getByRole('tab', { name: 'Beans' }).click();
      const beans = await waitUntilSettled(
        page,
        { selector: `${VIRTUAL_LIST} app-bean-card` },
        'input',
      );
      expect(available).toBeGreaterThan(0);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'bean list', { ...beans });
      if (checkBudgets) {
        checkBudget('beanListOpen', beans.settled, budget, testInfo);
      }
    });

    test('bean filter sheet opens', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      await tabBar(page).getByRole('tab', { name: 'Beans' }).click();
      await waitUntilSettled(
        page,
        { selector: `${VIRTUAL_LIST} app-bean-card` },
        'input',
      );

      const sheet = await measureTap(
        page,
        () => beanFilterButton(page).click(),
        { selector: 'app-filter-sheet h1.title', text: 'Sort and filter' },
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'bean filter sheet', { ...sheet });
      if (checkBudgets) {
        checkBudget('beanFilterOpen', sheet.settled, budget, testInfo);
        checkBudget(
          'beanFilterOpenLongestFrame',
          sheet.longestFrame,
          budget,
          testInfo,
        );
      }
    });

    test('bean list opens sorted by last use', async ({ page }, testInfo) => {
      const { data } = await startWithData(
        page,
        tier,
        testInfo,
        dataSetWithSettings(tier, {
          bean_sort: {
            OPEN: { sort_after: 'RECENTLY_USED', sort_order: 'DESCENDING' },
            ARCHIVED: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
            FROZEN: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
          },
        }),
      );
      const lastUse = new Map<string, number>();
      for (const brew of data.BREWS) {
        lastUse.set(
          brew.bean,
          Math.max(lastUse.get(brew.bean) ?? 0, brew.config.unix_timestamp),
        );
      }
      const byLastUse = data.BEANS.filter((b) => !b.finished)
        .map((b) => ({ uuid: b.config.uuid, at: lastUse.get(b.config.uuid) }))
        .sort((a, b) => (b.at ?? -1) - (a.at ?? -1));
      // Otherwise the first card depends on the order of beans used at the same time.
      expect(byLastUse[0].at).toBeGreaterThan(byLastUse[1].at ?? -1);

      await tabBar(page).getByRole('tab', { name: 'Beans' }).click();
      const beans = await waitUntilSettled(
        page,
        { selector: `${VIRTUAL_LIST} app-bean-card` },
        'input',
      );
      await expect(
        page.locator(`${VIRTUAL_LIST} app-bean-card`).first(),
      ).toHaveAttribute('data-bean', byLastUse[0].uuid);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'bean list by last use', { ...beans });
      if (checkBudgets) {
        checkBudget('beanListOpenByLastUse', beans.settled, budget, testInfo);
      }
    });

    test('green coffee list opens with a large stock', async ({
      page,
    }, testInfo) => {
      const base = dataSet(tier).data;
      const stock = greenCoffeeStock(base);
      const { data } = await startWithData(page, tier, testInfo, {
        data: stock.data,
        json: JSON.stringify(stock.stored),
      });
      expect(data.BEANS.every((b) => b.bean_roast_information.bean_uuid)).toBe(
        true,
      );

      await tabBar(page).getByRole('tab', { name: 'Profile' }).click();
      await page.getByRole('button', { name: /^Green beans/ }).click();
      const greenBeans = await waitUntilSettled(
        page,
        { selector: `${VIRTUAL_LIST} app-green-bean-card` },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'green coffee list', {
        greenBeans: stock.stored.GREEN_BEANS.length,
        roasts: data.BEANS.length,
        ...greenBeans,
      });
      if (checkBudgets) {
        checkBudget('greenBeanListOpen', greenBeans.settled, budget, testInfo);
      }
    });

    test('deleting a bean with 200 brews', async ({ page }, testInfo) => {
      const { data } = await startWithData(
        page,
        tier,
        testInfo,
        dataSetWithBusyBean(tier),
      );
      const available = data.BEANS.filter((b) => !b.finished).length;

      await tabBar(page).getByRole('tab', { name: 'Beans' }).click();
      // The list only renders the cards near the screen; the search brings the bean to the top.
      const searchField = page.getByRole('searchbox').filter({ visible: true });
      await searchField.fill(DELETED_BEAN_NAME);
      await searchField.blur();
      const card = page.locator('app-bean-card').filter({ visible: true });
      await expect(card).toHaveCount(1);
      await beanAction(page, DELETED_BEAN_NAME, 'Delete');
      // The delete sheet; in the browser the backup before the deletion is skipped.
      await page
        .getByRole('button', {
          name: `Delete bean and ${BREWS_OF_DELETED_BEAN} brews`,
        })
        .click();
      // From the answer until the list has lost the bean and the main thread is quiet: the line
      // below the search counts no hit any more.
      const deleted = await waitUntilSettled(
        page,
        { selector: 'beans app-active-chips', text: '0 of ' },
        'input',
      );
      await expect(card).toHaveCount(0);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'bean delete', { ...deleted });
      if (checkBudgets) {
        checkBudget('beanDeleteWithBrews', deleted.settled, budget, testInfo);
      }

      // Bean and brews are gone after a restart as well.
      await page.goto('/');
      await expect(
        homeBrewCount(page, tier - BREWS_OF_DELETED_BEAN),
      ).toBeVisible({ timeout: 120_000 });
    });

    test('deleting the grinder with the most brews', async ({
      page,
    }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);
      const brewsOf = (uuid: string) =>
        data.BREWS.filter((b) => b.mill === uuid).length;
      const mill = data.MILL.filter((m) => !m.finished).reduce((most, m) =>
        brewsOf(m.config.uuid) > brewsOf(most.config.uuid) ? m : most,
      );
      const brews = brewsOf(mill.config.uuid);

      await tabBar(page).getByRole('tab', { name: 'Profile' }).click();
      await page.getByRole('button', { name: /^Grinders/ }).click();
      const card = page.getByRole('listitem').filter({ hasText: mill.name });
      await card.getByRole('button', { expanded: false }).first().click();
      await card.getByRole('button', { name: /^More actions for / }).click();
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      await page
        .getByRole('button', { name: `Delete grinder and ${brews} brews` })
        .click();
      await expect(card).toHaveCount(0);
      // Undo is offered first; once the message has gone the deletion begins. From then until the spinner
      // over the deletion is gone.
      await watchSpinner(page);
      await endMessage(page);
      const deleted = await spinnerGoneAfterInput(page);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'grinder delete', {
        deletedBrews: brews,
        ...deleted,
      });
      if (checkBudgets) {
        checkBudget('millDeleteWithBrews', deleted.settled, budget, testInfo);
      }

      // Grinder and brews are gone after a restart as well.
      await page.goto('/');
      await expect(homeBrewCount(page, tier - brews)).toBeVisible({
        timeout: 120_000,
      });
    });

    test('deleting the water with the most brews', async ({
      page,
    }, testInfo) => {
      const { data } = await startWithData(
        page,
        tier,
        testInfo,
        // The profile lists the waters only when they are switched on.
        dataSetWithSettings(tier, { show_water_section: true }),
      );
      const brewsOf = (uuid: string) =>
        data.BREWS.filter((b) => b.water === uuid).length;
      const water = data.WATER.filter((w) => !w.finished).reduce((most, w) =>
        brewsOf(w.config.uuid) > brewsOf(most.config.uuid) ? w : most,
      );
      const brews = brewsOf(water.config.uuid);
      expect(brews).toBeGreaterThan(tier / 10);

      await tabBar(page).getByRole('tab', { name: 'Profile' }).click();
      await page.getByRole('button', { name: /^Water/ }).click();
      const card = page.getByRole('listitem').filter({ hasText: water.name });
      await card.getByRole('button', { expanded: false }).first().click();
      await card.getByRole('button', { name: /^More actions for / }).click();
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      await page.getByRole('button', { name: 'Delete anyway' }).click();
      await expect(card).toHaveCount(0);
      // Undo is offered first; once the message has gone the deletion begins. From then until the spinner
      // over the deletion is gone.
      await watchSpinner(page);
      await endMessage(page);
      const deleted = await spinnerGoneAfterInput(page);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'water delete', {
        changedBrews: brews,
        ...deleted,
      });
      if (checkBudgets) {
        checkBudget('waterDeleteWithBrews', deleted.settled, budget, testInfo);
      }

      // After a restart all brews are still there and the water is gone.
      await page.goto('/');
      await expect(homeBrewCount(page, tier)).toBeVisible({
        timeout: 120_000,
      });
      const waters = await readStoredValue<{ config: { uuid: string } }[]>(
        page,
        'WATER',
      );
      expect(waters?.map((w) => w.config.uuid)).not.toContain(
        water.config.uuid,
      );
      expect(waters).toHaveLength(data.WATER.length - 1);
    });

    test('statistics open and draw the brew charts', async ({
      page,
    }, testInfo) => {
      const { data } = await startWithData(page, tier, testInfo);

      await tabBar(page).getByRole('tab', { name: 'Profile' }).click();
      await page.getByRole('button', { name: /^Statistics/ }).click();
      // The overview counts the brews of all time beside the page Brews.
      const general = await waitUntilSettled(
        page,
        {
          selector: 'statistic ion-list.pages ion-label',
          text: tier.toLocaleString('en-US'),
        },
        'input',
      );
      await statisticRow(page, 'Brews').click();
      const charts = await waitUntilSettled(
        page,
        { selector: 'statistic-section app-statistic-card .columns' },
        'input',
      );
      // "Custom" over the whole stock: every day with brews as a column, the
      // table by month.
      await chooseWholeStock(page, data.BREWS);
      const customCharts = await waitUntilSettled(
        page,
        { selector: 'statistic-section app-statistic-card .columns' },
        'input',
      );
      await page
        .getByRole('button', { name: 'Brews per day as a table' })
        .click();
      const dayTable = await waitUntilSettled(
        page,
        { selector: 'statistic-section table', text: 'Mean per day' },
        'input',
      );
      await page
        .getByRole('button', { name: 'Back to Statistics' })
        .filter({ visible: true })
        .click();
      await statisticRow(page, 'Beans').click();
      const beanCharts = await waitUntilSettled(
        page,
        { selector: 'statistic-section app-statistic-card .bars' },
        'input',
      );
      await page.getByRole('radio', { name: 'In stock' }).click();
      const activeCharts = await waitUntilSettled(
        page,
        { selector: 'statistic-section .stock-value' },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'statistics', {
        open: general.settled,
        openLongestTask: general.longestTask,
        brewCharts: charts.settled,
        brewChartsLongestTask: charts.longestTask,
        brewChartsCustom: customCharts.settled,
        dayTable: dayTable.settled,
        beanCharts: beanCharts.settled,
        beanChartsActive: activeCharts.settled,
      });
      if (checkBudgets) {
        checkBudget('statisticsOpen', general.settled, budget, testInfo);
        checkBudget('statisticsBrewCharts', charts.settled, budget, testInfo);
        checkBudget(
          'statisticsBrewCharts',
          customCharts.settled,
          budget,
          testInfo,
        );
        checkBudget('statisticsDayTable', dayTable.settled, budget, testInfo);
        checkBudget(
          'statisticsBeanCharts',
          beanCharts.settled,
          budget,
          testInfo,
        );
        checkBudget(
          'statisticsBeanCharts',
          activeCharts.settled,
          budget,
          testInfo,
        );
      }
    });

    test('export builds the backup ZIP', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      await openFromProfile(page, 'Data & backup');

      const exportButton = page.getByRole('button', { name: /^Export now/ });
      await expect(exportButton).toBeVisible();
      // A missing or slow download fails within seconds of its budget, not after minutes.
      const [download] = await Promise.all([
        page.waitForEvent('download', {
          timeout: (budget?.export ?? 300_000) + EXPORT_TIMEOUT_RESERVE,
        }),
        exportButton.click(),
      ]);
      // From the tap on Export until the app hands the ZIP to the browser.
      const duration = await downloadAfterInput(page);
      const path = await download.path();
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'export', {
        duration,
        work: duration - FIXED_DELAYS.export,
      });
      if (checkBudgets) {
        checkBudget('export', duration, budget, testInfo);
      }

      // The ZIP holds every brew: the first chunk in the main file, the rest in chunk files.
      configure({ useWebWorkers: false });
      const reader = new ZipReader(
        new BlobReader(new Blob([await readFile(path)])),
      );
      let brews = 0;
      for (const entry of await reader.getEntries()) {
        if (entry.directory) {
          continue;
        }
        if (entry.filename === 'Beanconqueror.json') {
          brews += JSON.parse(await entry.getData(new TextWriter())).BREWS
            .length;
        } else if (/^Beanconqueror_Brews_\d+\.json$/.test(entry.filename)) {
          brews += JSON.parse(await entry.getData(new TextWriter())).length;
        }
      }
      await reader.close();
      expect(brews).toBe(tier);
    });

    test('import of a backup ZIP', async ({ page }, testInfo) => {
      const zip = await buildBackupZip(dataSet(tier).data, END_DATE);
      await measureMachineLoad(testInfo, 'before');
      await installPerfObserver(page);
      await page.goto('/');
      await completeFirstRun(page);
      await throttleCpu(page);
      await openFromProfile(page, 'Data & backup');

      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: /^Import from file/ }).click(),
      ]);
      await markFileChange(chooser, 'import');
      await chooser.setFiles({
        name: 'Beanconqueror.zip',
        mimeType: 'application/zip',
        buffer: zip,
      });
      // The app reads the file, asks in a sheet whether to replace all data, and then imports.
      // The time of the person answering is left out: from the file until the question is on
      // screen, plus from the answer until the success message is on screen.
      const read = await waitUntilSettled(
        page,
        { selector: 'app-import-sheet', text: 'Replace all data?' },
        { mark: 'import' },
      );
      const sheet = importSheet(page);
      await sheet.getByRole('button', { name: 'Back up and replace' }).click();
      const written = await waitUntilSettled(
        page,
        { selector: 'app-import-sheet', text: 'Import successful' },
        'input',
      );
      const imported = {
        visible: read.visible + written.visible,
        settled: read.visible + written.settled,
        longTasksTotal: read.longTasksTotal + written.longTasksTotal,
        longestTask: Math.max(read.longestTask, written.longestTask),
      };
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'import', {
        ...imported,
        zipKiB: Math.round(zip.length / 1024),
      });
      if (checkBudgets) {
        checkBudget('import', imported.visible, budget, testInfo);
      }

      await sheet.getByRole('button', { name: 'Done', exact: true }).click();
      // The imported brews are there after a restart.
      await page.goto('/');
      await expect(homeBrewCount(page, tier)).toBeVisible({
        timeout: 120_000,
      });
    });
  });
}
