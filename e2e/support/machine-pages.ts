import { expect, type Locator, type Page } from '@playwright/test';

import { createShotDataSet, SANREMO_RUNTIME_OFF } from './baristamode';
import {
  createPreparationDataSet,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
} from './preparations';
import { SANREMO_URL } from './synthetic-data';

/**
 * The pages of the machines, each with a stand-in of its machine: what the app asks it is
 * answered and written down, so a test can tell that nothing else has gone out.
 */

export type Machine =
  'SANREMO_YOU' | 'MOVE2' | 'XENIA' | 'METICULOUS' | 'GAGGIMATE' | 'GAGGIUINO';

const HOSTS: Record<Machine, string> = {
  SANREMO_YOU: SANREMO_URL,
  MOVE2: '',
  XENIA: 'http://xenia.test',
  METICULOUS: 'http://meticulous.test',
  GAGGIMATE: 'http://gaggimate.test',
  GAGGIUINO: 'http://gaggiuino.test',
};

/** What asks a machine something and changes nothing. */
const READS: readonly RegExp[] = [
  /^GET .*\/api\/(id|runtime|name|scheduler|doses)$/,
  /^GET .*\/api\/(temperature|pressure)\/\w+$/,
  // Asks for the next status.
  /^SOCKET \{\}$/,
  /^GET http:\/\/xenia\.test\/api\/v2\/(overview|overview_single|machine)$/,
  /^GET http:\/\/meticulous\.test\/api\/v1\/(profile\/list|settings|machine)/,
];

export interface MachineLog {
  /** All that was asked and is no reading, e.g. "GET http://…/api/action/1/1". */
  commands(): string[];
  asked(): number;
  /** Lets a machine on the Wi-Fi answer, or not. */
  answers(on: boolean): void;
  /** What the programs are set to, in ml; 60 for the first two and 30 by default. */
  volumes(ml: Record<string, number>): void;
  /** Sends what the socket of a Sanremo YOU reports, e.g. a fault. */
  report(values: Record<string, unknown>): void;
}

const SCHEDULE = {
  enabled: 1,
  slot1: { onHH: 6, onMM: 45, offHH: 9, offMM: 0, maskDays: 31, ecoMode: 1 },
  slot2: { onHH: 8, onMM: 30, offHH: 12, offMM: 0, maskDays: 96, ecoMode: 0 },
};

function answerOf(path: string): unknown {
  if (
    path.startsWith('/api/temperature/') ||
    path.startsWith('/api/pressure')
  ) {
    return { tempGroup: 93, coffeeBoiler: 93, steamPressure: 0.8 };
  }
  switch (path) {
    case '/api/scheduler':
      return SCHEDULE;
    case '/api/id':
      return { fwBoard: '1.41' };
    case '/api/v2/overview':
      return { MA_STATUS: 1, BG_SENS_TEMP_A: 92, PU_SENS_PRESS: 0.1 };
    default:
      return path.includes('profile')
        ? []
        : { ...SANREMO_RUNTIME_OFF, status: 1 };
  }
}

/** Stands in for the machines on the Wi-Fi. Call before the app starts. */
export async function standInMachines(
  page: Page,
  isOn = true,
): Promise<MachineLog> {
  const all: string[] = [];
  let answering = isOn;
  let volumes: Record<string, number> = { key1: 60, key2: 60, key3: 30 };
  await page.route(/^http:\/\/\w+\.test\//, (route) => {
    const request = route.request();
    all.push(`${request.method()} ${request.url()}`);
    const { pathname } = new URL(request.url());
    return answering
      ? route.fulfill({
          status: 200,
          json: pathname === '/api/doses' ? volumes : answerOf(pathname),
        })
      : route.abort('connectionrefused');
  });
  const ON = {
    ...SANREMO_RUNTIME_OFF,
    status: 1,
    tempBoilerCoffe: 93.1,
    tempBolierServices: 117,
    pumpServicesPress: 80,
    groupStatus: 0,
    // Group 92.8 °C, ready: a value only YOUmod sends.
    doses: { keyTea: 10928 },
  };
  let frame: Record<string, unknown> = ON;
  const sockets = new Set<{ send(data: string): void; close(): unknown }>();
  await page.routeWebSocket(
    /^ws:\/\/(sanremo|second)\.test:81\/?$/,
    (socket) => {
      socket.onMessage((message) => all.push(`SOCKET ${String(message)}`));
      if (!answering) {
        void socket.close();
        return;
      }
      sockets.add(socket);
      socket.send(JSON.stringify(frame));
      const stream = setInterval(
        () => socket.send(JSON.stringify(frame)),
        1000,
      );
      const end = () => {
        clearInterval(stream);
        sockets.delete(socket);
      };
      socket.onClose(end);
      page.once('close', end);
    },
  );
  return {
    commands: () =>
      all.filter((request) => !READS.some((read) => read.test(request))),
    asked: () => all.length,
    answers: (on) => {
      answering = on;
      if (!on) {
        for (const socket of sockets) {
          void socket.close();
        }
      }
    },
    volumes: (ml) => {
      volumes = ml;
    },
    report: (values) => {
      frame = { ...ON, ...values };
      for (const socket of sockets) {
        socket.send(JSON.stringify(frame));
      }
    },
  };
}

