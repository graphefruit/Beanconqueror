import type { Page, Route } from '@playwright/test';

import { expect, test } from './fixtures';
import { BREW_TEST_START, openAddBrew } from './support/brew-form';
import {
  addGaggiuino,
  chooseMethod,
  GAGGIUINO_URL,
  shotImportSheet,
} from './support/brew-methods';
import { startWithFirstBrew } from './support/first-brew';

/**
 * "Import brew" (V5 T8) with a Gaggiuino on the network: the machine group
 * and the bar offer the import, the sheet lists the shots and says what the
 * brew takes over, and the form names the origin and takes it back with
 * "Undo".
 */

test.describe.configure({ timeout: 90_000 });

/** A shot of 30 s; the profile stops at 36 g, the scale measured 38.4 g. */
function gaggiuinoShot(id: number, minutesAgo: number) {
  return {
    id,
    timestamp: BREW_TEST_START.getTime() / 1000 - minutesAgo * 60,
    profile: {
      id: 3,
      name: `Adaptive ${id}`,
      waterTemperature: 93,
      globalStopConditions: { weight: 36 },
    },
    datapoints: {
      timeInShot: [0, 60, 300],
      pumpFlow: [0, 20, 20],
      shotWeight: [0, 2, 384],
      pressure: [0, 90, 90],
      temperature: [930, 930, 930],
    },
  };
}

async function answerAsGaggiuino(page: Page): Promise<void> {
  await page.route(`${GAGGIUINO_URL}/**`, (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/system/status') {
      return route.fulfill({ status: 200, json: {} });
    }
    if (path === '/api/shots/latest') {
      return route.fulfill({ status: 200, json: [{ lastShotId: '2' }] });
    }
    const shot = /^\/api\/shots\/(\d+)$/.exec(path);
    if (shot && Number(shot[1]) <= 2) {
      const id = Number(shot[1]);
      return route.fulfill({ status: 200, json: gaggiuinoShot(id, 10 * id) });
    }
    return route.fulfill({ status: 404, json: {} });
  });
}

const bar = (page: Page) => page.getByRole('region', { name: 'Brewing' });
const machineGroup = (page: Page) =>
  page.getByRole('region', { name: 'Machine, Gaggiuino', exact: true });

test('imports a shot of the Gaggiuino with the measured weight and takes it back', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await answerAsGaggiuino(page);
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    addGaggiuino(data);
  });
  await openAddBrew(page);
  await chooseMethod(page, 'Gaggiuino');

  // The machine is only imported from: the import is the main button, the timer beside it.
  await expect(
    machineGroup(page).getByRole('button', { name: 'Import brew' }),
  ).toBeVisible();
  await expect(bar(page).getByRole('button')).toHaveText([
    'Start timer',
    'Import brew',
  ]);

  await bar(page).getByRole('button', { name: 'Import brew' }).click();
  const sheet = shotImportSheet(page);
  await expect(
    sheet.getByRole('heading', { name: 'Import brew', level: 1 }),
  ).toBeVisible();
  await expect(sheet.getByText(/^Today · /)).toBeVisible();
  await expect(sheet.getByText('0:30 · 38.4 g').first()).toBeVisible();

  await sheet.getByRole('button', { name: /Adaptive 1/ }).click();
  await expect(
    sheet.getByRole('heading', { name: 'Taken over', level: 1 }),
  ).toBeVisible();
  // The measured weight, not the stop weight of the profile.
  await expect(sheet.getByText('38.4 g', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Take over' }).click();
  await expect(sheet).toHaveCount(0);

  // The form names the origin first; the bar saves the shot and never starts it again.
  const origin = page.getByText(/^Imported from Gaggiuino · /);
  await expect(origin).toBeVisible();
  await expect(page.getByText('from Gaggiuino').first()).toBeVisible();
  await expect(bar(page).getByRole('button').last()).toHaveText('Save');
  await expect(
    machineGroup(page).getByRole('button', { name: 'Import another brew' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Undo the import' }).click();
  await expect(origin).toHaveCount(0);
  await expect(bar(page).getByRole('button').last()).toHaveText('Import brew');
});

test.describe('an unreachable Gaggiuino', () => {
  // The browser logs the refused requests, and the app the unreachable machine.
  test.use({
    // One pattern: Playwright reads a second entry as the option's settings.
    allowedConsoleErrors: [
      /^(Failed to load resource: .*ERR_CONNECTION_REFUSED|GaggiuinoDevice: Error in getLastShotId\(\):)/,
    ],
  });

  test('says when the Gaggiuino cannot be reached and tries again', async ({
    page,
  }) => {
    await page.clock.install({ time: BREW_TEST_START });
    await answerAsGaggiuino(page);
    await startWithFirstBrew(page, BREW_TEST_START, (data) => {
      addGaggiuino(data);
    });
    await openAddBrew(page);
    await chooseMethod(page, 'Gaggiuino');
    // Connected first: a refused connection check would hide the machine group.
    const importRow = machineGroup(page).getByRole('button', {
      name: 'Import brew',
    });
    await expect(importRow).toBeVisible();

    await page.unroute(`${GAGGIUINO_URL}/**`);
    await page.route(`${GAGGIUINO_URL}/**`, (route) =>
      route.abort('connectionrefused'),
    );
    await importRow.click();
    const sheet = shotImportSheet(page);
    await expect(sheet.getByRole('alert')).toContainText(
      'Gaggiuino machine could not be established',
    );

    await page.unroute(`${GAGGIUINO_URL}/**`);
    await answerAsGaggiuino(page);
    await sheet.getByRole('button', { name: 'Try again' }).click();
    await expect(
      sheet.getByRole('button', { name: /Adaptive 2/ }),
    ).toBeVisible();
  });
});
