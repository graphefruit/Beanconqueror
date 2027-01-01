import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe, doubleTextSize, expectNoAxeViolations } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed } from './support/beans';
import {
  BREW_TEST_START,
  brewField,
  fillBrewField,
  openAddBrew,
} from './support/brew-form';
import { addSanremo } from './support/brew-methods';
import { startWithFirstBrew } from './support/first-brew';
import { logPage } from './support/info';
import { measureLayout, measureSheet } from './support/layout';
import { openFromProfile, profileHub, showProfileHub } from './support/profile';
import {
  backToDevices,
  cardWith,
  devicePage,
  devicePageLayout,
  deviceRowNameStarts,
  holdSlidersLocked,
  moveSlider,
  openDevicePage,
  openSettings,
  settingsPage,
  startOnSettings,
  storedSetting,
  storedSettings,
  switchOn,
  type StoredSettings,
} from './support/settings';
import {
  expectRowsRoundedLikeCard,
  rowPictureSizes,
} from './support/small-screen';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * The devices group of the settings, its page per device, and the device menu of the brew form
 * (settings-popover-bluetooth-actions), as far as the browser can show them:
 * it has no Bluetooth, so connecting ends in the search dialog that finds
 * nothing, and a device is "connected" by the stored settings alone.
 * Connecting a real device is tested on the phone.
 */

// The browser has no Bluetooth plugin; the search logs that it could not start.
test.use({ allowedConsoleErrors: [/startScanWithOptions/] });

function withScaleAndPressureDevice(settings: StoredSettings): void {
  settings.scale_id = 'AA:BB:CC:DD:EE:01';
  settings.scale_type = 'DECENT';
  settings.pressure_id = 'AA:BB:CC:DD:EE:02';
  settings.pressure_type = 'POPSICLE';
}

/**
 * The search dialog waits for the start connection of the app (3 s after the
 * start, then a scan of up to 8 s for the saved devices); the clock runs it out.
 */
async function startConnectionOver(page: Page): Promise<void> {
  const chooser = page.locator('app-bluetooth-device-chooser-popover');
  await expect(chooser).toBeVisible();
  const waiting = chooser.getByText('Connecting saved devices …');
  await expect
    .poll(
      async () => {
        if ((await waiting.count()) > 0) {
          await page.clock.fastForward(1000);
        }
        return waiting.count();
      },
      { timeout: 15_000 },
    )
    .toBe(0);
}

