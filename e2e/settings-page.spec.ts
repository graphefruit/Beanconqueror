import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { headingOutline } from './support/headings';
import {
  choose,
  moveSlider,
  openSettings,
  SETTINGS_TABS,
  settingsTab,
  showSettingsTab,
  startOnSettings,
  storedSettings,
  switchOff,
  switchOn,
  type SettingsTab,
  type StoredSettings,
} from './support/settings';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * How the settings page works today: its tabs and sections, and for each section a switch, a
 * choice, a slider or a text field that is stored at once and still set after a restart. The
 * Bluetooth tabs are in settings-devices.spec.ts, import and export in settings-data.spec.ts and
 * import-backup.spec.ts, the spoken values in speech-settings.spec.ts.
 */

/** The section headings of each tab, below the page title. */
const SECTIONS: Record<SettingsTab, string[]> = {
  General: [
    'Transfer Data',
    'General settings',
    'Manage features',
    'Manage archive',
    'Manage statistics',
    'Visualizer',
    'Brew by Weight Webhook',
    'Text to speech',
    'Haptic feedback',
    'AI Bean Import',
  ],
  'Bluetooth scale': [
    'Bluetooth scale',
    'Show graphs for filter',
    'Show graphs for espresso',
    'Define the starting axes of the graph Set the starting size of the axes for both filter and espresso.',
    'Time axis at the start The graph starts with this many seconds and compresses as the brew goes on.',
    'Graph colors',
  ],
  'Pressure device': [
    'Pressure device',
    'Define the axes for the pressure graph Set the starting and end size of the axes for pressure',
  ],
  'Temperature device': ['Temperature device'],
  'Refractometer device': ['Refractometer device'],
};

/** The stored values of `keys`, nested ones as `parent.child`. */
async function stored(
  page: Page,
  keys: string[],
): Promise<Record<string, unknown>> {
  const settings = await storedSettings(page);
  return Object.fromEntries(
    keys.map((key) => [
      key,
      key
        .split('.')
        .reduce<unknown>(
          (value, part) => (value as StoredSettings | undefined)?.[part],
          settings,
        ),
    ]),
  );
}

/**
 * Ionic's scroll assist briefly shows a disabled copy of a focused input with the same name; the
 * user only ever types into the enabled one.
 */
function textField(page: Page, name: string | RegExp) {
  return page.getByRole('textbox', { name, disabled: false });
}

async function restart(page: Page): Promise<void> {
  await page.reload();
  await openSettings(page);
}

test('the tabs show their sections in order, the general tab first', async ({
  page,
}) => {
  await startOnSettings(page);
  const tabs = page.locator('settings').getByRole('tab');
  await expect(tabs).toHaveCount(SETTINGS_TABS.length);
  for (const [index, name] of SETTINGS_TABS.entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(name);
  }

  for (const tab of SETTINGS_TABS) {
    await showSettingsTab(page, tab);
    await expect(page.getByRole('tabpanel', { name: tab })).toBeVisible();
    await expect
      .poll(() => headingOutline(page))
      .toEqual([
        { level: 1, name: 'Settings' },
        ...SECTIONS[tab].map((name) => ({ level: 2, name })),
      ]);
  }

  // The tab shown is not kept: the page opens on the general tab again.
  await page.locator('settings ion-back-button').click();
  await openSettings(page);
});

