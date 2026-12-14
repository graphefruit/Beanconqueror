import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { beanCards, openBeansTab, startWithBeans } from '../support/beans';
import {
  brewCards,
  createBrewListDataSet,
  startWithBrews,
} from '../support/brew-list';
import { viewButton, viewChoice, viewSheet } from '../support/card-level';
import { waitForAnimations } from '../support/layout';
import { compare } from './compare';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';
import { settledSheet } from './sheet';

/**
 * The sheet "View" and the cards of the brew and the bean list in each view, against the frame
 * of the sheet in the concept (drawn at 390 pt, light).
 */

const APP: Targets = {
  button: 'ion-button.card-level',
  title: 'app-choice-sheet app-sheet-head h1',
  radios: 'app-choice-sheet ion-list:first-of-type',
  radioRow: 'app-choice-sheet ion-list:first-of-type ion-item',
  radioLabel: 'app-choice-sheet ion-radio .label',
  radioHint: 'app-choice-sheet ion-radio .hint',
  editRows: 'app-choice-sheet ion-list:nth-of-type(2)',
  editRow: 'app-choice-sheet ion-list:nth-of-type(2) ion-item',
};
const IN_FRAME: Targets = {
  button: '[data-bqlh="view"]',
  title: '.bq-sheet5-title',
  radios: '.bq-sheet5 fieldset .bq-rows',
  radioRow: '.bq-radio-row',
  radioLabel: '.bq-radio-row .av-vt b',
  radioHint: '.bq-radio-row .av-vt span',
  editRows: '.bq-sheet5 .bq-rows:has(.bq-navrow)',
  editRow: '.bq-navrow',
};

const LEVELS = ['Compact', 'Standard', 'Detailed'] as const;

async function shoot(page: Page, name: string): Promise<void> {
  await waitForAnimations(page);
  await page.screenshot({ path: conceptFile(`${name}.png`) });
}

async function choose(page: Page, level: string): Promise<void> {
  await viewButton(page).click();
  await viewChoice(page, level).click();
  await expect(viewSheet(page)).toBeHidden();
}

async function againstFrame(page: Page, testInfo: TestInfo, list: string) {
  const name = `card-level-sheet/${testInfo.project.name}-${list}-sheet`;
  await viewButton(page).click();
  await expect(viewSheet(page)).toBeVisible();
  // At any text size the last row can be scrolled to.
  const edit = viewSheet(page).getByRole('button', { name: /^Edit views/ });
  await edit.scrollIntoViewIfNeeded();
  // WebKit rounds the edge of the sheet by part of a pixel.
  await expect(edit).toBeInViewport({ ratio: 0.99 });
  await waitForAnimations(page);
  await page.screenshot({ path: conceptFile(`${name}-end.png`) });
  const sheet = await settledSheet(page);
  const app = await measure(page, APP, conceptFile(`${name}-app`));
  expect(app['title'], 'the app is measured').not.toBeNull();
  // The gaps the frame sets: head to rows 12, last row to the end 16.
  const gaps = await sheet.evaluate((modal) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const head = modal.querySelector('app-sheet-head')!;
    const content = modal.querySelector('app-choice-sheet ion-content')!;
    const lists = [...modal.querySelectorAll('app-choice-sheet ion-list')];
    const last = lists[lists.length - 1];
    const style = getComputedStyle(lists[0]);
    return {
      headToRows: box(lists[0]).top - box(head).bottom,
      firstListMarginTop: style.marginTop,
      contentPaddingTop:
        getComputedStyle(content).getPropertyValue('--padding-top'),
      lastToContentEnd: box(content).bottom - box(last).bottom,
      contentHeight: box(content).height,
      scrollHeight:
        content.shadowRoot?.querySelector('.inner-scroll')?.scrollHeight,
    };
  });
  writeFileSync(conceptFile(`${name}-gaps.json`), JSON.stringify(gaps));
  await page.keyboard.press('Escape');
  await expect(viewSheet(page)).toBeHidden();
  if (page.viewportSize()!.width !== 390 || list !== 'brews') {
    return;
  }
  const { framePage, frame } = await openFrameIn(
    page,
    'v5-ansicht/index.html',
    '#f-e-blatt',
  );
  await frame.scrollIntoViewIfNeeded();
  const drawn = await measure(frame, IN_FRAME, conceptFile(`${name}-frame`));
  await framePage.close();
  const body = `${JSON.stringify(compare(app, drawn), null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-deviations.json`), body);
}

test('brew list in each view and its sheet', async ({ page }, testInfo) => {
  // The app follows the colour scheme of the project.
  await startWithBrews(page, createBrewListDataSet({ theme_mode: 'DEVICE' }));
  await expect(brewCards(page).first()).toBeVisible();
  for (const level of LEVELS) {
    await choose(page, level);
    await shoot(
      page,
      `card-level-sheet/${testInfo.project.name}-brews-${level.toLowerCase()}`,
    );
  }
  await choose(page, 'Standard');
  await againstFrame(page, testInfo, 'brews');
});

test('bean list in each view and its sheet', async ({ page }, testInfo) => {
  await startWithBeans(page, { settings: { theme_mode: 'DEVICE' } });
  await openBeansTab(page);
  await expect(beanCards(page).first()).toBeVisible();
  for (const level of LEVELS) {
    await choose(page, level);
    await shoot(
      page,
      `card-level-sheet/${testInfo.project.name}-beans-${level.toLowerCase()}`,
    );
  }
  await choose(page, 'Standard');
  await againstFrame(page, testInfo, 'beans');
});
