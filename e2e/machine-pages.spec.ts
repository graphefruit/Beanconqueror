import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe, settle } from './support/axe';
import {
  BELOW_MACHINE,
  machineDataSet,
  machinePage,
  machineState,
  openMachinePage,
  pageBelowMachine,
  scrollThroughMachinePage,
  showRoute,
  standInMachines,
  topsOfCards,
  type Machine,
} from './support/machine-pages';
import { startAppWith } from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * The page of each machine: its cards, that opening and scrolling it only reads, and that
 * nothing moves while the machine comes and goes.
 */

const CARDS: Record<Machine, string[]> = {
  SANREMO_YOU: [
    'Connection',
    'Stop and lag Brew',
    'Baristamode',
    'Firmware',
    'Temperatures and steam',
    'Schedule',
    'Profiles',
    'Care',
  ],
  MOVE2: ['Connection', 'Stop and lag'],
  XENIA: ['Connection', 'Stop and lag', 'API version'],
  METICULOUS: ['Connection', 'Profiles'],
  GAGGIMATE: ['Connection', 'Import'],
  GAGGIUINO: ['Connection'],
};

const STATES: Record<Machine, string> = {
  SANREMO_YOU: 'on',
  MOVE2: 'saved',
  XENIA: 'on',
  METICULOUS: 'reachable',
  GAGGIMATE: 'saved',
  GAGGIUINO: 'saved',
};

/** The words of the row; the sentence for a screen reader has them at its end as well. */
const smallVolumes = (page: Page) =>
  page.getByText('volume too small', { exact: true });

interface RadioWindow {
  toldRadio?: string[];
}

/** The Bluetooth plugin, which writes down whatever it is asked besides the connection it has. */
async function listenToRadio(page: Page, isHeld: boolean): Promise<void> {
  await page.addInitScript((held: boolean) => {
    const told: string[] = [];
    (window as RadioWindow).toldRadio = told;
    const ble = new Proxy(
      {
        isConnected: (_id: string, yes: () => void, no: () => void) =>
          setTimeout(held ? yes : no),
      } as Record<string, unknown>,
      {
        get: (plugin, name: string) =>
          name in plugin ? plugin[name] : () => void told.push(name),
      },
    );
    Object.defineProperty(window, 'ble', { value: ble });
  }, isHeld);
}

for (const machine of Object.keys(CARDS) as Machine[]) {
  test(`the page of a ${machine} has its cards, is accessible and only reads`, async ({
    page,
  }) => {
    await listenToRadio(page, false);
    const log = await standInMachines(page);
    await openMachinePage(page, machine, { params: { firmware: 'custom' } });

    await expect(machineState(page)).toHaveText(STATES[machine]);
    await expect(
      machinePage(page).getByRole('heading', { level: 3 }),
    ).toHaveText(CARDS[machine]);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Set up machine' }),
    ).toBeVisible();
    await scrollThroughMachinePage(page);
    await settle(page);
    const results = await axe(page).include('app-machine-page').analyze();
    expect(results.violations.map(({ id, nodes }) => [id, nodes])).toEqual([]);

    expect(log.commands()).toEqual([]);
    expect(
      await page.evaluate(() => (window as RadioWindow).toldRadio),
    ).toEqual([]);
  });
}

test('a Move 2 that a brew holds is shown as connected, without a word to it', async ({
  page,
}) => {
  await listenToRadio(page, true);
  await standInMachines(page);
  await openMachinePage(page, 'MOVE2');

  await expect(machineState(page)).toHaveText('connected');
  await expect(page.getByText('Your brew holds the connection.')).toBeVisible();
  expect(await page.evaluate(() => (window as RadioWindow).toldRadio)).toEqual(
    [],
  );
});