test('general settings are stored at once and kept after a restart', async ({
  page,
}) => {
  await startOnSettings(page);
  await switchOn(
    page.getByRole('checkbox', { name: 'Keep display active while brewing' }),
  );
  await choose(page, 'Starting Page', 'Beans');
  await choose(page, 'Date format', 'YYYY-MM-DD');
  await choose(page, 'Currency', 'USD ($)');
  const quality = page.getByRole('slider', { name: 'Image quality' });
  await moveSlider(quality, 'ArrowLeft', 2);
  await expect(quality).toHaveAttribute('aria-valuenow', '98');
  await expect(page.getByText('98%', { exact: true })).toBeVisible();

  const expected = {
    wake_lock: true,
    startup_view: '3',
    date_format: 'YYYY-MM-DD',
    currency: 'USD',
    image_quality: 98,
  };
  await expect
    .poll(() => stored(page, Object.keys(expected)))
    .toEqual(expected);

  await page.reload();
  // The app starts on the chosen page.
  await expect(
    page.getByRole('tab', { name: mainTabName('Beans') }),
  ).toHaveAttribute('aria-selected', 'true');
  await openSettings(page);
  await expect(
    page.getByRole('checkbox', { name: 'Keep display active while brewing' }),
  ).toBeChecked();
  await expect(
    page.getByRole('button', { name: 'Starting Page, Beans', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Date format, YYYY-MM-DD', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Currency, USD ($)', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('slider', { name: 'Image quality' }),
  ).toHaveAttribute('aria-valuenow', '98');
});

test('feature, archive and statistics settings are stored and kept after a restart', async ({
  page,
}) => {
  await startOnSettings(page);
  const freezing = () =>
    page.getByRole('checkbox', { name: 'Activate bean freezing' });
  const archivedBeans = () =>
    page.getByRole('checkbox', { name: 'Show archived beans', exact: true });
  const statisticsGrinders = () =>
    page.getByRole('checkbox', {
      name: 'Show archived grinders, Manage statistics',
    });
  await switchOn(freezing());
  await switchOff(archivedBeans());
  await choose(page, 'Bean date field', 'Roast date');
  await switchOff(statisticsGrinders());
  // The archive switch of the same name is a switch of its own.
  await expect(
    page.getByRole('checkbox', { name: 'Show archived grinders', exact: true }),
  ).toBeChecked();

  const expected = {
    freeze_coffee_beans: true,
    show_archived_beans: false,
    show_archived_mills: true,
    'statistics.bean_date_field': 'ROAST',
    'statistics.show_archived_mills': false,
  };
  await expect
    .poll(() => stored(page, Object.keys(expected)))
    .toEqual(expected);

  await restart(page);
  await expect(freezing()).toBeChecked();
  await expect(archivedBeans()).not.toBeChecked();
  await expect(
    page.getByRole('button', {
      name: 'Bean date field, Roast date',
      exact: true,
    }),
  ).toBeVisible();
  await expect(statisticsGrinders()).not.toBeChecked();
});

test('switches that bring further fields: timer delays, milliseconds and haptic feedback', async ({
  page,
}) => {
  await startOnSettings(page);
  const delay = page.getByRole('slider', { name: 'Start brew delay' });
  await expect(delay).toHaveCount(0);
  await switchOn(page.getByRole('checkbox', { name: 'Start brew delay' }));
  await moveSlider(delay, 'ArrowRight', 2);
  await expect(delay).toHaveAttribute('aria-valuenow', '3');

  await switchOn(page.getByRole('checkbox', { name: 'Milliseconds?' }));
  await choose(page, 'How many decimal points should be displayed?', '1');

  const brewStart = page.getByRole('checkbox', {
    name: 'Vibrate on brew start',
  });
  await expect(brewStart).toHaveCount(0);
  await switchOn(
    page.getByRole('checkbox', { name: 'Activate haptic feedback' }),
  );
  await expect(
    page.getByRole('checkbox', { name: /^Vibrate on / }),
  ).toHaveCount(3);
  await switchOn(brewStart);

  const expected = {
    brew_timer_start_delay_active: true,
    brew_timer_start_delay_time: 3,
    brew_milliseconds: true,
    brew_milliseconds_leading_digits: 1,
    haptic_feedback_active: true,
    haptic_feedback_brew_started: true,
    haptic_feedback_brew_stopped: false,
  };
  await expect
    .poll(() => stored(page, Object.keys(expected)))
    .toEqual(expected);

  await restart(page);
  await expect(delay).toHaveAttribute('aria-valuenow', '3');
  await expect(
    page.getByRole('button', {
      name: 'How many decimal points should be displayed?, 1',
      exact: true,
    }),
  ).toBeVisible();
  await expect(brewStart).toBeChecked();

  // Switched off, the fields leave again and their values stay stored.
  await switchOff(page.getByRole('checkbox', { name: 'Start brew delay' }));
  await expect(delay).toHaveCount(0);
  await expect
    .poll(() =>
      stored(page, [
        'brew_timer_start_delay_active',
        'brew_timer_start_delay_time',
      ]),
    )
    .toEqual({
      brew_timer_start_delay_active: false,
      brew_timer_start_delay_time: 3,
    });
});

test('Visualizer and webhook fields are stored as typed and kept after a restart', async ({
  page,
  context,
}) => {
  const relay = 'http://192.168.1.20/relay/0?turn=off';
  const fired: string[] = [];
  await context.route('http://192.168.1.20/**', async (route) => {
    fired.push(route.request().url());
    await route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: 'ok',
    });
  });
  await startOnSettings(page);

  await switchOn(page.getByRole('checkbox', { name: 'Activate Visualizer' }));
  await expect(
    page.getByRole('button', {
      name: 'Choose server, Visualizer server',
      exact: true,
    }),
  ).toBeVisible();
  // The address of the Visualizer server is fixed.
  await expect(
    page.getByRole('textbox', { name: 'Server url' }),
  ).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'Server url' })).toHaveValue(
    'https://visualizer.coffee/',
  );
  await textField(page, 'Username').fill('barista');
  await textField(page, 'Password').fill('secret');

  await switchOn(
    page.getByRole('checkbox', {
      name: 'Enable webhook on target weight reached',
    }),
  );
  const url = textField(page, 'Webhook URL');
  await url.fill(relay);
  await url.blur();
  await page.getByRole('button', { name: 'Test Webhook' }).click();
  await expect(toast(page, 'Webhook fired successfully.')).toBeVisible();
  expect(fired).toEqual([relay]);

  await choose(page, 'Authentication', 'Bearer Token');
  await expect(textField(page, /^Bearer/)).toBeVisible();

  const expected = {
    visualizer_active: true,
    visualizer_username: 'barista',
    visualizer_password: 'secret',
    'brew_by_weight_webhook.active': true,
    'brew_by_weight_webhook.url': relay,
    'brew_by_weight_webhook.authType': 'bearer',
  };
  await expect
    .poll(() => stored(page, Object.keys(expected)))
    .toEqual(expected);

  await restart(page);
  await expect(textField(page, 'Username')).toHaveValue('barista');
  await expect(textField(page, 'Password')).toHaveValue('secret');
  await expect(textField(page, 'Webhook URL')).toHaveValue(relay);
  await expect(
    page.getByRole('button', {
      name: 'Authentication, Bearer Token',
      exact: true,
    }),
  ).toBeVisible();
});

