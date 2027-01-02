import { expect, type Locator, type Page } from '@playwright/test';

import { dialogsClosed } from './beans';
import { BREW_TEST_START } from './brew-form';
import { startWithFirstBrew, type FirstBrewData } from './first-brew';
import { openFromProfile, showProfileHub } from './profile';
import { readStoredValue } from './stored-values';

/**
 * Helpers for the settings: the groups of the Profile hub, each a page of its
 * own on a phone (`/home/profile/settings/<group>`).
 */

/** The groups as the hub names them, everyday ones first. */
export const SETTINGS_GROUPS = {
  Devices: 'geraete',
  Brewing: 'bruehen',
  Beans: 'bohnen',
  'Data & backup': 'daten',
  General: 'allgemein',
  'Appearance & accessibility': 'darstellung',
  'Privacy & connections': 'datenschutz',
  'Info & help': 'info',
} as const;

export type SettingsGroup = keyof typeof SETTINGS_GROUPS;

/** The page of a settings group. */
export const SETTINGS_PAGE = 'app-settings-group-page';

/** The stored settings, as far as a test reads them. */
export type StoredSettings = Record<string, unknown>;

/** The settings of the first brew's data, to change before the start. */
export function seededSettings(data: FirstBrewData): StoredSettings {
  return data.SETTINGS[0];
}

/**
 * Starts the app with the first brew's data and the clock at its brew, and opens a settings group.
 * `change` adjusts the data before it is written, e.g. to add a connected scale.
 */
export async function startOnSettings(
  page: Page,
  change?: (settings: StoredSettings) => void,
  group: SettingsGroup = 'General',
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) =>
    change?.(seededSettings(data)),
  );
  await openSettings(page, group);
}

/**
 * Opens the settings group `group` from the Profile hub, as users do, or only
 * the hub without a group.
 */
export async function openSettings(
  page: Page,
  group?: SettingsGroup,
): Promise<void> {
  if (group === undefined) {
    await showProfileHub(page);
    return;
  }
  await openFromProfile(page, group);
  await expect(page).toHaveURL(
    new RegExp(`/home/profile/settings/${SETTINGS_GROUPS[group]}$`),
  );
  await expect(
    page.locator(SETTINGS_PAGE).getByRole('heading', { level: 1 }),
  ).toHaveText(group);
}

/** The pages below the group Devices, by the name of their row and title. */
export const DEVICE_PAGES = {
  Scale: 'waage',
  'Pressure sensor': 'drucksensor',
  Thermometer: 'thermometer',
  Refractometer: 'refraktometer',
  'Known devices': 'bekannte-geraete',
  'Live graph': 'live-graph',
} as const;

export type DevicePage = keyof typeof DEVICE_PAGES;

/** The page of a device on show. */
export function devicePage(page: Page): Locator {
  return page.locator('app-device-page:not(.ion-page-hidden)');
}

/**
 * Opens the page `name` from the group Devices, as users do; the group opens
 * from the hub first unless it is on show.
 */
