import { mkdirSync, writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { doubleTextSize } from '../support/axe';
import { waitForAnimations } from '../support/layout';
import {
  createPreparationDataSet,
  createPreparationDataSetWithTools,
  dialogTitled,
  openEditForm,
  openPreparationFilter,
  openPreparationMenu,
  PREPARATIONS,
  startWithPreparations,
} from '../support/preparations';
import {
  createStatisticDataSet,
  openRangeSheet,
  startWithStatistics,
  statisticScreen,
} from '../support/statistics';
import { conceptFile } from './measure';

/**
 * The frame every sheet shares in the concept, whatever its content: on a tablet a centred dialog
 * 480 wide and at most min(90 %, 100 % − 64) high, on a phone at most 90 % of the screen high;
 * title and content start at the same edge; a box is 1.25 em (20 at 16); no border, and in dark
 * mode only a light hairline marks the top edge.
 */

interface SheetFrame {
  /** Viewport height, the sheet's visible height and width, all in pt. */
  readonly viewport: { readonly width: number; readonly height: number };
  readonly width: number;
  readonly shown: number;
  /** Starts of title and content from the sheet's start edge. */
  readonly titleStart: number;
  readonly contentStart: number | null;
  readonly box: number | null;
  /** 1rem in px: the user's text size. */
  readonly rootFont: number;
  /** The shadow and the border of the sheet, as computed. */
  readonly shadow: string;
  readonly border: string;
}

const MODAL = 'ion-modal:last-of-type';

/** Reads the frame of the sheet on top; `content` names its first block of content. */
async function readFrame(page: Page, content: string): Promise<SheetFrame> {
  const modal = page.locator(MODAL);
  await expect(modal.locator('.modal-wrapper')).toBeVisible();
  await waitForAnimations(page);
  // A dialog fades in and a sheet slides up: measured once it stands still.
  let last = '';
  await expect
    .poll(() =>
      modal.evaluate((element) => {
        const wrapper = element.shadowRoot!.querySelector('.modal-wrapper')!;
        const box = wrapper.getBoundingClientRect();
        return `${box.top} ${box.height} ${getComputedStyle(wrapper).opacity}`;
      }),
    )
    .toMatch(/ 1$/);
  await expect
    .poll(async () => {
      const now = JSON.stringify(
        await modal.locator('.modal-wrapper').boundingBox(),
      );
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  return modal.evaluate((element, contentSelector) => {
    const wrapper = element.shadowRoot!.querySelector('.modal-wrapper')!;
    const sheet = wrapper.getBoundingClientRect();
    const visible = (node: Element) => node.getBoundingClientRect().height > 0;
    const heading = [
      ...element.querySelectorAll('h1, [role="heading"][aria-level="1"]'),
    ].find(visible)!;
    // Where the words of the title begin, not the box around them.
    const words = document.createRange();
    words.selectNodeContents(heading);
    const contentElement = [...element.querySelectorAll(contentSelector)].find(
      visible,
    );
    const checkbox = [...element.querySelectorAll('ion-checkbox')].find(
      visible,
    );
    const icon = checkbox?.shadowRoot?.querySelector('.checkbox-icon');
    const style = getComputedStyle(wrapper);
    const round = (value: number) => Math.round(value * 10) / 10;
    return {
      viewport: { width: innerWidth, height: innerHeight },
      width: wrapper.clientWidth,
      shown: round(Math.min(sheet.bottom, innerHeight) - sheet.top),
      titleStart: round(words.getBoundingClientRect().left - sheet.left),
      contentStart: contentElement
        ? round(contentElement.getBoundingClientRect().left - sheet.left)
        : null,
      box: icon ? round(icon.getBoundingClientRect().width) : null,
      rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
      shadow: style.boxShadow,
      border: `${style.borderTopWidth} ${style.borderTopColor}`,
    };
  }, content);
}

async function record(
  page: Page,
  testInfo: TestInfo,
  name: string,
  frame: SheetFrame,
): Promise<void> {
  const base = conceptFile(`sheet-frame/${name}/${testInfo.project.name}`);
  const body = `${JSON.stringify(frame, null, 2)}\n`;
  mkdirSync(base.slice(0, base.lastIndexOf('/')), { recursive: true });
  writeFileSync(`${base}.json`, body);
  await page.screenshot({ path: `${base}.png` });
  await testInfo.attach(name, { body, contentType: 'application/json' });
}

/** The edge of a phone sheet, on a tablet dialog too. */
const EDGE = 16;

/** A tablet by its shortest side, as TabletLayoutService decides. */
const isTabletScreen = ({ width, height }: { width: number; height: number }) =>
  Math.min(width, height) >= 600;

/** A drawn shadow: not `none` and not only transparent ones. */
const drawn = (shadow: string) =>
  shadow !== 'none' &&
  shadow.split(/,(?![^(]*\))/).some((part) => !/rgba\(0, 0, 0, 0\)/.test(part));

interface FrameOptions {
  /** A head with "✕" at the start puts the title after it. */
  readonly closeAtStart?: boolean;
  /** A sheet that scrolls takes the whole height it may have. */
  readonly tall?: boolean;
}

function expectConceptFrame(
  frame: SheetFrame,
  dark: boolean,
  { closeAtStart = false, tall = false }: FrameOptions,
): void {
  const { height } = frame.viewport;
  const dialog = isTabletScreen(frame.viewport);
  if (dialog) {
    expect(frame.width, 'a dialog of 480').toBe(480);
  }
  const most = dialog ? Math.min(0.9 * height, height - 64) : 0.9 * height;
  expect(frame.shown, 'at most its share of the height').toBeLessThanOrEqual(
    most + 0.5,
  );
  if (tall) {
    expect(frame.shown, 'as high as it may be').toBeCloseTo(most, 0);
  }
  expect(frame.border, 'no border').toMatch(/^0px /);
  if (frame.contentStart !== null) {
    expect(frame.contentStart, 'content on the edge').toBeCloseTo(EDGE, 0);
  }
  if (!closeAtStart) {
    expect(frame.titleStart, 'title on the edge').toBeCloseTo(EDGE, 0);
  }
  if (frame.box !== null) {
    expect(frame.box, 'a box of 1.25 em').toBeCloseTo(1.25 * frame.rootFont, 0);
  }
  expect(drawn(frame.shadow), 'a hairline on top in dark mode only').toBe(dark);
}

async function expectSheetFrame(
  page: Page,
  testInfo: TestInfo,
  name: string,
  content: string,
  options: FrameOptions = {},
): Promise<void> {
  const frame = await readFrame(page, content);
  await record(page, testInfo, name, frame);
  expectConceptFrame(
    frame,
    testInfo.project.use.colorScheme === 'dark',
    options,
  );
}

/** The data with the app following the colour scheme of the project. */
function followingScheme<T extends { SETTINGS: object[] }>(data: T): T {
  Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
  return data;
}

/** List and detail side by side, as splitLayout decides. */
const isSplit = (page: Page) => {
  const viewport = page.viewportSize()!;
  return isTabletScreen(viewport) && viewport.width >= 900;
};

/**
 * Opens an action of a preparation method: from its card on a phone, from its detail beside the
 * list on a wide tablet.
 */
async function preparationEntry(
  page: Page,
  action: 'Edit' | 'More actions',
): Promise<void> {
  if (!isSplit(page)) {
    if (action === 'Edit') {
      await openEditForm(page, PREPARATIONS.v60);
    } else {
      await openPreparationMenu(page, PREPARATIONS.v60);
    }
    return;
  }
  await page
    .getByRole('button', { name: new RegExp(`^${PREPARATIONS.v60} ?(,|$)`) })
    .first()
    .click();
  await page
    .getByRole(
      'button',
      action === 'Edit'
        ? { name: 'Edit', exact: true }
        : { name: /^More actions/ },
    )
    .filter({ visible: true })
    .last()
    .click();
}

test.describe.configure({ timeout: 90_000 });

/**
 * The four sheets; `suffix` names the screen in the file names, `prepare` runs once the app is
 * started.
 */
function sheetTests(
  suffix = '',
  prepare: (page: Page) => Promise<void> = async () => {},
): void {
  test('the sheet "Period" of the statistics', async ({ page }, testInfo) => {
    await startWithStatistics(page, followingScheme(createStatisticDataSet()));
    await prepare(page);
    await openRangeSheet(statisticScreen(page, 'overview'));
    await expectSheetFrame(
      page,
      testInfo,
      `statistic-range${suffix}`,
      'app-choice-rows > *',
    );
  });

  test('the sheet "Sort and filter"', async ({ page }, testInfo) => {
    await startWithPreparations(
      page,
      followingScheme(createPreparationDataSet()),
    );
    await prepare(page);
    await openPreparationFilter(page);
    await expectSheetFrame(
      page,
      testInfo,
      `filter${suffix}`,
      'ion-content ion-list',
      {
        closeAtStart: true,
        tall: true,
      },
    );
  });

  test('the sheet "Accessories" of a preparation method', async ({
    page,
  }, testInfo) => {
    await startWithPreparations(
      page,
      followingScheme(createPreparationDataSetWithTools()),
    );
    await prepare(page);
    await preparationEntry(page, 'Edit');
    const form: Locator = dialogTitled(page, 'Edit preparation');
    await form.getByRole('button', { name: 'Add accessory' }).click();
    await expect(
      dialogTitled(page, 'Accessories').getByRole('checkbox').first(),
    ).toBeVisible();
    await expectSheetFrame(
      page,
      testInfo,
      `accessories${suffix}`,
      'ion-content ion-list',
      {
        closeAtStart: true,
      },
    );
  });

  test("the sheet of a card's actions", async ({ page }, testInfo) => {
    await startWithPreparations(
      page,
      followingScheme(createPreparationDataSet()),
    );
    await prepare(page);
    await preparationEntry(page, 'More actions');
    await expectSheetFrame(
      page,
      testInfo,
      `card-actions${suffix}`,
      'ion-content ion-list',
    );
  });
}

sheetTests();

/** A screen of another size than the project's, run by the projects named. */
function onScreen(
  title: string,
  projects: RegExp,
  size: { width: number; height: number },
): void {
  test.describe(title, () => {
    test.use({ viewport: size, screen: size });

    test.beforeEach(({}, testInfo) => {
      test.skip(!projects.test(testInfo.project.name), 'other screen');
    });

    sheetTests(`-${size.width}x${size.height}`);
  });
}

// From 768 wide the reading edge of a page goes: a phone in landscape keeps the sheet of a
// phone, a tablet in portrait the dialog.
onScreen('a phone in landscape', /^390-/, { width: 844, height: 390 });
onScreen('a tablet in portrait', /^tablet-/, { width: 768, height: 1024 });

test.describe('the largest text size', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(!/^(390|tablet)-/.test(testInfo.project.name), 'other screen');
  });

  sheetTests('-text200', doubleTextSize);
});
