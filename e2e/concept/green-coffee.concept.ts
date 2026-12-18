import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import { deleteSheet } from '../support/roasting';
import {
  FRAME,
  greenBeanActionDe,
  openGreenBeansDe,
  startWithFrameData,
} from './frame-data';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The green coffee against the frames of the concept "Rösten": the list
 * (closed and with an opened card), the details and the sheet before
 * deleting, each the boxes of head, first card and its parts relative to the
 * page, and a picture of app and frame. Run with CONCEPT_FRAMES on the folder
 * of the concept and CONCEPT_PAGE on its page (`v6-roesten/index.html`).
 */

test.use({ appLanguage: 'de' });

type Screen = 'list' | 'open' | 'detail' | 'delete';

const LIST_APP: Targets = {
  back: 'app-green-beans ion-back-button',
  title: 'app-green-beans app-list-head h1',
  search: 'app-green-beans app-list-head ion-searchbar',
  filter: 'app-green-beans app-list-filter-button ion-button',
  card: 'app-green-bean-card',
  name: 'app-green-bean-card .title',
  line: 'app-green-bean-card .sub',
  rating: 'app-green-bean-card app-card-rating',
  rest: 'app-green-bean-card app-bean-rest',
  values: 'app-green-bean-card [bqValues]',
  actions: 'app-green-bean-card app-card-actions',
  add: 'app-green-beans app-add-button button',
};

const LIST_FRAME: Targets = {
  back: '.rbar .rback',
  title: '.rlh .rtitle',
  search: '.rlh .rsf',
  filter: '.rlh .rfil',
  card: '.rlist .rc',
  name: '.rlist .rc .rtt',
  line: '.rlist .rc .rsub',
  rating: '.rlist .rc .rmline',
  rest: '.rlist .rc .rrest',
  values: '.rlist .rc .rvals, .rlist .rc dl',
  actions: '.rlist .rc .racts, .rlist .rc .rbtns',
  add: '.rfab',
};

const DETAIL_APP: Targets = {
  bar: 'app-green-bean-detail-page app-detail-bar ion-toolbar',
  edit: 'app-green-bean-detail-page app-detail-bar .edit',
  head: 'app-green-bean-detail-page app-detail-head',
  name: 'app-green-bean-detail-page app-detail-head h2',
  rest: 'app-green-bean-detail-page app-detail-head .rest',
  roasts: 'app-green-bean-detail-page app-detail-group',
  row: 'app-green-bean-detail-page app-roast-rows .row',
  main: 'app-green-bean-detail-page ion-footer app-save-line ion-button',
};

const DETAIL_FRAME: Targets = {
  bar: '.rdbar',
  edit: '.rdbar .redit',
  head: '.rdh',
  name: '.rdh h2, .rdh .rnm',
  rest: '.rdh .rrest',
  roasts: '.rdg',
  row: '.rdg .rr',
  main: '.rsave button',
};

const SHEET_APP: Targets = {
  title: 'app-delete-sheet h1',
  text: 'app-delete-sheet p',
  archive: 'app-delete-sheet ion-button.bq-primary',
  remove: 'app-delete-sheet ion-button.bq-text',
};

const SHEET_FRAME: Targets = {
  title: '.sheet h2, .sheet h1',
  text: '.sheet p',
  archive: '.sheet .bp, .sheet button.pri',
  remove: '.sheet .bt, .sheet button.dang',
};

/** The frame and its state for each screen of the app. */
const FRAMES: Record<Screen, { anchor: string; state: string }> = {
  list: { anchor: 'figure#r-gl', state: 'std' },
  open: { anchor: 'figure#r-gl', state: 'auf' },
  detail: { anchor: 'figure#r-gd', state: 'std' },
  delete: { anchor: 'figure#r-del', state: 'blatt' },
};

async function show(page: Page, screen: Screen): Promise<void> {
  await startWithFrameData(page, 'de');
  await openGreenBeansDe(page);
  if (screen === 'open') {
    // At 200 % the card is below the first screen, which the list renders only.
    const search = page.getByRole('searchbox', {
      name: 'Rohkaffee durchsuchen',
    });
    await search.fill(FRAME.kenia);
    await search.blur();
    const head = page
      .getByRole('button', { name: new RegExp(`^${FRAME.kenia} ?(,|$)`) })
      .first();
    await head.click();
  } else if (screen === 'detail') {
    await greenBeanActionDe(page, FRAME.kenia, 'Details');
    await expect(page).toHaveURL(/\/home\/profile\/green-beans\/[^/]+$/);
  } else if (screen === 'delete') {
    await greenBeanActionDe(page, FRAME.kenia, 'Löschen');
    await expect(deleteSheet(page)).toBeVisible();
  }
  await waitForAnimations(page);
}

async function check(
  page: Page,
  testInfo: TestInfo,
  screen: Screen,
  textScale: string,
): Promise<void> {
  await show(page, screen);
  const name = `green-coffee/${screen}-${textScale}-${testInfo.project.name}`;
  const [app, frameTargets] =
    screen === 'detail'
      ? [DETAIL_APP, DETAIL_FRAME]
      : screen === 'delete'
        ? [SHEET_APP, SHEET_FRAME]
        : [LIST_APP, LIST_FRAME];
  const appBoxes = await measure(page, app, conceptFile(`${name}-app`));
  // On a tablet the list and its detail side by side are a frame of their own.
  const anchor =
    tablet(testInfo) && screen !== 'delete'
      ? 'figure#r-tg'
      : FRAMES[screen].anchor;
  const { framePage, frame } = await openFrameIn(
    page,
    process.env['CONCEPT_PAGE'] ?? 'index.html',
    `${anchor} .ph`,
    {
      controls: anchor,
      state: FRAMES[screen].state,
      textScale: Number(textScale),
    },
  );
  const drawn = await measure(
    frame,
    frameTargets,
    conceptFile(`${name}-frame`),
  );
  await framePage.close();
  await page.bringToFront();
  const body = `${JSON.stringify({ app: appBoxes, frame: drawn }, null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-boxes.json`), body);
  await testInfo.attach(`${screen}-boxes`, {
    body,
    contentType: 'application/json',
  });
}

const tablet = (testInfo: TestInfo) => testInfo.project.name.includes('tablet');

for (const screen of ['list', 'open', 'detail', 'delete'] as const) {
  test(`green coffee ${screen} against its frame`, async ({
    page,
  }, testInfo) => {
    test.skip(
      screen === 'detail' && tablet(testInfo),
      'beside the list on a tablet: the list there shows it',
    );
    const textScale = testInfo.project.name.includes('text200') ? '2' : '1';
    await check(page, testInfo, screen, textScale);
  });
}