/** Answers the Bluetooth question and closes the search dialog that finds nothing. */
async function searchFindsNothing(page: Page): Promise<void> {
  await startConnectionOver(page);
  // No message of its own before: the finding stands in the search.
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // Only the dialog on top is in the accessibility tree, so its controls are found on the page.
  await expect(
    page.getByRole('dialog', { name: 'Search Bluetooth devices' }),
  ).toBeVisible();
  const chooser = page.locator('app-bluetooth-device-chooser-popover');
  await expect(
    chooser.getByText('Bluetooth is off', { exact: true }),
  ).toBeVisible();
  await expect(chooser.getByText('Searching …')).toHaveCount(0);
  // Searching again takes the place of the locked Connect.
  await expect(
    page.getByRole('button', { name: 'Search again', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(chooser).toHaveCount(0);
}

/** Nothing scrolls sideways: the page and its content fit the width. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  expect((await measureLayout(page)).overflowing).toEqual([]);
}

test('the devices group lists the devices by kind and opens a page per device', async ({
  page,
}) => {
  // Five pages and two checks with axe, which take 5 s each on a busy runner.
  test.slow();
  await page.setViewportSize({ width: 320, height: 800 });
  await startOnSettings(page, withScaleAndPressureDevice);
  await showProfileHub(page);
  await expect(
    profileHub(page).getByRole('button', { name: /^Devices/ }),
  ).toHaveAccessibleName(/saved, not connected/);

  await openSettings(page, 'Devices');
  const group = settingsPage(page);
  await expect(group.getByRole('heading', { level: 2 })).toHaveText([
    'Bluetooth devices',
    'For all devices',
  ]);
  await expect(
    group.getByRole('button', { name: /^Scale/ }),
  ).toHaveAccessibleName(/DECENT · EE01 · not connected/);
  await expect(
    group.getByRole('button', { name: /^Thermometer/ }),
  ).toHaveAccessibleName(/Not set up/);
  await expect(
    group.getByRole('switch', { name: /^Bluetooth log file active/ }),
  ).not.toBeChecked();
  await expectNoAxeViolations(page);

  // The scale is listed; saved, not connected, its page offers only to connect it.
  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: 'DECENT, EE01', exact: true })
    .click();
  await expect(
    devicePage(page).getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', { name: 'Disconnect', exact: true }),
  ).toHaveCount(0);
  await expectNoAxeViolations(page);
  await devicePage(page)
    .getByRole('button', { name: 'Back to Scale', exact: true })
    .click();
  await expect(page).toHaveURL(/\/geraete\/waage$/);
  // The one Bluetooth log is switched on the logs page, with focus on it.
  await devicePage(page)
    .getByRole('button', { name: /^Troubleshooting & expert/ })
    .click();
  await devicePage(page)
    .getByRole('button', { name: /^Bluetooth log file/ })
    .click();
  await expect(page).toHaveURL(
    /\/home\/profile\/info\/logs\?focus=logs\.bluetooth$/,
  );
  await expect(
    logPage(page).getByRole('switch', { name: /^Bluetooth log file active/ }),
  ).toBeFocused();

  // At 200 % text nothing is cut off sideways.
  await openDevicePage(page, 'Scale');
  await doubleTextSize(page);
  await expectNoSidewaysScroll(page);
  await backToDevices(page);
  await expectNoSidewaysScroll(page);
});

test('the device pages store their switches and sliders and keep them after a restart', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Devices');

  await openDevicePage(page, 'Scale');
  // Keeping it connected shows only once a scale is set up, on its page.
  await expect(
    page.getByRole('switch', { name: /^Stay connected in the background/ }),
  ).toHaveCount(0);
  const startWeight = page.getByRole('textbox', {
    name: 'Start timer from, grams',
  });
  await expect(startWeight).toHaveValue('Off');
  await page
    .getByRole('button', { name: 'Start timer from: off, increase' })
    .first()
    .click();
  await expect(startWeight).toHaveValue('0.1');
  const firstDrip = page.getByRole('slider', { name: 'First drip threshold' });
  await moveSlider(firstDrip, 'ArrowRight', 1);
  await expect(firstDrip).toHaveAttribute('aria-valuenow', '0.2');
  await backToDevices(page);

  await openDevicePage(page, 'Pressure sensor');
  const pressure = page.getByRole('textbox', {
    name: 'Start timer from pressure, bar',
  });
  await expect(pressure).toHaveValue('Off');
  await pressure.fill('2,5');
  await pressure.blur();
  await expect(pressure).toHaveValue('2.5');
  await backToDevices(page);

  await openDevicePage(page, 'Thermometer');
  const temperature = page.getByRole('textbox', {
    name: 'Start timer from, degrees Celsius',
  });
  // + switches on with the stored 92 °C, then steps by 0.1 degrees.
  await page
    .getByRole('button', { name: 'Start timer from: off, increase' })
    .click();
  await page
    .getByRole('button', {
      name: 'Start timer from 92 degrees Celsius, increase',
    })
    .click();
  await expect(temperature).toHaveValue('92.1');
  await backToDevices(page);

  await openDevicePage(page, 'Refractometer');
  await switchOn(page.getByRole('switch', { name: /^Auto Test/ }));
  // Single is the only test type.
  await expect(
    page.getByRole('button', { name: 'Test type, Single', exact: true }),
  ).toBeVisible();

  const expected = {
    bluetooth_scale_listening_threshold_active: true,
    bluetooth_scale_first_drip_threshold: 0.2,
    pressure_threshold_active: true,
    pressure_threshold_bar: 2.5,
    temperature_threshold_active: true,
    temperature_threshold_temp: 92.1,
    refractometer_auto_test: true,
  };
  await expect
    .poll(async () => {
      const settings = await storedSettings(page);
      return Object.fromEntries(
        Object.keys(expected).map((key) => [key, settings[key]]),
      );
    })
    .toEqual(expected);

  await page.reload();
  await openDevicePage(page, 'Scale');
  await expect(startWeight).toHaveValue('0.1');
  await expect(firstDrip).toHaveAttribute('aria-valuenow', '0.2');
  await openDevicePage(page, 'Thermometer');
  await expect(temperature).toHaveValue('92.1');
  await openDevicePage(page, 'Refractometer');
  await expect(page.getByRole('switch', { name: /^Auto Test/ })).toBeChecked();
});

for (const name of ['Scale', 'Live graph'] as const) {
  test(`the labels and values of the sliders on the page ${name} stay readable while it scrolls, in light and dark`, async ({
    page,
  }) => {
    await startOnSettings(page, undefined, 'Devices');
    await openDevicePage(page, name);
    // The sliders are locked against a swipe until the scroll ends; Ionic faded their labels.
    await holdSlidersLocked(page);
    await expectNoAxeViolations(page);
  });
}

test('a device page starts its head at the edge of its cards, starts its rows at one edge in one size, folds the expert values into one card and shows its sliders in the accent', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Devices');
  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: /^Troubleshooting & expert/ })
    .click();
  await expectRowsRoundedLikeCard(
    cardWith(devicePage(page), /Troubleshooting & expert/),
  );
  const scale = await devicePageLayout(page);
  expect(Math.abs(scale.headInset)).toBeLessThanOrEqual(1);
  expect(scale.foldIsOneCard).toBe(true);
  // 12 below the card above, a line under the open head (concept frame).
  expect(scale.foldGap).toBeCloseTo(12, 0);
  expect(scale.foldDivider).toBe(1);
  // The knob takes the accent after its colour transition; poll until it settled.
  await expect
    .poll(async () => (await devicePageLayout(page)).slidersInAccent)
    .toBe(true);
  const [edge] = Object.values(scale.labelStarts);
  expect(edge).toBeGreaterThanOrEqual(12);
  for (const [row, start] of Object.entries(scale.labelStarts)) {
    expect(Math.abs(start - edge), row).toBeLessThanOrEqual(1);
  }
  const [size] = Object.values(scale.labelSizes);
  // The value of a slider is larger than the names.
  const sizeOf = (row: string) => (row.endsWith(' value') ? 18 : size);
  for (const [row, each] of Object.entries(scale.labelSizes)) {
    expect(each, row).toBe(sizeOf(row));
  }

  await backToDevices(page);
  await openDevicePage(page, 'Live graph');
  const graph = await devicePageLayout(page);
  expect(Math.abs(graph.headInset)).toBeLessThanOrEqual(1);
  await expect
    .poll(async () => (await devicePageLayout(page)).slidersInAccent)
    .toBe(true);
  for (const [row, each] of Object.entries(graph.labelSizes)) {
    expect(each, row).toBe(sizeOf(row));
  }
});

test('the devices group starts every row with its name at one edge and lists no machine, the method tiles of Fields stay 40', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    addSanremo(data);
  });
  await openSettings(page, 'Devices');
  const group = settingsPage(page);
  await expect(group.getByRole('button', { name: /^Scale/ })).toBeVisible();
  // A machine is connected on its method, not here.
  await expect(group.getByText(/Sanremo/)).toHaveCount(0);
  expect(
    await group.evaluate(
      (root) => root.querySelectorAll('ion-list.bq-rows [slot="start"]').length,
    ),
  ).toBe(0);
  const starts = await deviceRowNameStarts(page);
  expect(Object.keys(starts)).toEqual(
    expect.arrayContaining(['Scale', 'Refractometer', 'Known devices']),
  );
  for (const [row, start] of Object.entries(starts)) {
    expect(start, row).toBeCloseTo(starts['Scale'], 0);
  }

  await openFromProfile(page, 'Fields');
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  const tiles = await rowPictureSizes(page);
  expect(tiles.length).toBeGreaterThan(0);
  expect(
    tiles.every((size) => size === 40),
    tiles.join(', '),
  ).toBe(true);
});

test('a graph colour is stored and reset after the question', async ({
  page,
}) => {
  // The checks with axe of this long page take most of the time of a usual test.
  test.slow();
  await startOnSettings(page, undefined, 'Devices');
  await openDevicePage(page, 'Live graph');
  const before = (await storedSettings(page)).graph_colors as Record<
    string,
    { active: { light: string } }
  >;
  const original = before.weight.active.light;

  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Weight', exact: true }).click();
  const colour = page.locator(
    'ion-accordion[value="weight"] input[type=color]',
  );
  await expect(colour).toHaveCount(4);
  await colour.first().fill('#123456');
  // Stored when the field is left.
  await colour.first().blur();
  const weightColour = async () =>
    (
      (await storedSettings(page)).graph_colors as Record<
        string,
        { active: { light: string } }
      >
    ).weight.active.light;
  await expect.poll(weightColour).toBe('#123456');

  await page
    .getByRole('button', { name: 'Reset colors: Weight', exact: true })
    .click();
  const question = page.getByRole('alertdialog', { name: 'Are you sure?' });
  await question.getByRole('button', { name: 'No' }).click();
  await dialogsClosed(page);
  expect(await weightColour()).toBe('#123456');

  await page
    .getByRole('button', { name: 'Reset colors: Weight', exact: true })
    .click();
  await question.getByRole('button', { name: 'Yes' }).click();
  await dialogsClosed(page);
  await expect.poll(weightColour).toBe(original);
});

test('connecting a scale in the browser ends in a search that finds nothing', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Devices');
  await openDevicePage(page, 'Scale');
  const scale = devicePage(page);
  await scale.getByRole('button', { name: 'Connect', exact: true }).click();
  await searchFindsNothing(page);
  await dialogsClosed(page);

  expect(await storedSetting(page, 'scale_id')()).toBe('');
  await expect(
    scale.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
});

test('a saved scale offers Connect, not Disconnect, and is forgotten from the sheet of its page at once, the pressure device stays', async ({
  page,
}) => {
  await startOnSettings(page, withScaleAndPressureDevice, 'Devices');
  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: 'DECENT, EE01', exact: true })
    .click();
  const scale = devicePage(page);
  await expect(
    scale.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
  await expect(
    scale.getByRole('button', { name: 'Disconnect', exact: true }),
  ).toHaveCount(0);

  await scale
    .getByRole('button', {
      name: 'DECENT, EE01, not connected, Rename · Forget',
    })
    .click();
  const sheet = page.getByRole('dialog', { name: 'DECENT' });
  await expect(sheet).toBeVisible();
  // The whole id only here.
  await expect(
    page.getByText('AA:BB:CC:DD:EE:01', { exact: true }),
  ).toBeVisible();
  // Not connected: forgotten without a question; the brews stay.
  await page.getByRole('menuitem', { name: 'Forget Brews stay' }).click();
  await dialogsClosed(page);
  await expect(toast(page, 'DECENT · EE01 forgotten')).toBeVisible();
  // Back on the scale page, which offers to connect a scale again, with focus on it.
  await expect(page).toHaveURL(/\/geraete\/waage(\?|$)/);
  await expect(devicePage(page)).toHaveCount(1);
  await expect(
    devicePage(page).getByRole('button', { name: 'Connect', exact: true }),
  ).toBeFocused();
  await expect
    .poll(async () => {
      const settings = await storedSettings(page);
      return [
        settings.scale_id,
        settings.scale_type,
        settings.pressure_id,
        settings.pressure_type,
      ];
    })
    .toEqual(['', null, 'AA:BB:CC:DD:EE:02', 'POPSICLE']);

  await backToDevices(page);
  await openDevicePage(page, 'Pressure sensor');
  await expect(
    devicePage(page).getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', {
      name: 'Disconnect',
      exact: true,
    }),
  ).toHaveCount(0);

  await page.reload();
  await openDevicePage(page, 'Scale');
  await expect(
    devicePage(page).getByRole('list', { name: 'Known devices' }),
  ).toHaveCount(0);
});

test('the device menu of the brew form disconnects and connects devices', async ({
  page,
}) => {
  await startOnSettings(page, withScaleAndPressureDevice, 'Devices');
  await page.getByRole('tab', { name: mainTabName('Brews') }).click();
  await openAddBrew(page);
  await fillBrewField(page, 'Grind Setting', '17.5');
  await page.getByRole('button', { name: 'Brew options' }).click();

  const menu = page.locator('app-settings-popover-bluetooth-actions ion-item');
  // Connected devices first, then the ones to connect.
  await expect(menu).toHaveText([
    'Disconnect scale',
    'Disconnect pressure',
    'Connect temperature',
    'Connect refractometer',
  ]);

  await page.getByRole('button', { name: 'Disconnect scale' }).click();
  // The menu stays open and shows the scale to connect.
  await expect(menu).toHaveText([
    'Disconnect pressure',
    'Connect scale',
    'Connect temperature',
    'Connect refractometer',
  ]);
  await expect
    .poll(async () => {
      const settings = await storedSettings(page);
      return [settings.scale_id, settings.scale_type, settings.pressure_id];
    })
    .toEqual(['', null, 'AA:BB:CC:DD:EE:02']);

  await page.getByRole('button', { name: 'Connect temperature' }).click();
  await searchFindsNothing(page);
  await expect(menu).toHaveText([
    'Disconnect pressure',
    'Connect scale',
    'Connect temperature',
    'Connect refractometer',
  ]);
  expect(await storedSetting(page, 'temperature_id')()).toBe('');

  // The search lay over the brew, whose values stay.
  await pressHardwareBack(page);
  await expect(menu).toHaveCount(0);
  await expect(brewField(page, 'Grind Setting')).toHaveValue('17.5');
});

/**
 * A Bluetooth plugin that is on and whose scans find nothing; it notes
 * connecting and disconnecting in `window.__bluetoothCalls`.
 */
async function bluetoothOnFindingNothing(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: string[] = [];
    const note = (call: string) => () => {
      calls.push(call);
      return Promise.resolve();
    };
    let scanning = false;
    const setScanning = (now: boolean) => {
      scanning = now;
    };
    Object.defineProperty(window, '__bluetoothCalls', { value: calls });
    Object.defineProperty(window, '__bluetoothScanning', {
      get: () => scanning,
    });
    Object.defineProperty(window, 'ble', {
      configurable: true,
      value: {
        startScanWithOptions: () => setScanning(true),
        connect: note('connect'),
        autoConnect: note('connect'),
        withPromises: {
          isEnabled: () => Promise.resolve(),
          stopScan: () => Promise.resolve(setScanning(false)),
          disconnect: note('disconnect'),
        },
      },
    });
  });
}

function bluetoothCalls(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __bluetoothCalls: string[] }).__bluetoothCalls,
  );
}