export async function openDevicePage(
  page: Page,
  name: DevicePage,
): Promise<void> {
  if (!page.url().endsWith('/home/profile/settings/geraete')) {
    await openSettings(page, 'Devices');
  }
  await settingsPage(page)
    .getByRole('button', { name: new RegExp(`^${escape(name)}`) })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/home/profile/settings/geraete/${DEVICE_PAGES[name]}$`),
  );
  // The page of two scales lists them: "Scales".
  await expect(devicePage(page).getByRole('heading', { level: 1 })).toHaveText(
    name === 'Scale' ? /^Scales?$/ : name,
  );
}

/** Back from a device page to the group Devices ("‹ Devices"). */
export async function backToDevices(page: Page): Promise<void> {
  await devicePage(page)
    .getByRole('button', { name: 'Back to Devices', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile\/settings\/geraete$/);
  // The leaving page stays in the DOM during its animation; its rows would
  // double the rows of the group.
  await expect(devicePage(page)).toHaveCount(0);
}

/** The settings group page, device page or webhook page on show. */
export function settingsPage(page: Page): Locator {
  return page.locator(
    `${SETTINGS_PAGE}:not(.ion-page-hidden), app-device-page:not(.ion-page-hidden), app-settings-webhook-page:not(.ion-page-hidden)`,
  );
}

/** Opens the page of the webhook from the group Privacy & connections. */
export async function openWebhookPage(page: Page): Promise<void> {
  if (!page.url().endsWith('/home/profile/settings/datenschutz')) {
    await openSettings(page, 'Privacy & connections');
  }
  await settingsPage(page)
    .getByRole('button', { name: /^Brew by Weight Webhook/ })
    .click();
  await expect(page).toHaveURL(
    /\/home\/profile\/settings\/datenschutz\/webhook$/,
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Brew by Weight Webhook' }),
  ).toBeVisible();
}

/** The back button of the settings page on show, whatever its language. */
export function settingsBackButton(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return settingsPage(page).locator('ion-back-button');
}

/** The rows of the settings page on show. */
export function settingsRows(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return settingsPage(page).locator('ion-item');
}

/** The switches of the sections under General, by their role. */
export function sectionSwitches(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-settings-sections').getByRole('switch');
}

/** The Ionic controls of those switches, e.g. to measure them. */
export function sectionToggles(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-settings-sections ion-toggle');
}

export async function storedSettings(page: Page): Promise<StoredSettings> {
  const settings = await readStoredValue<StoredSettings[]>(page, 'SETTINGS');
  return settings![0];
}

/** Polls one stored setting, e.g. `storedSetting(page, 'wake_lock')`. */
export function storedSetting(page: Page, key: string): () => Promise<unknown> {
  return async () => (await storedSettings(page))[key];
}

/** A switch of the settings, found by its name as a screen reader reads it. */
export function settingSwitch(
  scope: Page | Locator,
  name: string | RegExp,
): Locator {
  return scope.getByRole('switch', { name, exact: typeof name === 'string' });
}

/** Ionic reports the new state after the click; check() would not wait for it. */
export async function switchOn(control: Locator): Promise<void> {
  await control.click();
  await expect(control).toBeChecked();
}

export async function switchOff(control: Locator): Promise<void> {
  await control.click();
  await expect(control).not.toBeChecked();
}

/**
 * Picks `option` in the choice row named `name`: opened by keyboard, as screen
 * reader users do, the sheet closes once a value is chosen.
 */
export async function choose(
  page: Page,
  name: string,
  option: string,
): Promise<void> {
  await pickInChoiceSheet(page, name, option);
  await expect(
    page.getByRole('button', { name: `${name}, ${option}`, exact: true }),
  ).toBeVisible();
}

/**
 * Picks the app language in the group General. The row takes its name in the
 * new language, so the test checks the language itself.
 */
export async function chooseLanguage(
  page: Page,
  language: string,
): Promise<void> {
  await pickInChoiceSheet(page, 'Language Settings', language);
}

async function pickInChoiceSheet(
  page: Page,
  name: string,
  option: string,
): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${escape(name)}, `) })
    .press('Enter');
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  await page.getByRole('radio', { name: option, exact: true }).click();
  await dialogsClosed(page);
}

type IonContent = HTMLElement & {
  getScrollElement(): Promise<HTMLElement>;
};

/**
 * Scrolls the settings by `by` pixels. Its sliders are disabled while the page scrolls and for a
 * second after (`isScrolling`), so this waits until they are enabled again; a check right after
 * the scroll would come before the page has even marked them.
 */
export async function scrollSettingsBy(page: Page, by: number): Promise<void> {
  const moved = await settingsPage(page)
    .locator('ion-content')
    .evaluate(async (content: IonContent, delta) => {
      const scroller = await content.getScrollElement();
      const before = scroller.scrollTop;
      scroller.scrollTop = before + delta;
      return scroller.scrollTop !== before;
    }, by);
  const disabled = settingsPage(page).locator('ion-range.range-disabled');
  if (moved && (await settingsPage(page).locator('ion-range').count()) > 0) {
    await expect(disabled).not.toHaveCount(0);
  }
  await expect(disabled).toHaveCount(0);
}

