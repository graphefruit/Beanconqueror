import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { compare } from './compare';
import { formOpened } from './form';
import {
  editBeanDe,
  FRAME,
  openBeansDe,
  openRoastingMachinesDe,
  startWithFrameData,
} from './frame-data';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The roasting machines against their frames of the concept, in German: the
 * list (closed and opened card, archive row), the detail of a machine with
 * its roasts, the form and the sheet of the roast mask. Measures and
 * pictures of both sides go to CONCEPT_DIR with the differences; the data of
 * the app is the one of the frames as far as the app has it. Run with
 * CONCEPT_FRAMES on the folder of the concept and CONCEPT_PAGE on its page.
 */

test.use({ appLanguage: 'de' });

interface Screen {
  readonly name: string;
  /** The frame and its state (Zustand). */
  readonly anchor: string;
  readonly state: string;
  readonly app: Targets;
  readonly frame: Targets;
  /** Shows the screen in the app. */
  readonly open: (page: Page) => Promise<void>;
}

const LIST_APP: Targets = {
  title: 'app-list-head .title',
  card: 'app-roasting-machine-card',
  head: 'app-roasting-machine-card button.head',
  name: 'app-roasting-machine-card .title .first',
  sub: 'app-roasting-machine-card .sub',
  facts: 'app-roasting-machine-card .bq-facts',
  actions: 'app-roasting-machine-card app-card-actions',
  archive: 'app-archive-row button',
  add: 'app-add-button button',
};
const LIST_FRAME: Targets = {
  title: 'h1.rtitle',
  card: 'article.rc.eq',
  head: 'article.rc.eq .rhd',
  name: 'article.rc.eq .rtt',
  sub: 'article.rc.eq .rsub',
  facts: 'article.rc.eq .rfacts',
  actions: 'article.rc.eq .rpanel',
  archive: '.rarow',
  add: '.rfab',
};

const DETAIL_APP: Targets = {
  bar: 'app-roasting-machine-detail-page app-detail-bar ion-toolbar',
  edit: 'app-roasting-machine-detail-page app-detail-bar .edit',
  photo: 'app-roasting-machine-detail .bq-detail-photo',
  title: 'app-roasting-machine-detail .title',
  values: 'app-roasting-machine-detail app-value-row',
  section: 'app-roasting-machine-detail app-section-title',
  row: 'app-roasting-machine-detail ion-item.roast',
  all: 'app-roasting-machine-detail ion-item.all',
};
const DETAIL_FRAME: Targets = {
  bar: '.rdbar',
  edit: '.rdbar .redit',
  photo: '.rmd .rart.photo',
  title: '.rmd h2.mt',
  values: '.rmd dl.rvr',
  section: '.rmd h3.rst',
  row: '.rmd .rr:not(.all)',
  all: '.rmd .rr.all',
};

const FORM_APP: Targets = {
  head: 'app-roasting-machine-form ion-toolbar',
  save: 'app-roasting-machine-form ion-button.save',
  name: 'app-roasting-machine-form app-cell.name',
  notes: 'app-roasting-machine-form app-cell.notes',
  photos: 'app-roasting-machine-form photo-add',
};
const FORM_FRAME: Targets = {
  head: '.fh',
  save: '.fh .save',
  name: 'label.cell',
  notes: 'label.notes',
  photos: '.card .row',
};

const SHEET_APP: Targets = {
  search: 'app-machine-pick-sheet ion-searchbar',
  add: 'app-machine-pick-sheet button.add',
  head: 'app-machine-pick-sheet h3.head',
  option: 'app-machine-pick-sheet [role="radio"]',
  mark: 'app-machine-pick-sheet [role="radio"] .mark',
};
const SHEET_FRAME: Targets = {
  search: '.sheet .srch',
  add: '.sheet .addrow',
  head: '.sheet h3',
  option: '.sheet .opt',
  mark: '.sheet .opt .rd',
};

const openMachines = openRoastingMachinesDe;

async function openCard(page: Page): Promise<void> {
  await openMachines(page);
  await page
    .getByRole('button', { name: new RegExp(`^${FRAME.machine}`) })
    .first()
    .click();
}