test('a chosen AI provider asks for its key and model, which are stored', async ({
  page,
}) => {
  await startOnSettings(page);
  await expect(textField(page, 'API Key')).toHaveCount(0);
  await choose(page, 'Provider', 'OpenAI');
  await textField(page, 'API Key').fill('sk-test');
  await expect(textField(page, 'Model')).toHaveAttribute(
    'placeholder',
    'gpt-4o-mini',
  );
  await expect(
    page.getByRole('button', { name: 'Select Model' }),
  ).toBeVisible();

  await expect
    .poll(() => stored(page, ['cloud_ai_api_key']))
    .toEqual({ cloud_ai_api_key: 'sk-test' });

  await restart(page);
  await expect(
    page.getByRole('button', { name: 'Provider, OpenAI', exact: true }),
  ).toBeVisible();
  await expect(textField(page, 'API Key')).toHaveValue('sk-test');

  await choose(page, 'Provider', 'Disabled');
  await expect(textField(page, 'API Key')).toHaveCount(0);
  // The key of a provider is not kept once no provider is used.
  await expect
    .poll(() =>
      stored(page, ['cloud_ai_api_key', 'cloud_ai_model', 'cloud_ai_base_url']),
    )
    .toEqual({
      cloud_ai_api_key: '',
      cloud_ai_model: '',
      cloud_ai_base_url: '',
    });
});

test('a tab is reached with the keyboard', async ({ page }) => {
  await startOnSettings(page);
  await settingsTab(page, 'Pressure device').press('Enter');
  await expect(settingsTab(page, 'Pressure device')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByRole('tabpanel', { name: 'Pressure device' }),
  ).toBeVisible();
});
