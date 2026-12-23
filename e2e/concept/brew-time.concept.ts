import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  createShotDataSet,
  showBaristaTab,
  startWithShots,
} from '../support/baristamode';
import {
  BREW_TEST_START,
  brewAction,
  brewField,
  openAddBrew,
} from '../support/brew-form';
import { startWithFirstBrew, type FirstBrewData } from '../support/first-brew';
import { waitForAnimations } from '../support/layout';
import { compare } from './compare';
import { settle } from './live';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/**
 * The time a brew shows while it is taken and afterwards: the field of the form, the live view and
 * the cards that format it themselves. Each state is pictured light and dark; the form's field is
 * measured against the field "Brew time" of the concept's form after "Done" at 390 pt, and at
 * 320 pt with 200 % text as the concept draws it there.
 */

/** The time field of the form, measured from its own top left corner. */
const FIELD: Targets = {
  label: 'ion-input .label-text',
  value: 'ion-input input',
};
const FRAME_FIELD: Targets = {
  label: '.nb-l',
  value: '.nb-v',
};

const timeItem = (page: Page) =>
  page.locator('brew-timer ion-item').filter({ visible: true }).first();
const timeField = (page: Page) => brewField(page, 'Brew time');

async function start(
  page: Page,
  testInfo: TestInfo,
  change?: (data: FirstBrewData) => void,
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
    change?.(data);
  });
  await expectScheme(page, testInfo);
}

/** The app follows the browser's scheme; without this a "dark" picture may show the light app. */
async function expectScheme(page: Page, testInfo: TestInfo): Promise<void> {
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
}

/** The field and the whole screen, with the field's name and value as a screen reader gets them. */
async function shoot(
  page: Page,
  testInfo: TestInfo,
  state: string,
  item: Locator = timeItem(page),
): Promise<void> {
  const file = `brew-time/${state}/${testInfo.project.name}`;
  await item.scrollIntoViewIfNeeded();
  await waitForAnimations(page);
  await measure(item, FIELD, conceptFile(`${file}-field`));
  await page.screenshot({
    path: conceptFile(`${file}-screen.png`),
    animations: 'disabled',
  });
  writeFileSync(conceptFile(`${file}-aria.yml`), await item.ariaSnapshot());
}

async function startTimer(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.getByRole('button', { name: /^Done\b/ })).toBeVisible();
}

test('the form field after "Done" against the concept frame', async ({
  page,
}, testInfo) => {
  await start(page, testInfo);
  await openAddBrew(page);
  await startTimer(page);
  await page.clock.fastForward(28_000);
  await page.getByRole('button', { name: /^Done\b/ }).click();
  await expect(timeField(page)).toHaveValue(/^0:(28|29|30)$/);

  const file = `brew-time/form-done/${testInfo.project.name}`;
  await timeItem(page).scrollIntoViewIfNeeded();
  const app = await measure(timeItem(page), FIELD, conceptFile(`${file}-app`));
  await page.screenshot({
    path: conceptFile(`${file}-screen.png`),
    animations: 'disabled',
  });
  // The concept draws its 320 pt frames at 200 % text, and no tablet.
  const width = page.viewportSize()!.width;
  const screen =
    width === 390
      ? 'form-time-390'
      : testInfo.project.name.includes('text200')
        ? 'form-time-320'
        : null;
  if (!screen) {
    return;
  }
  const { framePage, frame } = await openFrame(page, screen);
  const drawn = await measure(frame, FRAME_FIELD, conceptFile(`${file}-frame`));
  await framePage.close();
  expect(drawn['value'], 'the frame is measured').not.toBeNull();
  writeFileSync(
    conceptFile(`${file}-deviations.json`),
    `${JSON.stringify(compare(app, drawn), null, 2)}\n`,
  );
});

