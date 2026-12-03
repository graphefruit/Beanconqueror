import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * axe with "page-has-heading-one" checked for real. axe passes the rule
 * whenever it takes the page for a modal, and it does so for every Ionic
 * screen, whose layers fill the viewport. The rule then passed on screens
 * without any level-1 heading.
 */
const AXE_SOURCE = `${readFileSync(
  require.resolve('axe-core/axe.min.js', {
    paths: [dirname(require.resolve('@axe-core/playwright'))],
  }),
  'utf8',
)}
axe.configure({
  checks: [
    {
      id: 'page-has-heading-one',
      options: {
        selector:
          'h1:not([role], [aria-level]), :is(h1, h2, h3, h4, h5, h6):not([role])[aria-level=1], [role=heading][aria-level=1]',
        passForModal: false,
      },
    },
  ],
});`;

export function axe(page: Page): AxeBuilder {
  // The app blocks pinch zoom on purpose (see typography.spec.ts); text
  // still follows the user's text size.
  return new AxeBuilder({ page, axeSource: AXE_SOURCE }).disableRules([
    'meta-viewport',
  ]);
}

const WCAG_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

// Angular derives these attribute names from the component's template and styles, so they
// change with unrelated edits and would churn the baseline.
const EMULATED_ENCAPSULATION_ATTRIBUTE = /\[_ng(?:content|host)-[^\]]*\]/g;

/**
 * Lets entry and theme transitions finish so axe does not measure half-faded colours.
 * Transitions only exist after the next style recalculation, hence the frames first, and
 * `document.getAnimations()` leaves out those inside Ionic's shadow roots (e.g. segments).
 * Ionic hides the page left behind only a frame or more after its animation ended; until
 * then axe would scan both pages.
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const nextFrame = () =>
      new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    const collect = (root: Document | ShadowRoot): Animation[] => [
      ...root.getAnimations(),
      ...[...root.querySelectorAll('*')].flatMap((element) =>
        element.shadowRoot ? collect(element.shadowRoot) : [],
      ),
    ];
    const running = () =>
      collect(document).filter(
        (animation) =>
          animation.playState === 'running' &&
          animation.effect?.getComputedTiming().iterations !== Infinity,
      );
    const leftPageShown = () =>
      [...document.querySelectorAll('ion-router-outlet')].some(
        (outlet) =>
          outlet.querySelectorAll(':scope > .ion-page:not(.ion-page-hidden)')
            .length > 1,
      );
    await nextFrame();
    await nextFrame();
    for (
      let pending = running();
      pending.length > 0 || leftPageShown();
      pending = running()
    ) {
      await Promise.all(
        pending.map((animation) => animation.finished.catch(() => undefined)),
      );
      await nextFrame();
    }
  });
}

/**
 * The axe violations of the screen as "<rule id> | <target selector>", the keys of
 * `accessibility-baseline.json`.
 */
export async function scan(page: Page): Promise<string[]> {
  await settle(page);
  const results = await axe(page).withTags(WCAG_TAGS).analyze();
  const keys = results.violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${violation.id} | ${node.target
          .map(String)
          .join(' >>> ')
          .replace(EMULATED_ENCAPSULATION_ATTRIBUTE, '')}`,
    ),
  );
  return [...new Set(keys)].sort();
}

/** Switches the app to the dark palette and back, as the theme setting does. */
export async function setDarkTheme(page: Page, dark: boolean): Promise<void> {
  await page.evaluate(
    (on) => document.documentElement.classList.toggle('ion-palette-dark', on),
    dark,
  );
}

/**
 * axe finds nothing on the screen in light and in dark; `exclude` names
 * selectors of known findings, each with its reason at the call.
 */
export async function expectNoAxeViolations(
  page: Page,
  ...exclude: string[]
): Promise<void> {
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await settle(page);
    let builder = axe(page);
    for (const selector of exclude) {
      builder = builder.exclude(selector);
    }
    const results = await builder.analyze();
    expect(
      results.violations.map(
        ({ id, nodes }) =>
          `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
      ),
      dark ? 'dark' : 'light',
    ).toEqual([]);
  }
  await setDarkTheme(page, false);
}

/** Text at 200 %, as with the largest text size of the system. */
export async function doubleTextSize(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
}
