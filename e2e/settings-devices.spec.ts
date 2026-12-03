import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe } from './support/axe';
import { dialogsClosed } from './support/beans';
import { BREW_TEST_START, openAddBrew } from './support/brew-form';
import {
  moveSlider,
  openSettings,
  showSettingsTab,
  startOnSettings,
  storedSetting,
  storedSettings,
  switchOn,
  type StoredSettings,
} from './support/settings';
import { mainTabName } from './support/texts';

/**
 * The Bluetooth tabs of the settings and the device menu of the brew form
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

test('the device tabs store their switches and sliders and keep them after a restart', async ({
  page,
}) => {
  await startOnSettings(page);

  await showSettingsTab(page, 'Bluetooth scale');
  await switchOn(
    page.getByRole('checkbox', {
      name: 'Keep scale connected even when app is in the background',
    }),
  );
  const startWeight = page.getByRole('slider', {
    name: 'Start the timer at this weight',
  });
  await expect(startWeight).toHaveCount(0);
  await switchOn(
    page.getByRole('checkbox', { name: 'Start timer automatically?' }),
  );
  await expect(startWeight).toBeVisible();
  const firstDrip = page.getByRole('slider', { name: 'First drip threshold' });
  await moveSlider(firstDrip, 'ArrowRight', 1);
  await expect(page.getByText('>= 0.2g', { exact: true })).toBeVisible();

  await showSettingsTab(page, 'Pressure device');
  const pressure = page.getByRole('slider', { name: 'Threshold pressure' });
  await expect(pressure).toHaveCount(0);
  await switchOn(
    page.getByRole('checkbox', {
      name: 'Start timer with predefined pressure',
    }),
  );
  await expect(pressure).toBeVisible();

  await showSettingsTab(page, 'Temperature device');
  await switchOn(
    page.getByRole('checkbox', {
      name: 'Start timer with predefined temperature',
    }),
  );
  const temperature = page.getByRole('slider', {
    name: 'Threshold temperature',
  });
  // In steps of 0.1 degrees.
  await moveSlider(temperature, 'ArrowRight', 1);
  await expect(temperature).toHaveAttribute('aria-valuenow', '92.1');

  await showSettingsTab(page, 'Refractometer device');
  await switchOn(page.getByRole('checkbox', { name: /^Auto Test/ }));
  // Single is the only test type.
  await expect(
    page.getByRole('button', { name: 'Test type, Single', exact: true }),
  ).toBeVisible();

  const expected = {
    bluetooth_scale_stay_connected: true,
    bluetooth_scale_listening_threshold_active: true,
    bluetooth_scale_first_drip_threshold: 0.2,
    pressure_threshold_active: true,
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
  await openSettings(page);
  await showSettingsTab(page, 'Bluetooth scale');
  await expect(
    page.getByRole('checkbox', {
      name: 'Keep scale connected even when app is in the background',
    }),
  ).toBeChecked();
  await expect(startWeight).toBeVisible();
  await expect(page.getByText('>= 0.2g', { exact: true })).toBeVisible();
  await showSettingsTab(page, 'Temperature device');
  await expect(temperature).toHaveAttribute('aria-valuenow', '92.1');
  await showSettingsTab(page, 'Refractometer device');
  await expect(
    page.getByRole('checkbox', { name: /^Auto Test/ }),
  ).toBeChecked();
});

test('a graph colour is stored and reset after the question', async ({
  page,
}) => {
  await startOnSettings(page);
  await showSettingsTab(page, 'Bluetooth scale');
  const before = (await storedSettings(page)).graph_colors as Record<
    string,
    { active: { light: string } }
  >;
  const original = before.weight.active.light;

  await page.getByRole('button', { name: /^Weight Reset colors/ }).click();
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
  await startOnSettings(page);
  await showSettingsTab(page, 'Bluetooth scale');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await searchFindsNothing(page);
  await dialogsClosed(page);

  expect(await storedSetting(page, 'scale_id')()).toBe('');
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
});

test('a connected scale is forgotten with Disconnect, the pressure device stays', async ({
  page,
}) => {
  await startOnSettings(page, withScaleAndPressureDevice);
  await showSettingsTab(page, 'Bluetooth scale');
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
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

  await showSettingsTab(page, 'Pressure device');
  await expect(
    page.getByRole('button', { name: 'Disconnect', exact: true }),
  ).toBeVisible();

  await page.reload();
  await openSettings(page);
  await showSettingsTab(page, 'Bluetooth scale');
  await expect(
    page.getByRole('button', { name: 'Connect', exact: true }),
  ).toBeVisible();
});

test('the device menu of the brew form disconnects and connects devices', async ({
  page,
}) => {
  await startOnSettings(page, withScaleAndPressureDevice);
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
  await startOnSettings(page, withKnownScales);
  await showSettingsTab(page, 'Bluetooth scale');
  await page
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
  await startOnSettings(page, withKnownThermometers);
  await showSettingsTab(page, 'Temperature device');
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

  // The thermometer in use is offline; forgetting it still disconnects it by its id.
  await page.getByRole('button', { name: 'Forget Grill' }).press('Enter');
  await opened(question);
  await expect(question).toContainText(
    'Grill is disconnected and removed from the known devices.',
  );
  await question.getByRole('button', { name: 'Yes' }).press('Enter');
  await dialogsClosed(page);
  await expect(known).toHaveCount(0);
  const connect = page.getByRole('button', { name: 'Connect', exact: true });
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