/** Whether a scan of the phone runs, which costs battery. */
function bluetoothScans(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      (window as unknown as { __bluetoothScanning: boolean })
        .__bluetoothScanning,
  );
}

function labelCutOff(radio: Locator): Promise<boolean> {
  return radio.evaluate((element) =>
    [
      element.shadowRoot!.querySelector('[part="label"]')!,
      element.querySelector('.chooser-name')!,
    ].some((part) => part.scrollWidth > part.clientWidth),
  );
}

/** Longer than a phone is wide. */
const LONG_NAME = 'LUNAR-123-beside-the-espresso-machine-in-the-kitchen';

function withKnownScales(settings: StoredSettings): void {
  settings.scale_id = 'AA:BB:CC:DD:EE:01';
  settings.scale_type = 'DECENT';
  settings.known_bluetooth_devices = [
    {
      kind: 'SCALE',
      type: 'DECENT',
      id: 'AA:BB:CC:DD:EE:01',
      name: 'Decent Scale',
      label: '',
      last_connected: 0,
      platform: '',
    },
    {
      kind: 'SCALE',
      type: 'LUNAR',
      id: 'AA:BB:CC:DD:EE:03',
      name: LONG_NAME,
      label: '',
      last_connected: Math.floor(BREW_TEST_START.getTime() / 1000) - 86_400,
      platform: '',
    },
  ];
}

