import type { Page, Request, WebSocketRoute } from '@playwright/test';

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
  await page.routeWebSocket(
    /^ws:\/\/sanremo\.test:81\/?$/,
    (socket: WebSocketRoute) => {
      socket.onMessage(() => undefined);
      // Group 92.4 °C, ready: a value only YOUmod sends.
      socket.send(
        JSON.stringify({
          ...SANREMO_RUNTIME_OFF,
          status: 1,
          groupStatus: 0,
          doses: { keyTea: 10924 },
        }),
      );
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

/** Starts the app with the data and opens the profiles of the machine. */
export async function openProfiles(
  page: Page,
  data: object,
  machine: string,
): Promise<void> {
  await page.clock.install({ time: SHOT_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto(`/home/profile/preparations/${machine}/sanremo/profiles`);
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