export interface MachineSetUp {
  readonly params?: Record<string, unknown>;
  /** The name of the method; by default that of its machine. */
  readonly name?: string;
  readonly settings?: Record<string, unknown>;
  /** The name of a second method with such a machine at an address of its own. */
  readonly second?: string;
}

/** Data with one method on this machine, and the shots of the barista mode for a Sanremo YOU. */
export function machineDataSet(
  machine: Machine,
  { params = {}, name, settings = {}, second }: MachineSetUp = {},
): { readonly data: object; readonly uuid: string } {
  const data = createPreparationDataSet();
  const method = seededPreparation(data, PREPARATIONS.espresso);
  method.name = name ?? 'At home';
  method.connectedPreparationDevice = {
    type: machine,
    url: HOSTS[machine],
    bluetoothId: machine === 'MOVE2' ? 'AA:BB:CC:DD:EE:02' : '',
    bluetoothName: machine === 'MOVE2' ? 'MOVE2-4F1A' : '',
    customParams: params,
  };
  if (second) {
    const other = seededPreparation(data, PREPARATIONS.v60);
    other.name = second;
    other.connectedPreparationDevice = {
      ...method.connectedPreparationDevice,
      url: 'http://second.test',
    };
  }
  Object.assign(data.SETTINGS[0], settings);
  const { BARISTAMODE_BREWS } = createShotDataSet();
  return {
    data: {
      ...data,
      BARISTAMODE_BREWS: BARISTAMODE_BREWS.map((shot) => ({
        ...shot,
        stopped_by_weight: true,
        method_of_preparation: method.config.uuid,
      })),
    },
    uuid: method.config.uuid,
  };
}

/** Shows a page the way the router does, without the list and the detail on the way to it. */
export async function showRoute(page: Page, path: string): Promise<void> {
  await page.evaluate((route) => {
    history.pushState({}, '', route);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

/** Starts the app with this machine and shows its page. */
export async function openMachinePage(
  page: Page,
  machine: Machine,
  setUp: MachineSetUp = {},
): Promise<string> {
  const { data, uuid } = machineDataSet(machine, setUp);
  await startAppWith(page, data);
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await showRoute(page, `/home/profile/preparations/${uuid}/machine`);
  await expect(machineState(page)).toBeVisible();
  return uuid;
}

export function machinePage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-machine-page');
}

/** Its schedule, its list of profiles and a profile. */
export const BELOW_MACHINE =
  'app-sanremo-schedule-page, app-sanremo-profiles-page, app-sanremo-profile-page';

export function pageBelowMachine(page: Page): Locator {
  return page.locator(BELOW_MACHINE);
}

/** The word for how the machine stands, in the head of its page. */
export function machineState(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return machinePage(page).locator('app-detail-head .state');
}

/** Where the cards of the page begin on the screen, from top to bottom. */
export function topsOfCards(page: Page): Promise<number[]> {
  return machinePage(page)
    .getByRole('heading', { level: 3 })
    .evaluateAll((heads) =>
      heads.map((head) => head.getBoundingClientRect().top),
    );
}

/** Down to the end of the page and back to its top. */
export async function scrollThroughMachinePage(page: Page): Promise<void> {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const content = machinePage(page).locator('ion-content');
  await content.evaluate(async (content) => {
    const scroller = await (
      content as HTMLElement & { getScrollElement(): Promise<HTMLElement> }
    ).getScrollElement();
    for (const to of [scroller.scrollHeight, 0]) {
      scroller.scrollTop = to;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });
}