test('the known scales come first, picking one only selects it, and one not found is offline', async ({
  page,
}) => {
  await bluetoothOnFindingNothing(page);
  await startOnSettings(page, withKnownScales, 'Devices');
  await openDevicePage(page, 'Scale');
  // The chooser opens from the page of the scale in use, to switch it.
  await devicePage(page)
    .getByRole('button', { name: 'Decent Scale, EE01', exact: true })
    .click();
  await devicePage(page)
    .getByRole('button', { name: 'Switch device', exact: true })
    .click();

  const chooser = page.getByRole('dialog', {
    name: 'Search Bluetooth devices',
  });
  await expect(chooser).toBeVisible();
  const known = page.getByRole('radiogroup', { name: 'Known devices' });
  const scales = known.getByRole('radio');
  await expect(scales).toHaveCount(2);
  // The scale in use first, then the others by their last connection: name and
  // the end of the id, no type, no date and no whole id.
  await expect(scales.first()).toHaveAccessibleName('Decent Scale, EE01');
  await expect(scales.nth(1)).toHaveAccessibleName(`${LONG_NAME}, EE03`);
  await expect(known).not.toContainText('last connected');
  await expect(known).not.toContainText('AA:BB');
  // Ionic cuts a radio label off at one line; each entry stays readable in full.
  for (const scale of await scales.all()) {
    expect(await labelCutOff(scale)).toBe(false);
  }
  const connect = page.getByRole('button', { name: 'Connect', exact: true });
  await expect(connect).toBeDisabled();
  // The start connection of the app tries the scale in use once; the chooser waits for it.
  await startConnectionOver(page);
  await expect.poll(() => bluetoothCalls(page)).toEqual(['connect']);
  const atStart = ['connect'];

  // The arrow keys only move the selection.
  await scales.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(scales.nth(1)).toBeChecked();
  const switchTo = page.getByRole('button', { name: 'Switch', exact: true });
  await expect(switchTo).toBeEnabled();
  expect(await bluetoothCalls(page)).toEqual(atStart);
  expect(await storedSetting(page, 'scale_id')()).toBe('AA:BB:CC:DD:EE:01');

  await switchTo.click();
  // Scoped to the dialog: the live announcer repeats the same text for screen readers.
  await expect(
    page
      .locator('app-bluetooth-device-chooser-popover')
      .getByText(`Searching for ${LONG_NAME} · EE03 …`),
  ).toBeVisible();
  await page.clock.fastForward(20_000);

  const offline = page.getByRole('alertdialog', {
    name: `${LONG_NAME} · EE03 not found. On and nearby?`,
  });
  await expect(offline).toBeVisible();
  await expect(
    offline.getByRole('button', { name: 'Try again' }),
  ).toBeVisible();
  // Nothing was connected or disconnected, and the scale in use stays.
  expect(await bluetoothCalls(page)).toEqual(atStart);
  expect(await storedSetting(page, 'scale_id')()).toBe('AA:BB:CC:DD:EE:01');

  await offline.getByRole('button', { name: 'Cancel' }).click();
  await expect(offline).toHaveCount(0);
  // The card went with its button: the focus is on the device it was about.
  await expect(scales.nth(1)).toBeFocused();
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
});

