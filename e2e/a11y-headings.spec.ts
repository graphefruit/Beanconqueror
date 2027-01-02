import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe } from './support/axe';
import { BEANS } from './support/bean-data';
import {
  beanCard,
  beanCardHead,
  dialogsClosed,
  showBeanSegment,
  startWithBeans,
} from './support/beans';
import { brewCardHead, brewCards } from './support/brew-list';
import {
  headingOutline,
  headingsInButtons,
  outlineProblems,
} from './support/headings';
import { showScreen as show } from './support/navigation';
import { preparationCards, preparationNames } from './support/preparations';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { startsWith, text, type Language } from './support/texts';

/**
 * Screen reader users move through a screen from heading to heading. Every
 * screen and dialog has its title as the one level-1 heading, sections and the
 * cards of a list are level 2, and labels, values and figures are no headings.
 * Checked in English and German, by the outline and by axe.
 */

/** The app's text for a key, in the language under test. */
type Texts = (key: string, params?: Record<string, string>) => string;

/**
 * Every screen of the app that can be reached without a device, in parts: one walk through all
 * 36 screens took 85 s, more than a shard could balance.
 */
const SCREENS: {
  part: string;
  routes: string[];
  prepare?: (page: Page, t: Texts) => Promise<void>;
}[] = [
  {
    part: 'Home and the lists',
    // The walk starts on Home: showing it again would wait for a screen change.
    routes: [
      '/home/brews',
      '/home/dashboard',
      '/home/beans',
      '/home/profile',
      '/home/profile/preparations',
      '/home/profile/mills',
      '/home/profile/water',
      '/home/profile/graph',
      '/home/profile/statistic',
      '/home/profile/statistic/beans',
      '/home/profile/statistic/beans/customize',
    ],
  },
  {
    part: 'the fields',
    routes: [
      '/home/profile/fields',
      '/home/profile/fields/template',
      '/home/profile/fields/beans/form',
      '/home/profile/fields/beans/card',
      // The views of the brew card and the template at its tab "Card".
      '/home/brews/card-views',
      '/home/brews/card-views/template',
    ],
  },
  {
    part: 'the settings',
    routes: [
      '/home/profile/settings/geraete',
      '/home/profile/settings/bruehen',
      '/home/profile/settings/bohnen',
      '/home/profile/settings/daten',
      '/home/profile/settings/allgemein',
      '/home/profile/settings/darstellung',
      '/home/profile/settings/datenschutz',
      '/home/profile/settings/info',
    ],
  },
  {
    part: 'the information',
    routes: [
      '/home/profile/info/contact',
      '/home/profile/info/about',
      '/home/profile/info/logs',
      '/home/profile/info/logs/view',
      '/home/profile/info/licences',
      '/home/profile/info/privacy',
      '/home/profile/info/terms',
      '/home/profile/info/impressum',
      '/home/profile/info/cookie',
    ],
  },
  {
    part: 'roasting, the helpers and the barista mode',
    routes: [
      '/home/profile/green-beans',
      '/home/profile/roasting-machines',
      '/helper',
      '/helper/brew-ratio',
      '/helper/water-hardness',
      '/baristamode/barista',
      '/baristamode/brews',
      '/baristamode/statistics',
    ],
    // Lists without entries in the data set get one through their form.
    prepare: async (page, t) => {
      await show(page, '/home/profile/green-beans');
      await addBy(page, t('A11Y.ADD_GREEN_BEAN'));
      await addNamed(page, t, 'Kenya AA');
      await show(page, '/home/profile/roasting-machines');
      await addBy(page, t('ROASTING_MACHINE_ADD'));
      await addNamed(page, t, 'Kaffeeröster 1');
    },
  },
];

/**
 * The card components of the lists. The redesigned cards (beans, brews,
 * grinders, methods, waters, green coffee) are one button each, without
 * heading.
 */
const LIST_CARDS: Record<string, string> = {
  '/home/profile/info/licences': 'licences app-section-card',
};

async function start(page: Page, language: Language): Promise<void> {
  const data = generateDataSet({
    brews: 20,
    beans: 6,
    seed: 3,
    endDate: new Date('2026-11-01T18:00:00Z'),
  });
  data.SETTINGS[0].language = language;
  data.SETTINGS[0].welcome_page_showed = true;
  // The data set has no graphs; the list of graphs needs some.
  const graphs = ['Blooming', 'Turbo'].map((name, index) => ({
    name,
    note: '',
    flow_profile: '',
    finished: false,
    config: { uuid: `graph-${index}`, unix_timestamp: 1_761_000_000 + index },
  }));
  await seedDatabase(page, { ...data, GRAPH: graphs });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  // The start-up navigation to Home would undo an earlier one.
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await expect(
    page.getByRole('heading', { level: 1, name: text(language, 'NAV_HOME') }),
  ).toBeVisible();
}

