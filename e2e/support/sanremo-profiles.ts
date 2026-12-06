import {
  expect,
  type Locator,
  type Page,
  type Request,
  type WebSocketRoute,
} from '@playwright/test';

import {
  createShotDataSet,
  SANREMO_RUNTIME_OFF,
  SHOT_TEST_NOW,
} from './baristamode';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import { SANREMO_URL, type SyntheticDataSet } from './synthetic-data';

/**
 * A Sanremo YOU with the custom firmware YOUmod: its telemetry carries a YOUmod value in the tea
 * dose, so the app takes the firmware as detected, and every value written to the tea dose is
 * taken. The values are recorded in their order, as a profile upload sends them.
 */
export async function connectYoumodMachine(
  page: Page,
): Promise<{ readonly keyTea: number[] }> {
  const keyTea: number[] = [];
  await page.route(`${SANREMO_URL}/**`, (route) => {
    const value = /\/api\/doses\/keyTea\/(\d+)$/.exec(route.request().url());
    if (value) {
      keyTea.push(Number(value[1]));
      return route.fulfill({ status: 200, json: { result: true } });
    }
    return route.fulfill({ status: 200, json: SANREMO_RUNTIME_OFF });
  });
  // The machine streams its state about once a second; without it the app takes the
  // connection for one another app has taken over.
  const frame = JSON.stringify({
    ...SANREMO_RUNTIME_OFF,
    status: 1,
    groupStatus: 0,
    // Group 92.4 °C, ready: a value only YOUmod sends.
    doses: { keyTea: 10924 },
  });
  await page.routeWebSocket(
    /^ws:\/\/sanremo\.test:81\/?$/,
    (socket: WebSocketRoute) => {
      socket.onMessage(() => undefined);
      socket.send(frame);
      const stream = setInterval(() => {
        try {
          socket.send(frame);
        } catch {
          clearInterval(stream);
        }
      }, 1000);
      socket.onClose(() => clearInterval(stream));
      page.once('close', () => clearInterval(stream));
    },
  );
  return { keyTea };
}

/** The generated data with the Sanremo YOU of the barista mode and no shots. */
export function sanremoDataSet(): {
  readonly data: SyntheticDataSet;
  readonly machine: string;
} {
  const data = createShotDataSet([]);
  const machine = data.PREPARATION.find(
    (preparation) =>
      preparation.connectedPreparationDevice?.type === 'SANREMO_YOU',
  );
  if (!machine) {
    throw new Error('The data set has no Sanremo YOU');
  }
  return { data, machine: machine.config.uuid };
}

/**
 * Starts the app with the data and opens the profiles of the machine the way the router does:
 * the machine page that leads there is built elsewhere, and the app starts on its home view.
 */
export async function openProfiles(
  page: Page,
  data: object,
  machine: string,
): Promise<void> {
  await page.clock.install({ time: SHOT_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/home/profile/preparations/${machine}/sanremo/profiles`);
}

export function storedSanremoEntries(
  page: Page,
): Promise<Record<string, unknown>[] | null> {
  return readStoredValue<Record<string, unknown>[]>(page, 'SANREMO_PROFILES');
}

/** Whether a request wrote to the tea dose, the channel of YOUmod. */
export function isKeyTea(request: Request): boolean {
  return request.url().includes('/api/doses/keyTea/');
}

/**
 * A sheet of the profile screens by its component. Its dialog role sits in the shadow root of
 * ion-modal, so a locator below the dialog would not find the slotted content.
 */
export function sanremoSheet(
  page: Page,
  sheet: 'upload' | 'confirm' | 'share' | 'import',
): Locator {
  return page.locator(`app-sr-${sheet}-sheet`);
}