test('the search is a sheet as high as what it holds; Back, a tap beside it and a swipe end it as Close does', async ({
  page,
}) => {
  // The sign of the search stands still then, so the sheet is measured at rest.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await bluetoothOnFindingNothing(page);
  await startOnSettings(page, undefined, 'Devices');
  await openDevicePage(page, 'Scale');
  const connect = devicePage(page).getByRole('button', {
    name: 'Connect',
    exact: true,
  });
  const head = page.getByRole('heading', {
    level: 1,
    name: 'Search Bluetooth devices',
  });
  const ways: Record<string, () => Promise<void>> = {
    Close: () => page.getByRole('button', { name: 'Close' }).click(),
    Back: () => pressHardwareBack(page),
    'a tap beside it': () => page.mouse.click(20, 20),
    'a swipe': async () => {
      const { x, y } = (await head.boundingBox())!;
      await page.mouse.move(x + 20, y + 10);
      await page.mouse.down();
      await page.mouse.move(x + 20, y + 400, { steps: 12 });
      await page.mouse.up();
    },
  };
  for (const [way, end] of Object.entries(ways)) {
    await connect.click();
    await startConnectionOver(page);
    await expect.poll(() => bluetoothScans(page), way).toBe(true);
    await expect(head).toBeFocused();

    const screen = page.viewportSize()!;
    const { left, width, top, bottom } = await measureSheet(page);
    expect([left, width, Math.round(bottom)]).toEqual([
      0,
      screen.width,
      screen.height,
    ]);
    expect(bottom - top).toBeLessThan(screen.height / 2);

    await end();
    await dialogsClosed(page);
    await expect.poll(() => bluetoothScans(page), way).toBe(false);
    await expect(connect).toBeVisible();
  }
});