test.describe('a machine that comes and goes', () => {
  // The app logs that it was refused.
  test.use({
    allowedConsoleErrors: [/Sanremo ?YOU|Machine - no answer|ERR_/],
  });

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [466, 678],
  ] as const) {
    test(`moves nothing on its page at ${width} × ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const log = await standInMachines(page, false);
      // In both modes one that ends by its volume before, one that does not and one without the stop.
      await openMachinePage(page, 'SANREMO_YOU', {
        params: {
          firmware: 'custom',
          stopAtWeightP1: 36,
          stopAtWeightP3: 36,
          brewStopAtWeightP1: 36,
          brewStopAtWeightP3: 36,
        },
      });
      await expect(machineState(page)).toHaveText('unreachable');
      await expect(page.getByText('YOUmod not detected yet')).toHaveCount(0);
      await expect(
        machinePage(page).getByRole('button', { name: 'Find machine' }),
      ).toBeVisible();
      const away = await topsOfCards(page);

      log.answers(true);
      await machinePage(page)
        .getByRole('button', { name: /^Connect again/ })
        .click();
      await expect(machineState(page)).toHaveText('on');
      await expect(page.getByText('YOUmod detected')).toBeVisible();
      await expect(page.getByText(/^Set 93\.0 · now 93\.1/)).toBeVisible();
      await expect(smallVolumes(page)).toHaveCount(2);
      const there = await topsOfCards(page);
      for (const [at, top] of there.entries()) {
        expect(Math.abs(top - away[at]!)).toBeLessThanOrEqual(1);
      }
      expect(log.commands()).toEqual([]);
    });
  }

  test('warns of a volume that it was told after it had been away', async ({
    page,
  }) => {
    const log = await standInMachines(page);
    await openMachinePage(page, 'SANREMO_YOU', {
      params: { firmware: 'custom', stopAtWeightP1: 36 },
    });
    await expect(page.getByText('YOUmod detected')).toBeVisible();
    await expect(smallVolumes(page)).toHaveCount(0);

    log.answers(false);
    await expect(machineState(page)).toHaveText('unreachable');
    log.volumes({ key1: 30, key2: 60, key3: 60 });
    log.answers(true);
    await machinePage(page)
      .getByRole('button', { name: /^Connect again/ })
      .click();
    await expect(smallVolumes(page)).toBeVisible();
  });
});

test('the switch of a Xenia for its lag stores that alone', async ({
  page,
}) => {
  await standInMachines(page);
  const params = {
    apiVersion: 'V2',
    brewStopAtWeight: 36,
    residualLagTime: 1.2,
  };
  const uuid = await openMachinePage(page, 'XENIA', { params });
  await page.getByRole('switch', { name: 'Brew by Weight' }).click();

  const stored = async () =>
    (
      await readStoredValue<
        {
          config: { uuid: string };
          connectedPreparationDevice: { customParams: unknown };
        }[]
      >(page, 'PREPARATION')
    )?.find((method) => method.config.uuid === uuid)?.connectedPreparationDevice
      .customParams;
  await expect.poll(stored).toEqual({ ...params, brewByWeightActive: true });
});

test('a locked row says why, and a fault of the machine is told on top', async ({
  page,
}) => {
  const log = await standInMachines(page);
  await openMachinePage(page, 'SANREMO_YOU', {
    params: { firmware: 'custom' },
  });
  await expect(page.getByText('YOUmod detected')).toBeVisible();
  log.report({ groupStatus: 1, statusPhase: 1 });
  const backflush = machinePage(page).getByRole('button', {
    name: /^Backflush/,
  });
  await expect(backflush).toContainText('not during a shot');
  await expect(
    machinePage(page).getByRole('button', { name: /^Deck light/ }),
  ).toContainText('Medium');
  // A click would wait until it is no longer greyed out.
  await backflush.press('Enter');
  await expect(toast(page, 'not during a shot')).toBeVisible();

  log.report({ alarms: 2 });
  await expect(machinePage(page).getByRole('alert')).toContainText(
    'Water tank empty',
  );
  expect(log.commands()).toEqual([]);
});

for (const [name, path] of Object.entries({
  schedule: 'machine/schedule',
  'list of profiles': 'sanremo/profiles',
  profile: 'sanremo/profiles/builtin-1',
})) {
  test(`the ${name} of a machine is accessible and only reads`, async ({
    page,
  }) => {
    const log = await standInMachines(page);
    const uuid = await openMachinePage(page, 'SANREMO_YOU', {
      params: { firmware: 'custom' },
    });
    await showRoute(page, `/home/profile/preparations/${uuid}/${path}`);
    const below = pageBelowMachine(page);
    await expect(below.getByRole('heading', { level: 2 })).not.toHaveCount(0);
    await expect(below.getByRole('heading', { level: 3 })).toHaveCount(0);
    await settle(page);
    const results = await axe(page).include(BELOW_MACHINE).analyze();
    expect(results.violations.map(({ id, nodes }) => [id, nodes])).toEqual([]);
    expect(log.commands()).toEqual([]);
  });
}

test('a machine in the start view opens its page', async ({ page }) => {
  await standInMachines(page);
  const { data } = machineDataSet('SANREMO_YOU', {
    settings: { startup_view: '4' },
  });
  await startAppWith(page, data);
  await expect(machineState(page)).toHaveText('on');
});
