import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe, doubleTextSize, expectNoAxeViolations } from './support/axe';
import { dialogsClosed } from './support/beans';
import { BREW_TEST_START, openAddBrew } from './support/brew-form';
import { addSanremo } from './support/brew-methods';
import { startWithFirstBrew } from './support/first-brew';
import { logPage } from './support/info';
import { measureLayout } from './support/layout';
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
  const waiting = chooser.getByText(
    'The saved devices are being connected after the start …',
  );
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
  const notOn = page.getByRole('alertdialog').filter({
    hasText: 'Bluetooth not activated, please activate to work properly',
  });
  await expect(notOn).toBeVisible();
  await notOn.getByRole('button', { name: 'Ok' }).click();

  // Only the dialog on top is in the accessibility tree, so its controls are found on the page.
  await expect(
    page.getByRole('dialog', { name: 'Search Bluetooth Devices' }),
  ).toBeVisible();
  const chooser = page.locator('app-bluetooth-device-chooser-popover');
  await expect(
    chooser.getByText(
      /^Bluetooth is turned off or BeanConqueror may not use it\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Close' }).click();
}

/** Nothing scrolls sideways: the page and its content fit the width. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  expect((await measureLayout(page)).overflowing).toEqual([]);
}

test('the devices group lists the devices by kind and opens a page per device', async ({
  page,
}) => {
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
    'Machines',
    'For all devices',
  ]);
  await expect(
    group.getByRole('button', { name: /^Scale/ }),
  ).toHaveAccessibleName(/saved, not connected/);
  await expect(
    group.getByRole('button', { name: /^Thermometer/ }),
  ).toHaveAccessibleName(/Not set up/);
  await expect(group.getByText('No machine connected')).toBeVisible();
  await expect(
    group.getByRole('switch', { name: /^Bluetooth log file active/ }),
  ).not.toBeChecked();
  await expectNoAxeViolations(page);

  // The scale is listed; saved, not connected, its page offers only to connect it.
  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: 'DECENT, for everything, not connected' })
    .click();
  await expect(
    devicePage(page).getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
  await expect(
    devicePage(page).getByRole('button', { name: 'Disconnect', exact: true }),
  ).toHaveCount(0);
  await expectNoAxeViolations(page);
  await devicePage(page)
    .getByRole('button', { name: 'Back', exact: true })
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
  await switchOn(
    page.getByRole('switch', {
      name: 'Keep scale connected even when app is in the background',
    }),
  );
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
    bluetooth_scale_stay_connected: true,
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
  await expect(
    page.getByRole('switch', {
      name: 'Keep scale connected even when app is in the background',
    }),
  ).toBeChecked();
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

test('a device page centres its title, starts its rows at one edge in one size, folds the expert values into one card and shows its sliders in the accent', async ({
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
  expect(Math.abs(scale.titleOffset)).toBeLessThanOrEqual(1);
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
  for (const [row, each] of Object.entries(scale.labelSizes)) {
    expect(each, row).toBe(size);
  }

  await backToDevices(page);
  await openDevicePage(page, 'Live graph');
  const graph = await devicePageLayout(page);
  expect(Math.abs(graph.titleOffset)).toBeLessThanOrEqual(1);
  await expect
    .poll(async () => (await devicePageLayout(page)).slidersInAccent)
    .toBe(true);
  for (const [row, each] of Object.entries(graph.labelSizes)) {
    expect(each, row).toBe(size);
  }
});

test('the devices group starts the names of devices and machines at one edge, the method tiles of Fields stay 40', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    addSanremo(data);
  });
  await openSettings(page, 'Devices');
  await expect(
    settingsPage(page).getByRole('button', { name: /^Sanremo YOU/ }),
  ).toBeVisible();
  const starts = await deviceRowNameStarts(page);
  expect(Object.keys(starts)).toContain('Sanremo YOU');
  expect(Object.keys(starts)).toContain('Scale');
  for (const [row, start] of Object.entries(starts)) {
    expect(start, row).toBeCloseTo(starts['Scale'], 0);
  }
  // The column of the device symbols is the devices group's own: list tiles keep 40.
  expect(await rowPictureSizes(page)).toContain(34);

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

test('a saved scale offers Connect, not Disconnect, and is forgotten on its page, the pressure device stays', async ({
  page,
}) => {
  await startOnSettings(page, withScaleAndPressureDevice, 'Devices');
  await openDevicePage(page, 'Scale');
  await devicePage(page)
    .getByRole('button', { name: 'DECENT, for everything, not connected' })
    .click();
  const scale = devicePage(page);
  await expect(
    scale.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
  await expect(
    scale.getByRole('button', { name: 'Disconnect', exact: true }),
  ).toHaveCount(0);

  await scale.getByRole('button', { name: 'Forget DECENT' }).click();
  await page
    .getByRole('alertdialog', { name: 'Forget device?' })
    .getByRole('button', { name: 'Yes' })
    .click();
  await dialogsClosed(page);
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
    Object.defineProperty(window, '__bluetoothCalls', { value: calls });
    Object.defineProperty(window, 'ble', {
      configurable: true,
      value: {
        startScanWithOptions: () => undefined,
        connect: note('connect'),
        autoConnect: note('connect'),
        withPromises: {
          isEnabled: () => Promise.resolve(),
          stopScan: () => Promise.resolve(),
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

function labelCutOff(radio: Locator): Promise<boolean> {
  return radio.evaluate((element) => {
    const label = element.shadowRoot!.querySelector('[part="label"]')!;
    return label.scrollWidth > label.clientWidth;
  });
}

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
      name: 'LUNAR-123',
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
    .getByRole('button', { name: /^Decent Scale, for everything/ })
    .click();
  await devicePage(page)
    .getByRole('button', { name: 'Switch device', exact: true })
    .click();

  const chooser = page.getByRole('dialog', {
    name: 'Search Bluetooth Devices',
  });
  await expect(chooser).toBeVisible();
  const known = page.getByRole('radiogroup', { name: 'Known devices' });
  const scales = known.getByRole('radio');
  await expect(scales).toHaveCount(2);
  // The scale in use first, then the others by their last connection.
  await expect(scales.first()).toHaveAccessibleName(/^Decent Scale, DECENT/);
  await expect(scales.nth(1)).toHaveAccessibleName(/^LUNAR-123, LUNAR/);
  await expect(known).toContainText('last connected: unknown');
  await expect(known).toContainText('last connected on');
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
      .getByText('Searching for LUNAR-123 …'),
  ).toBeVisible();
  await page.clock.fastForward(20_000);

  const offline = page.getByRole('alertdialog', {
    name: 'LUNAR-123 is offline. Please move within range or switch it on.',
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
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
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
 * Waits until the dialog has opened: at the end of its animation Ionic moves
 * the focus to the dialog, so a key sent before would be lost.
 */
async function opened(dialog: Locator): Promise<void> {
  await expect(dialog).toBeFocused();
}

async function knownIds(page: Page): Promise<unknown[]> {
  const settings = await storedSettings(page);
  return (
    settings.known_bluetooth_devices as { id: string; label: string }[]
  ).map(({ id, label }) => [id, label]);
}

test('the known thermometers are renamed and forgotten with the keyboard, the one in use is disconnected', async ({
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
  await expect(devices.first()).toContainText('MEATER 1, MEATER');
  await expect(devices.first()).toContainText('not connected');
  await expect(devices.first()).toContainText('last connected: unknown');
  await expect(devices.nth(1)).toContainText('Kitchen, MEATER');
  await expect(devices.nth(1)).toContainText('last connected on');
  const results = await axe(page).include('app-known-devices').analyze();
  expect(results.violations.map(({ id }) => id)).toEqual([]);

  // Renaming with the keyboard: the dialog has a named field.
  const rename = page.getByRole('button', { name: 'Rename MEATER 1' });
  await rename.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Rename device' });
  await opened(dialog);
  const field = dialog.getByRole('textbox', { name: 'Name of the device' });
  await field.fill('Grill');
  await dialog.getByRole('button', { name: 'Save' }).press('Enter');
  await dialogsClosed(page);
  await expect(devices.first()).toContainText('Grill, MEATER');
  await expect
    .poll(() => knownIds(page))
    .toEqual([
      ['AA:BB:CC:DD:EE:11', 'Grill'],
      ['AA:BB:CC:DD:EE:12', 'Kitchen'],
    ]);

  // Tab goes from Rename to Forget of the same device.
  await page.getByRole('button', { name: 'Rename Kitchen' }).focus();
  await page.keyboard.press('Tab');
  const forgetKitchen = page.getByRole('button', { name: 'Forget Kitchen' });
  await expect(forgetKitchen).toBeFocused();
  await page.keyboard.press('Enter');
  const question = page.getByRole('alertdialog', { name: 'Forget device?' });
  await opened(question);
  await question.getByRole('button', { name: 'No' }).press('Enter');
  await dialogsClosed(page);
  await expect(devices).toHaveCount(2);

  await forgetKitchen.press('Enter');
  await opened(question);
  await question.getByRole('button', { name: 'Yes' }).press('Enter');
  await dialogsClosed(page);
  await expect(devices).toHaveCount(1);
  // Focus goes to the device now at its place.
  await expect(
    page.getByRole('button', { name: 'Rename Grill' }),
  ).toBeFocused();

  // The thermometer in use is offline: the question says nothing of disconnecting,
  // forgetting still stops its connecting by its id.
  await page.getByRole('button', { name: 'Forget Grill' }).press('Enter');
  await opened(question);
  await expect(question).toContainText(
    'Grill is removed from the known devices.',
  );
  await question.getByRole('button', { name: 'Yes' }).press('Enter');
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