function withKnownThermometers(settings: StoredSettings): void {
  settings.temperature_id = 'AA:BB:CC:DD:EE:11';
  settings.temperature_type = 'MEATER';
  settings.known_bluetooth_devices = [
    {
      kind: 'TEMPERATURE',
      type: 'MEATER',
      id: 'AA:BB:CC:DD:EE:11',
      name: 'MEATER 1',
      label: '',
      last_connected: 0,
      platform: '',
    },
    {
      kind: 'TEMPERATURE',
      type: 'MEATER',
      id: 'AA:BB:CC:DD:EE:12',
      name: 'MEATER 2',
      label: 'Kitchen',
      last_connected: Math.floor(BREW_TEST_START.getTime() / 1000) - 86_400,
      platform: '',
    },
  ];
}

/**
 * Waits until the sheet named `name` has opened: at the end of its animation
 * the focus moves to its title, so a key sent before would be lost. The title
 * is looked up on the page: Ionic slots the content into the dialog, so it is
 * no descendant of the element with the dialog role.
 */
async function opened(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name, exact: true }),
  ).toBeFocused();
}

async function knownIds(page: Page): Promise<unknown[]> {
  const settings = await storedSettings(page);
  return (
    settings.known_bluetooth_devices as { id: string; label: string }[]
  ).map(({ id, label }) => [id, label]);
}

