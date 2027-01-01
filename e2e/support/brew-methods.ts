import { expect, type Locator, type Page } from '@playwright/test';

import { SANREMO_RUNTIME_OFF } from './baristamode';
import type { FirstBrewData } from './first-brew';
import { SANREMO_URL } from './synthetic-data';

/**
 * Preparation methods of different kinds next to the V60 of `startWithFirstBrew`, for tests of
 * how the brew form follows the chosen method. Pass them in its `change` callback.
 */

export type Method = FirstBrewData['PREPARATION'][number];
export type Parameters = Method['manage_parameters'];

/** Adds a copy of the V60 under another name and id. */
function addMethod(
  data: FirstBrewData,
  name: string,
  uuid: string,
  change: (method: Method) => void,
): Method {
  const method = structuredClone(data.PREPARATION[0]);
  method.name = name;
  method.config.uuid = uuid;
  change(method);
  data.PREPARATION.push(method);
  return method;
}

/** A portafilter method, which the brew form treats as espresso. */
export function addEspresso(data: FirstBrewData): Method {
  return addMethod(
    data,
    'Portafilter',
    '5f0b7d2c-9e41-4c6a-8b13-2d7e6f9a0c51',
    (method) => {
      method.type = 'PORTAFILTER';
      method.style_type = 'ESPRESSO';
    },
  );
}

/**
 * An espresso method connected to a Sanremo YOU by its address. The web build has no Bluetooth,
 * so a machine on the network is the one connected device it can show.
 */
export function addSanremo(
  data: FirstBrewData,
  name = 'Sanremo',
  uuid = '0b6f3c1e-2a7d-4f55-9a3e-5c8d1e2f3a41',
): Method {
  return addMethod(data, name, uuid, (method) => {
    method.type = 'PORTAFILTER';
    method.style_type = 'ESPRESSO';
    method.connectedPreparationDevice = {
      ...method.connectedPreparationDevice,
      type: 'SANREMO_YOU',
      url: SANREMO_URL,
    };
  });
}

/** The address of the Gaggiuino of `addGaggiuino`, which a test answers with `page.route`. */
export const GAGGIUINO_URL = 'http://gaggiuino.test';

/**
 * The sheet "Import brew" of a machine. Its dialog role sits in the shadow root
 * of ion-modal, so a locator below the dialog would not find the slotted content.
 */
const SHOT_IMPORT_SHEET = 'app-brew-import-sheet';

export function shotImportSheet(page: Page): Locator {
  return page.locator(SHOT_IMPORT_SHEET);
}

/** An espresso method connected to a Gaggiuino, whose shots are imported. */
export function addGaggiuino(data: FirstBrewData): Method {
  return addMethod(
    data,
    'Gaggiuino',
    '8c2e4b6a-1d3f-4e5a-9b7c-0a1b2c3d4e51',
    (method) => {
      method.type = 'PORTAFILTER';
      method.style_type = 'ESPRESSO';
      method.connectedPreparationDevice = {
        ...method.connectedPreparationDevice,
        type: 'GAGGIUINO',
        url: GAGGIUINO_URL,
      };
    },
  );
}

/** A filter method with parameters of its own, starting with the global ones. */
export function addCustomMethod(
  data: FirstBrewData,
  change: (parameters: Parameters) => void,
): Method {
  return addMethod(
    data,
    'Kalita Wave',
    '3d1c3f0e-5a5e-4b8e-9f43-2a1f6f0c7b11',
    (method) => {
      method.use_custom_parameters = true;
      method.manage_parameters = { ...data.SETTINGS[0].manage_parameters };
      change(method.manage_parameters);
    },
  );
}

/** The global parameters of the settings. */
export function globalParameters(data: FirstBrewData): Parameters {
  return data.SETTINGS[0].manage_parameters;
}

