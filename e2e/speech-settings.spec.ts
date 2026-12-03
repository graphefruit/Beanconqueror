import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BREW_TEST_START, openAddBrew } from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import { openFromProfile } from './support/profile';
import { settingSwitch } from './support/settings';
import { mainTabName } from './support/texts';

/**
 * The spoken brew values in the settings. The browser speaks through
 * speechSynthesis, which records here what it is asked to say; the native
 * voice is not covered.
 */

interface Spoken {
  spoken: string[];
}

function recordSpeech(): void {
  const recorder = window as unknown as Spoken;
  recorder.spoken = [];
  window.speechSynthesis.speak = (utterance) => {
    recorder.spoken.push(utterance.text);
  };
}

/** Ionic reports the new state after the click; check() would not wait for it. */
async function switchOn(checkbox: Locator): Promise<void> {
  await checkbox.click();
  await expect(checkbox).toBeChecked();
}

async function openSpeechSettings(page: Page): Promise<void> {
  await openFromProfile(page, 'Appearance & accessibility');
  await switchOn(settingSwitch(page, 'Activate Text to speech'));
}

const weightEvery = (page: Page) =>
  page.getByRole('textbox', { name: 'Announce weight every, milliseconds' });
const brewTimeEvery = (page: Page) =>
  page.getByRole('textbox', { name: 'Announce brew time every, seconds' });

/** Types into a stepper; the value is taken when the field is left. */
async function typeInto(field: Locator, text: string): Promise<void> {
  await field.fill(text);
  await field.blur();
}

// Which switches, hints and steppers are shown is checked by the page's unit tests.
test('the brew time stepper steps down to off and back to the stored interval', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openSpeechSettings(page);
  await expect(brewTimeEvery(page)).toHaveValue('5');

  // The stepper shows the chosen interval, also when the timer shows whole seconds.
  await typeInto(brewTimeEvery(page), '0,25');
  await expect(brewTimeEvery(page)).toHaveValue('0.25');
  await page
    .getByRole('button', {
      name: 'Announce brew time every 0.25 seconds, decrease',
    })
    .click();
  await expect(brewTimeEvery(page)).toHaveValue('Off');

  await page
    .getByRole('button', { name: 'Announce brew time every: off, increase' })
    .click();
  await expect(brewTimeEvery(page)).toHaveValue('0.25');
});

test('says the brew start, the brew time the timer shows and the brew end', async ({
  page,
}) => {
  await page.addInitScript(recordSpeech);
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await openSpeechSettings(page);
  // The web build feeds simulated scale weights; without them the time is heard alone.
  await typeInto(weightEvery(page), 'Off');
  await expect(weightEvery(page)).toHaveValue('Off');

  await page.getByRole('tab', { name: mainTabName('Brews') }).click();
  await openAddBrew(page);
  // The graph sets up its traces one second after the form opens.
  const opened = await page.evaluate(() => Date.now());
  await expect
    .poll(() => page.evaluate(() => Date.now()), { timeout: 10_000 })
    .toBeGreaterThan(opened + 1500);
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
  const spoken = () =>
    page.evaluate(() => (window as unknown as Spoken).spoken);
  // Every tick of the timer runs, as on a device.
  await page.clock.runFor(10_500);
  await expect.poll(spoken).toEqual(['Brew started', 'Time 5', 'Time 10']);
  await page.getByRole('button', { name: 'Pause timer' }).click();
  await expect
    .poll(spoken)
    .toEqual(['Brew started', 'Time 5', 'Time 10', 'Brew end']);
});