test('the known thermometers are renamed and forgotten in their sheet with the keyboard, the one in use is disconnected', async ({
  page,
}) => {
  await bluetoothOnFindingNothing(page);
  await startOnSettings(page, withKnownThermometers, 'Devices');
  await openDevicePage(page, 'Thermometer');
  // The start connection of the app tries the thermometer in use once.
  await expect.poll(() => bluetoothCalls(page)).toEqual(['connect']);

  const known = page.getByRole('list', { name: 'Known devices' });
  const devices = known.getByRole('listitem');
  await expect(devices).toHaveCount(2);
  // The status card above names the state of the one in use.
  await expect(devices.first()).toHaveText(/^\s*MEATER 1\s*EE11\s*$/);
  await expect(devices.nth(1)).toHaveText(/^\s*Kitchen\s*EE12\s*$/);
  const results = await axe(page).include('app-known-devices').analyze();
  expect(results.violations.map(({ id }) => id)).toEqual([]);

  // Renaming with the keyboard: the row opens its sheet, which has a named field.
  await page.getByRole('button', { name: 'MEATER 1, EE11' }).press('Enter');
  await opened(page, 'MEATER 1');
  await page.getByRole('menuitem', { name: 'Rename' }).press('Enter');
  const field = page.getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill('Grill');
  await field.press('Enter');
  await dialogsClosed(page);
  await expect(devices.first()).toContainText('Grill');
  await expect
    .poll(() => knownIds(page))
    .toEqual([
      ['AA:BB:CC:DD:EE:11', 'Grill'],
      ['AA:BB:CC:DD:EE:12', 'Kitchen'],
    ]);

  // Forgetting a device that is not connected asks nothing; Undo is offered.
  await page.getByRole('button', { name: 'Kitchen, EE12' }).press('Enter');
  await opened(page, 'Kitchen');
  await page
    .getByRole('menuitem', { name: 'Forget Brews stay' })
    .press('Enter');
  await dialogsClosed(page);
  await expect(devices).toHaveCount(1);
  await expect(toast(page, 'Kitchen · EE12 forgotten')).toBeVisible();
  // Focus goes to the device now at its place.
  await expect(page.getByRole('button', { name: 'Grill, EE11' })).toBeFocused();

  // The thermometer in use is offline: forgotten at once as well, and
  // forgetting still stops its connecting by its id.
  await page.getByRole('button', { name: 'Grill, EE11' }).press('Enter');
  await opened(page, 'Grill');
  await page
    .getByRole('menuitem', { name: 'Forget Brews stay' })
    .press('Enter');
  await dialogsClosed(page);
  await expect(known).toHaveCount(0);
  const connect = devicePage(page).getByRole('button', {
    name: 'Connect',
    exact: true,
  });
  await expect(connect).toBeFocused();
  await expect
    .poll(() => bluetoothCalls(page))
    .toEqual(['connect', 'disconnect']);
  await expect
    .poll(async () => {
      const settings = await storedSettings(page);
      return [
        settings.temperature_id,
        settings.temperature_type,
        settings.known_bluetooth_devices,
      ];
    })
    .toEqual(['', null, []]);
});
