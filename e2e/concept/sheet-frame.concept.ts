import { mkdirSync, writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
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
 * 480 wide, on a phone at most 90 % of the screen high; title and content start at the same
 * edge; a box is 20; in dark mode a light hairline marks the top edge.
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
  /** The top edge as drawn: an inset shadow or a border, `none` without. */
  readonly topEdge: string;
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
    const shadow = style.boxShadow;
    const border = style.borderTopWidth;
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
      topEdge:
        shadow !== 'none'
          ? shadow
          : border !== '0px'
            ? `${border} ${style.borderTopColor}`
            : 'none',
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

function expectConceptFrame(
  frame: SheetFrame,
  dark: boolean,
  closeAtStart: boolean,
): void {
  const tablet = frame.viewport.width > 600;
  if (tablet) {
    expect(frame.width, 'a dialog of 480').toBe(480);
  }
  // A border on the start side moves everything by its width.
  const border = tablet ? 1 : 0;
  expect(
    frame.shown / frame.viewport.height,
    'at most 90 % high',
  ).toBeLessThanOrEqual(0.9);
  if (frame.contentStart !== null) {
    expect(frame.contentStart - border, 'content on the edge').toBeCloseTo(
      EDGE,
      0,
    );
  }
  // A head with "✕" at the start puts the title after it.
  if (!closeAtStart) {
    expect(frame.titleStart - border, 'title on the edge').toBeCloseTo(EDGE, 0);
  }
  if (frame.box !== null) {
    expect(frame.box, 'a box of 20').toBe(20);
  }
  if (dark) {
    expect(frame.topEdge, 'a hairline on top').not.toBe('none');
  }
}

async function expectSheetFrame(
  page: Page,
  testInfo: TestInfo,
  name: string,
  content: string,
  { closeAtStart = false } = {},
): Promise<void> {
  const frame = await readFrame(page, content);
  await record(page, testInfo, name, frame);
  expectConceptFrame(
    frame,
    testInfo.project.use.colorScheme === 'dark',
    closeAtStart,
  );
}

/** The data with the app following the colour scheme of the project. */
function followingScheme<T extends { SETTINGS: object[] }>(data: T): T {
  Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
  return data;
}

const isTablet = (page: Page) => page.viewportSize()!.width > 600;

/**
 * Opens an action of a preparation method: from its card on a phone, from its detail beside the
 * list on a tablet.
 */
async function preparationEntry(
  page: Page,
  action: 'Edit' | 'More actions',
): Promise<void> {
  if (!isTablet(page)) {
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

test('the sheet "Period" of the statistics', async ({ page }, testInfo) => {
  await startWithStatistics(page, followingScheme(createStatisticDataSet()));
  await openRangeSheet(statisticScreen(page, 'overview'));
  await expectSheetFrame(
    page,
    testInfo,
    'statistic-range',
    'app-choice-rows > *',
  );
});

test('the sheet "Sort and filter"', async ({ page }, testInfo) => {
  await startWithPreparations(
    page,
    followingScheme(createPreparationDataSet()),
  );
  await openPreparationFilter(page);
  await expectSheetFrame(page, testInfo, 'filter', 'ion-content ion-list', {
    closeAtStart: true,
  });
});

test('the sheet "Accessories" of a preparation method', async ({
  page,
}, testInfo) => {
  await startWithPreparations(
    page,
    followingScheme(createPreparationDataSetWithTools()),
  );
  await preparationEntry(page, 'Edit');
  const form: Locator = dialogTitled(page, 'Edit preparation');
  await form.getByRole('button', { name: 'Add accessory' }).click();
  await expect(
    dialogTitled(page, 'Accessories').getByRole('checkbox').first(),
  ).toBeVisible();
  await expectSheetFrame(
    page,
    testInfo,
    'accessories',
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
  await preparationEntry(page, 'More actions');
  await expectSheetFrame(
    page,
    testInfo,
    'card-actions',
    'ion-content ion-list',
  );
});