const SCREENS: readonly Screen[] = [
  {
    name: 'list',
    anchor: '#r-ml',
    state: 'std',
    app: LIST_APP,
    frame: LIST_FRAME,
    open: openMachines,
  },
  {
    name: 'list-open',
    anchor: '#r-ml',
    state: 'auf',
    app: LIST_APP,
    frame: LIST_FRAME,
    open: openCard,
  },
  {
    name: 'detail',
    anchor: '#r-md',
    state: 'std',
    app: DETAIL_APP,
    frame: DETAIL_FRAME,
    open: async (page) => {
      await openCard(page);
      await page.getByRole('button', { name: 'Details', exact: true }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: FRAME.machine }),
      ).toBeVisible();
    },
  },
  {
    name: 'form',
    anchor: '#r-mf',
    state: 'neu',
    app: FORM_APP,
    frame: FORM_FRAME,
    open: async (page) => {
      await openMachines(page);
      await page
        .getByRole('button', { name: 'Röstmaschine hinzufügen' })
        .first()
        .click();
      // A dialog on a phone, the right column on a tablet.
      await expect(
        page
          .getByRole('heading', { name: 'Neue Röstmaschine' })
          .filter({ visible: true }),
      ).toHaveCount(1);
    },
  },
];

async function check(
  page: Page,
  testInfo: TestInfo,
  screen: Screen,
  scope: Locator | Page,
): Promise<void> {
  const textScale = testInfo.project.name.includes('text200') ? 2 : 1;
  const tag = `machines-${screen.name}-${testInfo.project.name}`;
  const app = await measure(scope, screen.app, conceptFile(`${tag}-app`));
  const [file] = (process.env['CONCEPT_PAGE'] ?? 'index.html').split('#');
  // On a tablet the list and its detail side by side are a frame of their own.
  const anchor =
    testInfo.project.name.includes('tablet') && screen.anchor === '#r-ml'
      ? '#r-tm'
      : screen.anchor;
  const { framePage, frame } = await openFrameIn(page, file, anchor, {
    controls: anchor,
    state: screen.state,
    textScale,
  });
  const drawn = await measure(
    frame.locator('.ph'),
    screen.frame,
    conceptFile(`${tag}-frame`),
  );
  await framePage.close();
  await page.bringToFront();
  expect(Object.values(app).some((box) => box !== null)).toBe(true);
  const body = `${JSON.stringify(compare(app, drawn), null, 2)}\n`;
  writeFileSync(conceptFile(`${tag}-deviations.json`), body);
  await testInfo.attach(tag, { body, contentType: 'application/json' });
}

for (const screen of SCREENS) {
  test(`roasting machines: ${screen.name} against the concept`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    test.skip(testInfo.project.name.includes('webkit'), 'measured in Chromium');
    test.skip(
      screen.name === 'detail' && testInfo.project.name.includes('tablet'),
      'beside the list on a tablet: the list there shows it',
    );
    await startWithFrameData(page, 'de');
    await screen.open(page);
    await check(page, testInfo, screen, page);
  });
}

test('roasting machines: the sheet of the roast mask against the concept', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  test.skip(testInfo.project.name.includes('webkit'), 'measured in Chromium');
  await startWithFrameData(page, 'de');
  await openBeansDe(page);
  // The roast mask opens from the bean page of a roasted bean.
  await editBeanDe(page, FRAME.kenia);
  await formOpened(page, /^Bohne bearbeiten$/);
  await page.getByRole('button', { name: /^Röstung bearbeiten/ }).click();
  await formOpened(page, /^Röstung bearbeiten$/);
  await page
    .getByRole('button', { name: /^Röstmaschine/ })
    .first()
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Röstmaschine wählen' }),
  ).toBeVisible();
  await check(
    page,
    testInfo,
    {
      name: 'sheet',
      anchor: '#r-pk',
      state: 'blatt',
      app: SHEET_APP,
      frame: SHEET_FRAME,
      open: () => Promise.resolve(),
    },
    page,
  );
});
