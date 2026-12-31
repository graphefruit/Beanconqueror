import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  baristaTabs,
  connectMachine,
  createShotDataSet,
  machineShot,
  openBaristaMode,
  openShotMenu,
  shotCard,
  shotCards,
  shotList,
  shotTimes,
  shotUuid,
  showBaristaTab,
  startWithShots,
  statisticsPage,
  statisticValues,
  storedShots,
} from './support/baristamode';
import { beanCardValue, dialogsClosed } from './support/beans';
import { localDateTime } from './support/local-time';

/**
 * Characterization of the barista mode as it works today, before it moves to a store: the
 * machine's screen with and without the Sanremo YOU, the list of shots with its cards and menu,
 * deleting a shot and the statistics with their time windows.
 */

/** The times of the shots as their cards show them, newest first. */
const TIMES = {
  latest: localDateTime('2026-03-12T08:40:00+01:00'),
  today: localDateTime('2026-03-12T08:10:00+01:00'),
  week: localDateTime('2026-03-10T17:00:00+01:00'),
  month: localDateTime('2026-03-03T09:00:00+01:00'),
  december: localDateTime('2025-12-20T10:00:00+01:00'),
  manual: localDateTime('2025-06-15T10:00:00+02:00'),
};

async function expectTabs(tabList: Locator, names: string[]): Promise<void> {
  const tabs = tabList.getByRole('tab');
  await expect(tabs).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(name);
  }
}