async function expectOutline(page: Page, view: string): Promise<void> {
  await expect
    .poll(async () => outlineProblems(await headingOutline(page)), {
      message: `heading outline of ${view}`,
    })
    .toEqual([]);
  expect
    .soft(await headingsInButtons(page), `headings inside buttons on ${view}`)
    .toEqual([]);
  const results = await axe(page)
    .withRules(['page-has-heading-one', 'heading-order', 'empty-heading'])
    .analyze();
  expect
    .soft(
      results.violations.map(({ id, nodes }) => `${id} (${nodes.length})`),
      `axe heading rules on ${view}`,
    )
    .toEqual([]);
}

function visible(locator: Locator): Locator {
  return locator.filter({ visible: true });
}

async function addBy(page: Page, buttonName: string): Promise<void> {
  await visible(page.getByRole('button', { name: buttonName, exact: true }))
    .first()
    .click();
}

for (const language of ['en', 'de'] as const) {
  test.describe(language, () => {
    const t: Texts = (key, params) => text(language, key, params);

    for (const { part, routes, prepare } of SCREENS) {
      test(`every screen of ${part} has its title as the one level-1 heading`, async ({
        page,
      }) => {
        // Every screen shown by popstate stays in Ionic's stack (since Ionic
        // 9.0.13), so the later checks walk a larger page.
        test.setTimeout(90_000);
        await start(page, language);
        await prepare?.(page, t);

        for (const route of routes) {
          await show(page, route);
          await expectOutline(page, route);
          const card = LIST_CARDS[route];
          if (card) {
            const cards = visible(page.locator(card));
            await expect(cards.first()).toBeVisible();
            // The virtual scroll may recycle a card while the loop runs.
            await expect(async () => {
              for (const each of await cards.all()) {
                await expect(
                  each.getByRole('heading', { level: 2 }),
                  `each card on ${route} has its title as the one level-2 heading`,
                ).toHaveCount(1, { timeout: 1000 });
              }
            }).toPass();
          }
        }
      });
    }

    test('the detail page of a preparation method has the kind in its bar as the one level-1 heading', async ({
      page,
    }) => {
      await start(page, language);
      await show(page, '/home/profile/preparations');
      // The first card opens; "All details" in its sheet "More actions" shows the
      // method on a page of its own.
      const card = preparationCards(page).first();
      await expect(card).toBeVisible();
      const [name] = await preparationNames(page);
      await card.getByRole('button').first().click();
      await addBy(page, t('A11Y.OPTIONS_FOR', { name }));
      await page
        .getByRole('menuitem', { name: t('DETAIL_ALL'), exact: true })
        .click();
      await expect(page).toHaveURL(/\/home\/profile\/preparations\/[^/]+$/);
      // The sheet slides out after its action started.
      await dialogsClosed(page);
      // The bar names the kind, as on every detail; the name heads the page below it.
      await expect(
        page.getByRole('heading', { level: 2, name, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: t('BREW_DATA_PREPARATION_METHOD'),
          exact: true,
        }),
      ).toBeVisible();
      await expectOutline(page, 'the preparation method detail page');
    });

    const dialogs: {
      name: string;
      route: string;
      open: (page: Page, t: Texts) => Promise<void>;
      sections?: string[];
      /** Level-3 headings among those of the dialog: groups of values. */
      groups?: string[];
    }[] = [
      {
        name: 'add bean',
        route: '/home/beans',
        open: (page, t) => addBy(page, t('ADD_BEAN')),
      },
      {
        name: 'bean details',
        route: '/home/beans',
        open: async (page, t) => {
          // "…" is at the end of an opened card.
          await visible(page.getByRole('listitem'))
            .first()
            .getByRole('button')
            .first()
            .click();
          await details(
            page,
            startsWith(t('A11Y.OPTIONS_FOR', { name: '' })),
            t('DETAIL_ALL'),
          );
        },
        // The name of the bean heads its groups.
        groups: ['BEAN_DETAIL_GROUP_ROAST', 'BEAN_DETAIL_GROUP_PURCHASE'],
      },
      {
        name: 'add brew',
        route: '/home/brews',
        open: (page, t) => addBy(page, t('ADD_BREW')),
      },
      {
        name: 'brew details',
        route: '/home/brews',
        open: async (page, t) => {
          // "…" is at the end of an opened card.
          await brewCardHead(brewCards(page).first()).click();
          await details(
            page,
            startsWith(t('A11Y.OPTIONS_FOR', { name: '' })),
            t('DETAIL'),
          );
        },
        groups: ['BREW_DETAIL_GROUP_RECIPE'],
      },
      {
        // The sheets "Sort beans" and "Filter beans" are left to the bean
        // chooser of a brew.
        name: 'sort and filter beans',
        route: '/home/beans',
        open: async (page, t) => {
          await visible(
            page.getByRole('button', {
              name: startsWith(t('LIST_FILTER_TITLE')),
            }),
          )
            .first()
            .click();
        },
      },
      {
        name: 'sort and filter brews',
        route: '/home/brews',
        open: (page, t) =>
          addBy(
            page,
            t('LIST_FILTER_SAY', { order: t('BREW_LIST_ORDER_NEWEST') }),
          ),
      },
      {
        name: 'fields of a method at its card',
        route: '/home/brews/card-views',
        open: async (page, t) => {
          // The first row is the template, the methods follow.
          await visible(page.getByRole('listitem').getByRole('button'))
            .nth(1)
            .click();
          await expect(
            page.getByRole('radio', {
              name: t('FIELDS_TAB_CARD'),
              exact: true,
            }),
          ).toBeChecked();
        },
      },
      {
        name: 'add preparation',
        route: '/home/profile/preparations',
        open: (page, t) => addBy(page, t('ADD_PREPARATION')),
      },
      {
        name: 'sort and filter preparation methods',
        route: '/home/profile/preparations',
        open: (page, t) =>
          addBy(
            page,
            t('LIST_FILTER_SORTED_SCREEN_READER', {
              sortName: t('PREPARATION_LIST_SORT_LASTUSED'),
              orderName: t('PREPARATION_LIST_ORDER_RECENT'),
            }),
          ),
      },
      {
        name: 'add water',
        route: '/home/profile/water',
        open: (page, t) => addBy(page, t('ADD_WATER')),
      },
      {
        name: 'grinder choice in the brew form',
        route: '/home/brews',
        open: async (page, t) => {
          await addBy(page, t('ADD_BREW'));
          await visible(
            page.locator('ion-select').filter({ hasText: t('BREW_DATA_MILL') }),
          )
            .first()
            .click();
          await expect(
            page.getByRole('heading', { level: 1, name: t('CHOOSE_MILL') }),
          ).toBeVisible();
        },
      },
    ];

    for (const dialog of dialogs) {
      test(`the ${dialog.name} dialog has its title as the one level-1 heading`, async ({
        page,
      }) => {
        await start(page, language);
        await show(page, dialog.route);
        await dialog.open(page, t);
        await expect(visible(page.getByRole('dialog')).last()).toBeVisible();
        await expectOutline(page, dialog.name);
        if (dialog.sections) {
          const outline = await headingOutline(page);
          expect(
            outline.filter(({ level }) => level === 2).map(({ name }) => name),
          ).toEqual(dialog.sections.map((key) => t(key)));
        }
        if (dialog.groups) {
          // The details draw their groups once the dialog has opened.
          await expect(
            visible(page.getByRole('heading', { level: 3 })).first(),
          ).toBeVisible();
          const outline = await headingOutline(page);
          expect(outline.filter(({ level }) => level === 2)).toHaveLength(1);
          expect(
            outline.filter(({ level }) => level === 3).map(({ name }) => name),
          ).toEqual(expect.arrayContaining(dialog.groups.map((key) => t(key))));
        }
      });
    }
  });
}

async function details(
  page: Page,
  options: RegExp,
  action: string,
): Promise<void> {
  await visible(page.getByRole('button', { name: options }))
    .first()
    .click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function addNamed(
  page: Page,
  t: (key: string) => string,
  name: string,
): Promise<void> {
  await page
    .getByRole('textbox', { name: new RegExp(`^${t('NAME')}`) })
    .fill(name);
  await page.getByRole('button', { name: t('SAVE'), exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.describe('bean groups', () => {
  test('the card of a frozen bag opens its portions without adding headings', async ({
    page,
  }) => {
    await startWithBeans(page);
    await showBeanSegment(page, 'Frozen');
    const bag = beanCard(page, BEANS.portion).first();
    await beanCardHead(page, BEANS.portion).click();

    await expect(beanCardHead(page, BEANS.portion)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(bag.getByRole('list')).toBeVisible();
    await expect(bag.getByRole('heading')).toHaveCount(0);
    await expectOutline(page, 'frozen beans with an open bag');
  });
});