/** What the Sanremo YOU answers while heating up or ready; only `status` tells it from off. */
const SANREMO_ON = { ...SANREMO_RUNTIME_OFF, status: 1, description: 'ON' };
/** YOUmod reports its group temperature (92.4 °C) in the tea dose. */
const SANREMO_YOUMOD = { ...SANREMO_ON, doses: { keyTea: 10924 } };

/**
 * How the simulated Sanremo YOU answers: switched on or off, on with the custom firmware YOUmod,
 * with an HTTP error, or not at all as on another network.
 */
export type SanremoAnswer =
  'on' | 'youmod' | 'off' | 'http-error' | 'unreachable';

/**
 * Answers the Sanremo YOU's connection check; switched off by default, which the brew form
 * counts as connected. A later call replaces the answer. With `answerAfter` the machine
 * answers only once that promise settles, so a test can look at the form while it waits.
 */
export async function connectSanremo(
  page: Page,
  answer: SanremoAnswer = 'off',
  answerAfter?: Promise<void>,
): Promise<void> {
  await page.unroute(`${SANREMO_URL}/**`);
  await page.route(`${SANREMO_URL}/**`, async (route) => {
    await answerAfter;
    switch (answer) {
      case 'unreachable':
        return route.abort('connectionrefused');
      case 'http-error':
        return route.fulfill({ status: 503, body: '' });
      default:
        return route.fulfill({
          status: 200,
          json:
            answer === 'youmod'
              ? SANREMO_YOUMOD
              : answer === 'on'
                ? SANREMO_ON
                : SANREMO_RUNTIME_OFF,
        });
    }
  });
}

/**
 * The Sanremo YOU of `addSanremo` with what it reports in a brew. `brews` says whether a shot runs
 * there, as if somebody had started or ended it at the machine. Call before the brew begins.
 */
export async function reportSanremoShots(
  page: Page,
): Promise<{ brews: (isBrewing: boolean) => void }> {
  let isBrewing = false;
  await connectSanremo(page, 'on');
  await page.routeWebSocket(
    `${SANREMO_URL.replace('http', 'ws')}:81/`,
    (socket) => {
      const reports = setInterval(
        () =>
          socket.send(
            JSON.stringify({
              status: 1,
              groupStatus: isBrewing ? 1 : 0,
              statusPhase: isBrewing ? 1 : 0,
              counterVol: 0,
              realtimeFlow: isBrewing ? 20 : 0,
              pumpPress: isBrewing ? 90 : 0,
              tempBoilerCoffe: 93,
              doses: { key1: 40, key2: 60, key3: 80, keyTea: 40 },
            }),
          ),
        300,
      );
      socket.onClose(() => clearInterval(reports));
    },
  );
  return { brews: (now) => (isBrewing = now) };
}

/**
 * Picks a method in the brew form's method chooser by its radio, which is named after the
 * method, then its connected machine if it has one. Pass `radioName` to expect that full name.
 */
export async function chooseMethod(
  page: Page,
  name: string,
  radioName?: string,
): Promise<void> {
  await pickMethod(page, name, radioName);
  await expectMethodChosen(page, name);
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Picks a method like chooseMethod without waiting for the form. When the form reports the
 * method's machine at once, its alert hides the form from the accessibility tree; the caller
 * closes it and then expects the method chosen.
 */
export async function pickMethod(
  page: Page,
  name: string,
  radioName?: string,
): Promise<void> {
  const select = page.getByRole('button', { name: /^Preparation, / });
  const radio = page.getByRole('radio', {
    name: new RegExp(
      `^${radioName ? escapeRegExp(radioName) : `${escapeRegExp(name)}(, connected to .+)?`} Last used: `,
    ),
  });
  // While the form is still settling a tap can get lost (see chooseInBrewSelect).
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(radio).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 20_000 });
  await radio.click();
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
}

export async function expectMethodChosen(
  page: Page,
  name: string,
): Promise<void> {
  await expect(
    page.getByRole('button', { name: `Preparation, ${name}` }),
  ).toBeVisible();
  // Only the brew form is left.
  await expect(page.getByRole('dialog')).toHaveCount(1);
}