test('the form field over ten minutes and across the hour', async ({
  page,
}, testInfo) => {
  await start(page, testInfo);
  await openAddBrew(page);
  await startTimer(page);
  await page.clock.fastForward(625_000);
  await expect(timeField(page)).toHaveValue(/^10:2[5-7]$/);
  await shoot(page, testInfo, 'form-1025');

  await page.clock.fastForward(3592_000 - 627_000);
  await expect(timeField(page)).toHaveValue(/^59:5\d$/);
  await shoot(page, testInfo, 'form-5952');
  await page.clock.fastForward(10_000);
  await expect(timeField(page)).toHaveValue(/^1:00:0\d$/);
  await shoot(page, testInfo, 'form-10005');
});

test('the live view across the hour', async ({ page }, testInfo) => {
  await start(page, testInfo);
  await openAddBrew(page);
  await page.getByRole('button', { name: 'Maximize flow graph' }).click();
  await expect(
    page.getByRole('button', { name: 'Back to the brew' }),
  ).toBeVisible();
  await startTimer(page);
  const time = page.locator('brew-flow .measure .time');
  const parts = ['brew-flow .measure .first .time', 'brew-flow .graph-host'];

  await page.clock.fastForward(3592_000);
  await expect(time.locator('.num')).toHaveText(/^59:5\d$/);
  await settle(page, parts);
  await shootLive(page, testInfo, 'live-5952');
  await page.clock.fastForward(10_000);
  await expect(time.locator('.num')).toHaveText(/^1:00:0\d$/);
  await settle(page, parts);
  await shootLive(page, testInfo, 'live-10005');
});

async function shootLive(
  page: Page,
  testInfo: TestInfo,
  state: string,
): Promise<void> {
  const file = `brew-time/${state}/${testInfo.project.name}`;
  await measure(
    page,
    {
      measure: 'brew-flow .measure',
      time: 'brew-flow .measure .first .time',
      cells: 'brew-flow .measure ul.side',
    },
    conceptFile(`${file}-app`),
  );
  writeFileSync(
    conceptFile(`${file}-aria.yml`),
    await page.locator('brew-flow .measure').ariaSnapshot(),
  );
}

test('the form field with hundredths of a second', async ({
  page,
}, testInfo) => {
  await start(page, testInfo, (data) => {
    Object.assign(data.SETTINGS[0], {
      brew_milliseconds: true,
      brew_milliseconds_leading_digits: 2,
    });
  });
  await openAddBrew(page);
  await startTimer(page);
  await page.clock.fastForward(25_340);
  await page.getByRole('button', { name: /^Done\b/ }).click();
  await expect(timeField(page)).toHaveValue(/^0:2[5-7]\.\d\d$/);
  await shoot(page, testInfo, 'form-milliseconds');
});

test('a stored brew and one without a time, opened to edit', async ({
  page,
}, testInfo) => {
  await start(page, testInfo, (data) => {
    // Listed first: a brew with a stored time of 1:35; below it an older one stored without a time.
    const [brew] = data.BREWS;
    const older: Partial<typeof brew> = {
      ...brew,
      config: {
        ...brew.config,
        uuid: 'a-brew-without-time',
        unix_timestamp: brew.config.unix_timestamp - 3600,
      },
    };
    delete older.brew_time;
    Object.assign(brew, { brew_time: 95 });
    data.BREWS.push(older as typeof brew);
  });

  await brewAction(page, 'Edit', 0);
  await expect(timeField(page)).toHaveValue('1:35');
  await shoot(page, testInfo, 'form-stored');
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await brewAction(page, 'Edit', 1);
  await expect(timeField(page)).toHaveValue('0:00');
  await shoot(page, testInfo, 'form-without-time');
});

test('the shot cards of the barista mode', async ({ page }, testInfo) => {
  const data = createShotDataSet(['latest', 'manual']);
  Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
  await startWithShots(page, data);
  await expectScheme(page, testInfo);
  await showBaristaTab(page, 'brews');
  await expect(page.getByText('00:27')).toBeVisible();
  await waitForAnimations(page);
  await page.screenshot({
    path: conceptFile(
      `brew-time/barista-cards/${testInfo.project.name}-screen.png`,
    ),
    animations: 'disabled',
  });
});
