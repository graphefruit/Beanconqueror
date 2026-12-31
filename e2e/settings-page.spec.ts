import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { headingOutline } from './support/headings';
import {
  cardWith,
  choose,
  moveSlider,
  openSettings,
  openWebhookPage,
  SETTINGS_GROUPS,
  settingsPage,
  settingSwitch,
  startOnSettings,
  storedSettings,
  switchOff,
  switchOn,
  type SettingsGroup,
  type StoredSettings,
} from './support/settings';
import { expectRowsRoundedLikeCard } from './support/small-screen';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * How the settings groups work: each group shows its sections by the moment
 * they are needed, and each section a switch, a choice, a slider or a text
 * field that is stored at once and still set after a restart. The devices are
 * in settings-devices.spec.ts, import and export in settings-data.spec.ts and
 * import-backup.spec.ts, the spoken values in speech-settings.spec.ts, the
 * hub and its search in profile-hub.spec.ts.
 */

/** The section headings of the groups, below the page title (web build). */
const SECTIONS: Record<SettingsGroup, string[]> = {
  Devices: ['Bluetooth devices', 'For all devices'],
  Brewing: ['Timer', 'Card & fields', 'Rating'],
  Beans: ['Stock', 'Rating', 'Fields'],
  'Data & backup': ['Status', 'Restore', 'Excel', 'On this device'],
  General: [
    'You',
    'Language & region',
    'Start',
    'Sections',
    'Manage archive',
    'Manage statistics',
  ],
  'Appearance & accessibility': [
    'Appearance',
    'Screen reader',
    'Text to speech',
    'Haptic feedback',
  ],
  'Privacy & connections': [
    'What leaves the device',
    'Visualizer',
    'AI bean import',
    'Stays on the device',
  ],
  'Info & help': ['Help', 'App', 'Legal'],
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

async function restart(page: Page, group: SettingsGroup): Promise<void> {
  await page.reload();
  await openSettings(page, group);
}

for (const [group, sections] of Object.entries(SECTIONS)) {
  test(`the group ${group} shows its sections by moment`, async ({ page }) => {
    await startOnSettings(page, undefined, group as SettingsGroup);
    await expect
      .poll(() => headingOutline(page))
      .toEqual([
        { level: 1, name: group },
        ...sections.map((name) => ({ level: 2, name })),
      ]);
  });
}

test('every group opens from the hub and leads back', async ({ page }) => {
  await startOnSettings(page, undefined, 'Devices');
  for (const group of Object.keys(SETTINGS_GROUPS) as SettingsGroup[]) {
    await openSettings(page, group);
    await page
      .getByRole('banner')
      .filter({ hasText: group })
      // The devices name where Back leads, as their pages do.
      .getByRole('button', {
        name: group === 'Devices' ? 'Back to Profile' : 'Back',
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(/\/home\/profile$/);
  }
});

test('general settings are stored at once and kept after a restart', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Brewing');
  // A new installation keeps the display on; switched off here.
  await switchOff(settingSwitch(page, 'Keep display active while brewing'));
  await openSettings(page, 'General');
  await choose(page, 'Starting Page', 'Beans');
  await choose(page, 'Date format', 'YYYY-MM-DD');
  await openSettings(page, 'Beans');
  await choose(page, 'Currency', 'USD ($)');
  await openSettings(page, 'Data & backup');
  const quality = page.getByRole('slider', { name: 'Image quality' });
  await moveSlider(quality, 'ArrowLeft', 2);
  await expect(quality).toHaveAttribute('aria-valuenow', '98');
  await expect(page.getByText('98%', { exact: true })).toBeVisible();

  const expected = {
    wake_lock: false,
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
  await openSettings(page, 'Brewing');
  await expect(
    settingSwitch(page, 'Keep display active while brewing'),
  ).not.toBeChecked();
  await openSettings(page, 'General');
  await expect(
    page.getByRole('button', { name: 'Starting Page, Beans', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Date format, YYYY-MM-DD', exact: true }),
  ).toBeVisible();
  await openSettings(page, 'Beans');
  await expect(
    page.getByRole('button', { name: 'Currency, USD ($)', exact: true }),
  ).toBeVisible();
  await openSettings(page, 'Data & backup');
  await expect(
    page.getByRole('slider', { name: 'Image quality' }),
  ).toHaveAttribute('aria-valuenow', '98');
});

test('bean freezing, archive and statistics settings are stored and kept after a restart', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Beans');
  const freezing = () => settingSwitch(page, 'Activate bean freezing');
  const archivedBeans = () => settingSwitch(page, 'Show archived beans');
  const statisticsGrinders = () =>
    settingSwitch(page, 'Count archived grinders');
  await switchOn(freezing());
  await openSettings(page, 'General');
  await switchOff(archivedBeans());
  await choose(page, 'Bean date field', 'Roast date');
  await switchOff(statisticsGrinders());
  // The archive has a switch of its own for the grinders.
  await expect(settingSwitch(page, 'Show archived grinders')).toBeChecked();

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

  await restart(page, 'Beans');
  await expect(freezing()).toBeChecked();
  await openSettings(page, 'General');
  await expect(archivedBeans()).not.toBeChecked();
  await expect(
    page.getByRole('button', {
      name: 'Bean date field, Roast date',
      exact: true,
    }),
  ).toBeVisible();
  await expect(statisticsGrinders()).not.toBeChecked();
});

test('a switch with its value is one stepper with off, the time display one choice', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Brewing');
  const delay = page.getByRole('textbox', { name: 'Start delay, seconds' });
  await expect(delay).toHaveValue('Off');
  await page
    .getByRole('button', { name: 'Start delay: off, increase' })
    .click();
  await expect(delay).toHaveValue('1');
  await page
    .getByRole('button', { name: 'Start delay 1 seconds, increase' })
    .click();
  await page
    .getByRole('button', { name: 'Start delay 2 seconds, increase' })
    .click();
  await expect(delay).toHaveValue('3');

  await choose(page, 'Time display', '0.1 s');

  await openSettings(page, 'Appearance & accessibility');
  const brewStart = settingSwitch(page, 'Vibrate on brew start');
  await expect(brewStart).toHaveCount(0);
  await switchOn(settingSwitch(page, 'Activate haptic feedback'));
  await expect(settingSwitch(page, /^Vibrate on /)).toHaveCount(3);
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

  await restart(page, 'Appearance & accessibility');
  await expect(brewStart).toBeChecked();
  await openSettings(page, 'Brewing');
  await expect(delay).toHaveValue('3');
  await expect(
    page.getByRole('button', { name: 'Time display, 0.1 s', exact: true }),
  ).toBeVisible();

  // Typing 0 switches off; the value stays stored for the next time.
  await delay.fill('0');
  await delay.press('Enter');
  await delay.blur();
  await expect(delay).toHaveValue('Off');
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
  await startOnSettings(page, undefined, 'Privacy & connections');

  await switchOn(settingSwitch(page, 'Activate Visualizer'));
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
  await textField(page, 'Password').blur();

  await openWebhookPage(page);
  await switchOn(
    settingSwitch(page, 'Enable webhook on target weight reached'),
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

  await restart(page, 'Privacy & connections');
  await expect(textField(page, 'Username')).toHaveValue('barista');
  await expect(textField(page, 'Password')).toHaveValue('secret');
  await expect(
    page.getByRole('button', { name: /^Brew by Weight Webhook On/ }),
  ).toBeVisible();
  await openWebhookPage(page);
  await expect(textField(page, 'Webhook URL')).toHaveValue(relay);
  await expect(
    page.getByRole('button', {
      name: 'Authentication, Bearer Token',
      exact: true,
    }),
  ).toBeVisible();
});

test('the webhook page sets the stop at weight and resets the learned lag', async ({
  page,
}) => {
  await startOnSettings(
    page,
    (settings) => {
      const webhook = settings.brew_by_weight_webhook as StoredSettings;
      webhook.active = true;
      webhook.predictiveMode = true;
      webhook.learnedLagTime = 0.65;
    },
    'Privacy & connections',
  );
  await openWebhookPage(page);
  await expect
    .poll(() => headingOutline(page))
    .toEqual([
      { level: 1, name: 'Brew by Weight Webhook' },
      { level: 2, name: 'Connection' },
      { level: 2, name: 'Stop at weight' },
      { level: 3, name: expect.stringMatching(/^Lag 0\.65\s+s$/) },
    ]);

  await page
    .getByRole('button', { name: 'Default target weight (g): off, increase' })
    .click();
  await expect
    .poll(() => stored(page, ['brew_by_weight_webhook.defaultTargetWeight']))
    .toEqual({ 'brew_by_weight_webhook.defaultTargetWeight': 36 });

  await page.getByRole('button', { name: /^Reset to 0\.50\s+s$/ }).click();
  await expect(
    page.getByRole('heading', { name: /^Lag 0\.50\s+s$/ }),
  ).toBeVisible();
  await expect
    .poll(() => stored(page, ['brew_by_weight_webhook.learnedLagTime']))
    .toEqual({ 'brew_by_weight_webhook.learnedLagTime': 0.5 });
});

test('a chosen AI provider asks for its key and model, which are stored', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Privacy & connections');
  await expect(textField(page, /^API key/)).toHaveCount(0);
  await choose(page, 'Provider', 'OpenAI');
  const key = textField(page, /^API key/);
  await key.fill('sk-test-7Qx2');
  // Saved once the field is left; hidden, only dots show and it is said hidden.
  await page.keyboard.press('Tab');
  const show = page.getByRole('button', { name: 'Show API key', exact: true });
  await expect(show).toBeFocused();
  await expect(show).toHaveText('Show');
  await expect(show).not.toHaveAttribute('aria-pressed');
  await expect(key).toHaveAttribute('type', 'password');
  // The browser may set a space before the comma of the hidden word.
  await expect(key).toHaveAccessibleName(/^API key ?, hidden$/);
  await expect
    .poll(() => stored(page, ['cloud_ai_api_key']))
    .toEqual({ cloud_ai_api_key: 'sk-test-7Qx2' });

  await show.click();
  const hide = page.getByRole('button', { name: 'Hide API key', exact: true });
  await expect(hide).toHaveText('Hide');
  await expect(key).toHaveAttribute('type', 'text');
  await expect(key).toHaveValue('sk-test-7Qx2');
  await hide.click();
  await expect(key).toHaveAttribute('type', 'password');

  // Typing on in the hidden field keeps the key: it is not emptied.
  await key.click();
  await page.keyboard.press('End');
  await page.keyboard.type('9');
  await page.keyboard.press('Tab');
  await expect
    .poll(() => stored(page, ['cloud_ai_api_key']))
    .toEqual({ cloud_ai_api_key: 'sk-test-7Qx29' });

  await expect(
    page.getByRole('button', { name: 'Model, Not chosen', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Advanced', level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Prompt appendix, Empty', exact: true }),
  ).toBeVisible();

  await restart(page, 'Privacy & connections');
  await expect(
    page.getByRole('button', { name: 'Provider, OpenAI', exact: true }),
  ).toBeVisible();
  await expect(textField(page, /^API key/)).toHaveValue('sk-test-7Qx29');

  await choose(page, 'Provider', 'Disabled');
  await expect(textField(page, /^API key/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Advanced' })).toHaveCount(0);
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

test('the providers are grouped by where they run, and focus returns to the row', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Privacy & connections');
  const row = page.getByRole('button', {
    name: 'Provider, Disabled',
    exact: true,
  });
  await row.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Provider' });
  await expect(sheet).toBeVisible();
  // The browser runs no model on the device, so that group is not offered.
  await expect(
    page.getByRole('heading', { name: 'On this device' }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole('group', { name: 'With your own API key' })
      .getByRole('radio'),
  ).toHaveCount(6);
  await expect(page.getByRole('radio', { name: /^OpenRouter/ })).toContainText(
    'Many models through one key',
  );
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('the prompt appendix is typed in its sheet and shown by its start', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Privacy & connections');
  await choose(page, 'Provider', 'Mistral AI');
  await page
    .getByRole('button', { name: 'Prompt appendix, Empty', exact: true })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Prompt appendix' });
  const field = page.getByRole('textbox', { name: 'Instructions' });
  await expect(field).toHaveAccessibleDescription(
    'Added to every request that reads a bean label.',
  );
  await field.fill('The roast date is written as day, month and year');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);

  const row = page.getByRole('button', {
    name: 'Prompt appendix, The roast date is written as d…',
    exact: true,
  });
  await expect(row).toBeFocused();
  await expect
    .poll(() => stored(page, ['cloud_ai_prompt_appendix']))
    .toEqual({
      cloud_ai_prompt_appendix:
        'The roast date is written as day, month and year',
    });
});

test('a rating scale of its own rounds only the outer rows of its card', async ({
  page,
}) => {
  // 7 points in steps of 1 is no scale to choose, so maximum and step show as rows of their own.
  await startOnSettings(
    page,
    (settings) => {
      settings.bean_rating = 7;
      settings.bean_rating_steps = 1;
    },
    'Beans',
  );
  const card = cardWith(settingsPage(page), 'Highest rating');
  await expect(card).toHaveCount(1);
  await expectRowsRoundedLikeCard(card);
});

test.describe('at 320 pt', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  for (const group of [
    'Appearance & accessibility',
    'Privacy & connections',
    'Devices',
  ] as const) {
    test(`shows the whole title of "${group}" in a head of 52`, async ({
      page,
    }) => {
      await startOnSettings(page);
      await openSettings(page, group);
      const title = settingsPage(page).getByRole('heading', {
        level: 1,
        name: group,
        exact: true,
      });
      await expect(title).toBeVisible();
      const drawn = await title.evaluate((heading) => ({
        head: heading.closest('ion-header')!.getBoundingClientRect().height,
        size: getComputedStyle(heading).fontSize,
        cut:
          heading.scrollWidth > heading.clientWidth ||
          heading.scrollHeight > heading.clientHeight + 1,
      }));
      expect(drawn).toEqual({ head: 52, size: '17px', cut: false });
    });
  }
});
