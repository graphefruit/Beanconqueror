import { expect, type Locator, type Page } from '@playwright/test';

import { dialogsClosed, showTab } from './beans';
import { BREW_TEST_START } from './brew-form';
import { startWithFirstBrew, type FirstBrewData } from './first-brew';
import { openFromProfile } from './profile';
import { readStoredValue } from './stored-values';

/** Helpers for the settings page (Profile > Settings) and its five tabs. */

export const SETTINGS_TABS = [
  'General',
  'Bluetooth scale',
  'Pressure device',
  'Temperature device',
  'Refractometer device',
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** The stored settings, as far as a test reads them. */
export type StoredSettings = Record<string, unknown>;

/** The settings of the first brew's data, to change before the start. */
export function seededSettings(data: FirstBrewData): StoredSettings {
  return data.SETTINGS[0];
}

/**
 * Starts the app with the first brew's data and the clock at its brew, and opens the settings.
 * `change` adjusts the data before it is written, e.g. to add a connected scale.
 */
export async function startOnSettings(
  page: Page,
  change?: (settings: StoredSettings) => void,
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) =>
    change?.(seededSettings(data)),
  );
  await openSettings(page);
}

export async function openSettings(page: Page): Promise<void> {
  await openFromProfile(page, 'Settings');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(settingsTab(page, 'General')).toHaveAttribute(
    'aria-selected',
    'true',
  );
}

export function settingsTab(page: Page, name: SettingsTab): Locator {
  return page.locator('settings').getByRole('tab', { name, exact: true });
}

export async function showSettingsTab(
  page: Page,
  name: SettingsTab,
): Promise<void> {
  await showTab(settingsTab(page, name));
}

export async function storedSettings(page: Page): Promise<StoredSettings> {
  const settings = await readStoredValue<StoredSettings[]>(page, 'SETTINGS');
  return settings![0];
}

/** Polls one stored setting, e.g. `storedSetting(page, 'wake_lock')`. */
export function storedSetting(page: Page, key: string): () => Promise<unknown> {
  return async () => (await storedSettings(page))[key];
}

/** Ionic reports the new state after the click; check() would not wait for it. */
export async function switchOn(checkbox: Locator): Promise<void> {
  await checkbox.click();
  await expect(checkbox).toBeChecked();
}

export async function switchOff(checkbox: Locator): Promise<void> {
  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
}

/** Picks `option` in the select named `name` (opened by keyboard, as screen reader users do). */
export async function choose(
  page: Page,
  name: string,
  option: string,
): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${escape(name)}, `) })
    .press('Enter');
  const question = page.getByRole('alertdialog', { name });
  await question.getByRole('radio', { name: option, exact: true }).click();
  await question.getByRole('button', { name: 'Choose' }).click();
  await dialogsClosed(page);
  await expect(
    page.getByRole('button', { name: `${name}, ${option}`, exact: true }),
  ).toBeVisible();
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
  const moved = await page
    .locator('settings ion-content')
    .evaluate(async (content: IonContent, delta) => {
      const scroller = await content.getScrollElement();
      const before = scroller.scrollTop;
      scroller.scrollTop = before + delta;
      return scroller.scrollTop !== before;
    }, by);
  const disabled = page.locator('settings ion-range.range-disabled');
  if (moved && (await page.locator('settings ion-range').count()) > 0) {
    await expect(disabled).not.toHaveCount(0);
  }
  await expect(disabled).toHaveCount(0);
}

/** The visible height and the full height of the settings' scrolling content. */
export async function settingsHeights(
  page: Page,
): Promise<{ screen: number; content: number; top: number }> {
  return page
    .locator('settings ion-content')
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
