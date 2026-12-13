import { mkdirSync, writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import {
  createPreparationDataSetWithTools,
  dialogTitled,
  openEditForm,
  openPreparationFilter,
  openPreparationMenu,
  PREPARATIONS,
  startWithPreparations,
} from '../support/preparations';
import {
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
  return modal.evaluate((element, contentSelector) => {
    const wrapper = element.shadowRoot!.querySelector('.modal-wrapper')!;
    const sheet = wrapper.getBoundingClientRect();
    const visible = (node: Element) => node.getBoundingClientRect().height > 0;
    const title = [
      ...element.querySelectorAll(
        'h1, [role="heading"][aria-level="1"], ion-title',
      ),
    ].find(visible)!;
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
      width: round(sheet.width),
      shown: round(Math.min(sheet.bottom, innerHeight) - sheet.top),
      titleStart: round(title.getBoundingClientRect().left - sheet.left),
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

function expectConceptFrame(frame: SheetFrame, dark: boolean): void {
  const tablet = frame.viewport.width > 600;
  if (tablet) {
    expect(frame.width, 'a dialog of 480').toBe(480);
  }
  expect(
    frame.shown / frame.viewport.height,
    'at most 90 % high',
  ).toBeLessThanOrEqual(0.9);
  if (frame.contentStart !== null) {
    expect(frame.contentStart, 'content starts with the title').toBeCloseTo(
      frame.titleStart,
      0,
    );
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
): Promise<void> {
  const frame = await readFrame(page, content);
  await record(page, testInfo, name, frame);
  expectConceptFrame(frame, testInfo.project.use.colorScheme === 'dark');
}

test.describe.configure({ timeout: 90_000 });

test('the sheet "Period" of the statistics', async ({ page }, testInfo) => {
  await startWithStatistics(page);
  await openRangeSheet(statisticScreen(page, 'overview'));
  await expectSheetFrame(
    page,
    testInfo,
    'statistic-range',
    'app-choice-rows > *',
  );
});

test('the sheet "Sort and filter"', async ({ page }, testInfo) => {
  await startWithPreparations(page);
  await openPreparationFilter(page);
  await expectSheetFrame(page, testInfo, 'filter', 'ion-content ion-list');
});

test('the sheet "Accessories" of a preparation method', async ({
  page,
}, testInfo) => {
  await startWithPreparations(page, createPreparationDataSetWithTools());
  await openEditForm(page, PREPARATIONS.v60);
  const form: Locator = dialogTitled(page, 'Edit preparation');
  await form.getByRole('button', { name: 'Add accessory' }).click();
  await expect(
    dialogTitled(page, 'Accessories').getByRole('checkbox').first(),
  ).toBeVisible();
  await expectSheetFrame(page, testInfo, 'accessories', 'ion-content ion-list');
});

test("the sheet of a card's actions", async ({ page }, testInfo) => {
  await startWithPreparations(page);
  await openPreparationMenu(page, PREPARATIONS.v60);
  await expectSheetFrame(
    page,
    testInfo,
    'card-actions',
    'ion-content ion-list',
  );
});