/**
 * Holds the sliders of the settings or device page on show disabled, as while it scrolls
 * (scroll-lock.ts): the page hears a scroll start without its end.
 */
export async function holdSlidersLocked(page: Page): Promise<void> {
  // The group page left behind under a device page stays in the DOM; only the page with sliders
  // counts.
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const ranges = page.locator('ion-range');
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const contents = settingsPage(page).locator('ion-content');
  const content = contents.filter({ has: ranges });
  await content.evaluate((element) =>
    element.dispatchEvent(new CustomEvent('ionScrollStart')),
  );
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  await expect(content.locator('ion-range').first()).toHaveClass(
    /range-disabled/,
  );
}

/** The visible height and the full height of the settings' scrolling content. */
export async function settingsHeights(
  page: Page,
): Promise<{ screen: number; content: number; top: number }> {
  return settingsPage(page)
    .locator('ion-content')
    .evaluate(async (content: IonContent) => {
      const scroller = await content.getScrollElement();
      return {
        screen: scroller.clientHeight,
        content: scroller.scrollHeight,
        top: scroller.scrollTop,
      };
    });
}

/** Moves a slider of the settings with the arrow keys, scrolled to the middle of the screen. */
export async function moveSlider(
  slider: Locator,
  key: 'ArrowLeft' | 'ArrowRight',
  times: number,
): Promise<void> {
  const page = slider.page();
  const offset = await slider.evaluate((knob) => {
    // The knob is in the shadow root of its ion-range.
    const range = (knob.getRootNode() as ShadowRoot).host;
    const scroller = range.closest('ion-content')!.getBoundingClientRect();
    const box = knob.getBoundingClientRect();
    return box.top + box.height / 2 - (scroller.top + scroller.height / 2);
  });
  await scrollSettingsBy(page, Math.round(offset));
  await slider.focus();
  await expect(slider).not.toHaveAttribute('aria-disabled', 'true');
  for (let i = 0; i < times; i++) {
    await slider.press(key);
  }
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** How the device page on show lays out its head, its rows and its sliders. */
export interface DevicePageLayout {
  /** The start of the symbol of Back, first in the head, less the start of the first card. */
  headInset: number;
  /** Per row the start of its label from the start of its card. */
  labelStarts: Record<string, number>;
  /** Per row the size of its label, and of the value of a slider. */
  labelSizes: Record<string, number>;
  /** Whether the expert head and its rows share one card. */
  foldIsOneCard: boolean;
  /** The gap between the card above and the expert card. */
  foldGap: number;
  /** The width of the line under the expert head. */
  foldDivider: number;
  /** Whether every slider of the page has the knob in the accent. */
  slidersInAccent: boolean;
}

/** Measures the device page on show; label names are taken from its rows. */
export async function devicePageLayout(page: Page): Promise<DevicePageLayout> {
  // While the page scrolls (also into a row just opened) its sliders are
  // locked and greyed (scroll-lock.ts); they are measured once it rests.
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const locked = devicePage(page).locator('ion-range.range-disabled');
  await expect(locked).toHaveCount(0);
  return devicePage(page).evaluate((host) => {
    const card = (element: Element) =>
      element.closest('ion-list.bq-rows:not([slot="content"]), .bq-fold')!;
    // A part in a shadow root is measured against the card of its host.
    const start = (element: Element, owner = element) =>
      element.getBoundingClientRect().left -
      card(owner).getBoundingClientRect().left;
    const shown = (element: Element) =>
      element.getBoundingClientRect().width > 0;
    const shadowPart = (element: Element, selector: string) =>
      element.shadowRoot!.querySelector(selector)!;
    const size = (element: Element) =>
      parseFloat(getComputedStyle(element).fontSize);
    const name = (element: Element) =>
      element.textContent!.trim().replace(/\s+/g, ' ').slice(0, 30);

    const firstCard = host
      .querySelector('ion-list.bq-rows')!
      .getBoundingClientRect();
    // The symbol of 24 stands in the middle of its target.
    const back = host.querySelector('ion-back-button')!.getBoundingClientRect();
    const headStart = back.left + (back.width - 24) / 2;

    const labelStarts: Record<string, number> = {};
    const labelSizes: Record<string, number> = {};
    const shownIn = (selector: string) =>
      [...host.querySelectorAll(selector)].filter(shown);
    for (const toggle of shownIn('ion-list.bq-rows ion-toggle')) {
      const label = shadowPart(toggle, '.label-text-wrapper');
      labelStarts[name(toggle)] = start(label, toggle);
      labelSizes[name(toggle)] = size(label);
    }
    for (const label of shownIn('.bq-stepper-label')) {
      labelStarts[name(label)] = start(label);
    }
    for (const range of shownIn('ion-list.bq-rows ion-range')) {
      const label = shadowPart(range, '.label-text-wrapper');
      const value = range.querySelector('[slot="end"]')!;
      labelStarts[name(label)] = start(label, range);
      labelSizes[name(label)] = size(label);
      labelSizes[`${name(label)} value`] = size(value);
    }
    for (const head of shownIn('.bq-fold ion-item[slot="header"]')) {
      const label = head.querySelector('ion-label')!;
      labelStarts[name(label)] = start(label);
    }

    const fold = host.querySelector('.bq-fold');
    const foldRows = fold?.querySelector('ion-list[slot="content"]');
    const foldIsOneCard =
      !!fold &&
      !!foldRows &&
      foldRows.getBoundingClientRect().left ===
        fold.querySelector('ion-item[slot="header"]')!.getBoundingClientRect()
          .left &&
      getComputedStyle(foldRows).borderTopLeftRadius === '0px';
    const foldGap = fold
      ? fold.getBoundingClientRect().top -
        fold.previousElementSibling!.getBoundingClientRect().bottom
      : NaN;
    const foldHead = fold?.querySelector('ion-item[slot="header"]');
    const foldDivider = foldHead
      ? Math.max(
          // From edge to edge, or only as wide as the words.
          ...['.item-native', '.item-inner'].map((part) =>
            parseFloat(
              getComputedStyle(shadowPart(foldHead, part)).borderBottomWidth,
            ),
          ),
        )
      : NaN;

    const probe = document.createElement('span');
    probe.style.color = 'var(--ion-color-accent)';
    host.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const slidersInAccent = [...host.querySelectorAll('ion-range')].every(
      (range) =>
        getComputedStyle(shadowPart(range, '.range-knob')).backgroundColor ===
        accent,
    );

    return {
      headInset: headStart - firstCard.left,
      labelStarts,
      labelSizes,
      foldIsOneCard,
      foldGap,
      foldDivider,
      slidersInAccent,
    };
  });
}

/** The card of rows (or of folded rows) in `scope` that holds `text`. */
export function cardWith(scope: Locator, text: string | RegExp): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const cards = scope.locator(
    'ion-list.bq-rows:not([slot="content"]), .bq-fold',
  );
  return cards.filter({ hasText: text });
}

/** Where the names of the rows of the devices group start in their cards. */
export async function deviceRowNameStarts(
  page: Page,
): Promise<Record<string, number>> {
  return settingsPage(page).evaluate((group) =>
    Object.fromEntries(
      [...group.querySelectorAll('ion-list.bq-rows ion-item')]
        .filter((item) => item.querySelector(':scope > ion-label'))
        .map((item) => {
          // The row of a device names its kind in the first line of a block.
          const label = item.querySelector('ion-label')!;
          const name = label.querySelector('.device-row > span') ?? label;
          const card = item.closest('ion-list.bq-rows')!;
          return [
            name.firstChild!.textContent!.trim(),
            label.getBoundingClientRect().left -
              card.getBoundingClientRect().left,
          ];
        }),
    ),
  );
}