/** The headings of a page of the barista mode, without those of the hidden pages. */
async function headings(scope: Locator): Promise<[number, string][]> {
  return scope
    .getByRole('heading')
    .evaluateAll((elements) =>
      elements.map((element) => [
        Number(element.getAttribute('aria-level') ?? element.tagName.slice(1)),
        (element.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ]),
    );
}

test.describe('the machine screen', () => {
  test('connects to the Sanremo YOU and shows both connections', async ({
    page,
  }) => {
    await connectMachine(page);
    await startWithShots(page);
    await openBaristaMode(page);

    await expect(
      page.getByRole('button', { name: 'Device connection: Connected' }),
    ).toBeVisible();
    // The web build has no Bluetooth and counts the scale as connected.
    await expect(
      page.getByRole('img', { name: 'Bluetooth scale: Connected' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Connect scale' }),
    ).toHaveCount(0);
    await expect(page.getByText('Reconnect needed')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Brew options' }),
    ).toBeVisible();
    await expectTabs(baristaTabs(page), ['Baristamode', 'Brews', 'Statistics']);
    await expect(
      baristaTabs(page).getByRole('tab', { name: 'Baristamode' }),
    ).toHaveAttribute('aria-selected', 'true');
  });

  test('shows when the connection is lost and when it is back', async ({
    page,
  }) => {
    const machine = await connectMachine(page);
    await startWithShots(page);
    await openBaristaMode(page);
    await expect(
      page.getByRole('button', { name: 'Device connection: Connected' }),
    ).toBeVisible();

    // The app tries again by itself for about ten seconds before it gives up and asks.
    await machine.drop();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText(
      'Sadly the connection to the Sanremo YOU has been lost',
      { timeout: 20_000 },
    );
    await question.getByRole('button', { name: 'No' }).click();
    await dialogsClosed(page);
    await expect(
      page.getByRole('button', { name: 'Device connection: Disconnected' }),
    ).toBeVisible();
    await expect(page.getByText('Reconnect needed')).toBeVisible();

    machine.accept();
    await page.getByRole('button', { name: 'Reconnect', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Device connection: Connected' }),
    ).toBeVisible();
    await expect(page.getByText('Reconnect needed')).toHaveCount(0);
  });

  test.describe('a shot', () => {
    // A browser has no folder for the graph, which the app logs and says.
    test.use({
      allowedConsoleErrors: [/flow profile of the shot not written/],
    });

    test('pulled at the machine is recorded and listed', async ({ page }) => {
      const machine = await connectMachine(page);
      const data = createShotDataSet([]);
      Object.assign(data.SETTINGS[0], {
        bluetooth_scale_espresso_stop_on_no_weight_change: true,
      });
      await startWithShots(page, data);
      await openBaristaMode(page);
      await expect(
        page.getByRole('button', { name: 'Device connection: Connected' }),
      ).toBeVisible();

      // Not a whole number of seconds, where the last one may count or not.
      await machine.play(machineShot(1, 8.5));

      const message = page.getByRole('alertdialog');
      await expect(message).toContainText(
        'The shot was saved, but its graph could not be saved.',
      );
      await message.getByRole('button', { name: 'OK' }).click();
      await dialogsClosed(page);
      const shots = await storedShots(page);
      // The browser makes the weight up, so only what the machine tells is known.
      expect(
        shots.map((shot) => [shot.pressure_profile, shot.water_volume_intake]),
      ).toEqual([['P1', 17]]);
      // A slow computer sends the last status late.
      expect(shots[0].brew_time).toBeGreaterThanOrEqual(8);
      expect(shots[0].brew_time).toBeLessThanOrEqual(10);

      await baristaTabs(page).getByRole('tab', { name: 'Brews' }).click();
      await expect(shotCards(page)).toHaveCount(1);
      await expect(beanCardValue(shotCards(page), 'Brew profile')).toHaveText(
        'P1',
      );
    });
  });

  test.describe('without the machine', () => {
    // The app logs the failed connection check, as on a device without the machine nearby.
    test.use({
      allowedConsoleErrors: [
        /ERR_CONNECTION_REFUSED|sanremo\.test|deviceConnected/,
      ],
    });

    test('says so and offers to reconnect', async ({ page }) => {
      await page.route('http://sanremo.test/**', (route) =>
        route.abort('connectionrefused'),
      );
      await startWithShots(page);
      await openBaristaMode(page);

      const message = page.getByRole('alertdialog');
      await expect(message).toContainText(
        'The connection to the Sanremo YOU machine could not be established.',
      );
      await message.getByRole('button', { name: 'OK' }).click();
      await dialogsClosed(page);

      await expect(
        page.getByRole('button', { name: 'Device connection: Disconnected' }),
      ).toBeVisible();
      await expect(page.getByText('Reconnect needed')).toBeVisible();
      await expect(
        page.getByText(
          'Sadly the connection to the Sanremo YOU has been lost, please reconnect with the button.',
        ),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Reconnect', exact: true }),
      ).toBeVisible();
    });

    test('connects with the button once the machine is back', async ({
      page,
    }) => {
      await page.route('http://sanremo.test/**', (route) =>
        route.abort('connectionrefused'),
      );
      await startWithShots(page);
      await openBaristaMode(page);
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'OK' })
        .click();
      await dialogsClosed(page);

      await connectMachine(page);
      await page
        .getByRole('button', { name: 'Reconnect', exact: true })
        .click();

      await expect(
        page.getByRole('button', { name: 'Device connection: Connected' }),
      ).toBeVisible();
      await expect(page.getByText('Reconnect needed')).toHaveCount(0);
    });
  });
});

test.describe('the shot list', () => {
  /** Label and value of every field a card shows. */
  async function cardValues(page: Page, when: string) {
    const card = shotCard(page, when);
    const labels = (
      await card.locator('ion-label.card-headline').allInnerTexts()
    ).map((label) => label.trim());
    return Promise.all(
      labels.map(async (label) => [
        label,
        (await beanCardValue(card, label).innerText()).trim(),
      ]),
    );
  }

  test('lists the shots newest first with their values', async ({ page }) => {
    await startWithShots(page);
    await showBaristaTab(page, 'brews');

    await expect(shotCard(page, TIMES.latest)).toBeVisible();
    expect(await shotTimes(page)).toEqual(Object.values(TIMES));
    expect((await headings(shotList(page)))[0]).toEqual([1, 'Brews']);
    await expect(
      baristaTabs(page).getByRole('tab', { name: 'Brews' }),
    ).toHaveAttribute('aria-selected', 'true');

    // A shot with a graph says so in its heading and has the graph on a second slide.
    const latest = shotCard(page, TIMES.latest);
    await expect(latest.getByRole('img', { name: 'With graph' })).toHaveCount(
      1,
    );
    await expect(
      latest.getByRole('img', { name: 'Flow profile graph' }),
    ).toHaveCount(1);
    await expect(
      shotCard(page, TIMES.today).getByRole('img', { name: 'With graph' }),
    ).toHaveCount(0);

    expect(await cardValues(page, TIMES.latest)).toEqual([
      ['Beverage quantity', '36.1 g'],
      ['Desired beverage quantity', '36 g'],
      ['Brew time', '00:27'],
      ['Brew Temperature', '93.5'],
      ['Brew profile', 'P1'],
      ['Water volume intake', '41.2 ml'],
    ]);
    // A value of 0 is left out.
    expect(await cardValues(page, TIMES.today)).toEqual([
      ['Beverage quantity', '40.4 g'],
      ['Desired beverage quantity', '40 g'],
      ['Brew time', '00:30'],
      ['Brew profile', 'P2'],
      ['Water volume intake', '47 ml'],
    ]);
  });

  test('shows a shot by hand without a target', async ({ page }) => {
    await startWithShots(page, createShotDataSet(['manual']));
    await showBaristaTab(page, 'brews');

    await expect(shotCards(page)).toHaveCount(1);
    expect(await cardValues(page, TIMES.manual)).toEqual([
      ['Beverage quantity', '30.2 g'],
      ['Brew time', '00:28'],
      ['Brew profile', 'M'],
      ['Water volume intake', '33 ml'],
    ]);
  });

  test('shows a message without shots', async ({ page }) => {
    await startWithShots(page, createShotDataSet([]));
    await showBaristaTab(page, 'brews');

    await expect(shotList(page).getByText('No brews added yet')).toBeVisible();
    await expect(shotCards(page)).toHaveCount(0);
  });

  test('a card offers its graph, Visualizer and deleting in its menu', async ({
    page,
  }) => {
    await startWithShots(page);
    await showBaristaTab(page, 'brews');

    const menu = async (when: string) => {
      await openShotMenu(shotCard(page, when));
      const entries = page.getByRole('menuitem');
      await expect(entries.first()).toBeVisible();
      const names = (await entries.allInnerTexts()).map((t) => t.trim());
      await page.keyboard.press('Escape');
      await dialogsClosed(page);
      return names;
    };
    expect(await menu(TIMES.latest)).toEqual([
      'Show graph',
      'Download excel',
      'Delete',
    ]);
    expect(await menu(TIMES.week)).toEqual([
      'Show graph',
      'Download excel',
      'Show Visualizer',
      'Delete',
    ]);
    expect(await menu(TIMES.today)).toEqual(['Delete']);
  });

  test('deletes a shot after the question and keeps it on "No"', async ({
    page,
  }) => {
    await startWithShots(page);
    await showBaristaTab(page, 'brews');

    const deleteShot = async (answer: 'Yes' | 'No') => {
      await openShotMenu(shotCard(page, TIMES.today));
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      const question = page.getByRole('alertdialog');
      await expect(question).toContainText('Delete brew?');
      await expect(question).toContainText('Are you sure?');
      await question.getByRole('button', { name: answer }).click();
    };

    await deleteShot('No');
    await dialogsClosed(page);
    await expect(shotCard(page, TIMES.today)).toBeVisible();
    expect(await storedShots(page)).toHaveLength(6);

    await deleteShot('Yes');
    await expect(page.getByText('Brew has been deleted')).toBeVisible();
    await expect(shotCard(page, TIMES.today)).toHaveCount(0);
    expect(await shotTimes(page)).toEqual(
      Object.values(TIMES).filter((time) => time !== TIMES.today),
    );
    const stored = await storedShots(page);
    expect(stored.map((shot) => shot.config.uuid)).not.toContain(
      shotUuid('today'),
    );
    expect(stored).toHaveLength(5);

    // The statistics count what is left once they are shown.
    await baristaTabs(page).getByRole('tab', { name: 'Statistics' }).click();
    await expect(page).toHaveURL(/\/baristamode\/statistics$/);
    await expect
      .poll(async () => (await statisticValues(page))[0])
      .toEqual(['5', 'Total Brews']);
  });
});

test.describe('the statistics', () => {
  const allTime: [string, string][] = [
    ['6', 'Total Brews'],
    ['5.67g', 'Avg Offset'],
    ['33.3%', 'Hit-Rate (±0.5g)'],
    ['28.5s', 'Avg Brew Time'],
    ['0.23 L', 'All-Time Water Intake'],
    ['0.20 kg', 'All-Time Liquid Produced'],
  ];
  const window = (
    count: string,
    time: string,
    offset: string,
    hitRate: string,
  ): [string, string][] => [
    [count, 'Total Brews'],
    [time, 'Avg Brew Time'],
    [offset, 'Avg Offset'],
    [hitRate, 'Hit-Rate (±0.5g)'],
  ];

  test('count all shots and those of the chosen time window', async ({
    page,
  }) => {
    await startWithShots(page);
    await showBaristaTab(page, 'statistics');

    const statistics = statisticsPage(page);
    await expect(
      statistics.getByRole('heading', {
        level: 1,
        name: 'Barista Mode Statistics',
      }),
    ).toBeVisible();
    expect(await headings(statistics)).toEqual([
      [1, 'Barista Mode Statistics'],
      [2, 'General'],
      [2, 'Accuracy Breakdown'],
      [2, 'Brews by brew profile'],
      [2, 'Average Water vs Liquid Output'],
    ]);

    const segment = (name: string) =>
      statistics.getByRole('tab', { name, exact: true });
    // The segment button lies over its own tab, so the tap goes to the button.
    const choose = (value: string) =>
      statistics.locator(`ion-segment-button[value="${value}"]`).click();
    await expect(segment('Daily')).toHaveAttribute('aria-selected', 'true');
    // Today: the two shots of the morning.
    await expect
      .poll(() => statisticValues(page))
      .toEqual([...allTime, ...window('2', '28.5s', '0.25g', '100.0%')]);

    // Since Monday.
    await choose('WEEKLY');
    await expect(segment('Weekly')).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(() => statisticValues(page))
      .toEqual([...allTime, ...window('3', '27.0s', '0.43g', '66.7%')]);

    // Since the first of the month.
    await choose('MONTHLY');
    await expect(segment('Monthly')).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(() => statisticValues(page))
      .toEqual([...allTime, ...window('4', '28.5s', '0.70g', '50.0%')]);

    // The shot by hand has no target, so its whole weight counts as offset.
    await choose('ALL_TIME');
    await expect(segment('All time')).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(() => statisticValues(page))
      .toEqual([...allTime, ...window('6', '28.5s', '5.67g', '33.3%')]);

    // The charts are cards of the statistics: a sentence first, and a table that opens by key.
    await expect(
      statistics.getByText(
        '6 brews: 1 perfect, 1 excellent, 2 good, 2 missed.',
      ),
    ).toBeVisible();
    await statistics
      .getByRole('button', { name: 'Accuracy Breakdown as a table' })
      .focus();
    await page.keyboard.press('Enter');
    await expect(
      statistics.getByRole('table', { name: 'Accuracy Breakdown' }),
    ).toBeVisible();
  });

  test('show zeros and a message without shots', async ({ page }) => {
    await startWithShots(page, createShotDataSet([]));
    await showBaristaTab(page, 'statistics');

    await expect(
      statisticsPage(page).getByText('No brews found'),
    ).toBeVisible();
    expect(await headings(statisticsPage(page))).toEqual([
      [1, 'Barista Mode Statistics'],
      [2, 'General'],
    ]);
    expect(await statisticValues(page)).toEqual([
      ['0', 'Total Brews'],
      ['0.00g', 'Avg Offset'],
      ['0.0%', 'Hit-Rate (±0.5g)'],
      ['0.0s', 'Avg Brew Time'],
      ['0.00 L', 'All-Time Water Intake'],
      ['0.00 kg', 'All-Time Liquid Produced'],
    ]);
  });
});
