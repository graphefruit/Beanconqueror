import { expect, type Locator, type Page } from '@playwright/test';

import { openFirstBeanCard } from './beans';
import { tabKey } from './keyboard';
import { openTab } from './navigation';

/** Layout measurements shared by the tablet and phone-landscape specs. */

export interface Layout {
  /** The front page; beside the navigation rail of a landscape tablet it is narrower than the viewport. */
  pageLeft: number;
  pageWidth: number;
  maxWidth: number;
  buttonMaxWidth: number;
  /** Visible blocks of the front page's content and footer: [left, right]. */
  blocks: { name: string; left: number; right: number }[];
  /** Full-width buttons of the front page. */
  blockButtons: { name: string; width: number }[];
  /** Elements whose content is wider than their box (horizontal scrolling). */
  overflowing: string[];
}

/**
 * The content of a page, also of one that has it in the list column of its split view. Read in
 * the page, where only what is handed over is known.
 */
export const PAGE_CONTENT =
  ':scope > ion-content, :scope > app-split-view > .bq-split-list > .column > ion-content';

export async function measureLayout(page: Page): Promise<Layout> {
  return page.evaluate((content) => {
    const px = (name: string) =>
      parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(name),
      );
    const nameOf = (element: Element) =>
      [element.tagName.toLowerCase(), element.classList[0]]
        .filter(Boolean)
        .join('.');
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return element.checkVisibility() && rect.width > 0 && rect.height > 0;
    };

    // The page in front: an open modal, otherwise the visible routed page.
    const pages = [...document.querySelectorAll('.ion-page')].filter(
      (element) =>
        visible(element) &&
        !element.classList.contains('ion-page-hidden') &&
        element.querySelector(content)?.checkVisibility(),
    );
    const front = pages.at(-1);
    if (!front) {
      throw new Error('no visible page with content');
    }

    const regions = front.querySelectorAll(`${content}, :scope > ion-footer`);
    const blocks = [...regions].flatMap((region) =>
      [...region.children]
        .filter((child) => child.getAttribute('slot') !== 'fixed')
        .filter(visible)
        .map((child) => {
          const rect = child.getBoundingClientRect();
          return { name: nameOf(child), left: rect.left, right: rect.right };
        }),
    );

    const blockButtons = [...front.querySelectorAll('ion-button.button-block')]
      .filter(visible)
      .map((button) => ({
        name: button.textContent?.trim() ?? nameOf(button),
        width: button.getBoundingClientRect().width,
      }));

    const scrollers = [
      document.documentElement,
      document.body,
      ...[...front.querySelectorAll(content)].map(
        (element) =>
          element.shadowRoot?.querySelector('.inner-scroll') ?? element,
      ),
    ];
    const overflowing = scrollers
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .map(nameOf);

    const area = front.getBoundingClientRect();
    return {
      pageLeft: area.left,
      pageWidth: area.width,
      maxWidth: px('--bq-content-max-width'),
      buttonMaxWidth: px('--bq-button-max-width'),
      blocks,
      blockButtons,
      overflowing,
    };
  }, PAGE_CONTENT);
}

export interface SplitLayout {
  gutter: number;
  viewportWidth: number;
  /** The list (the hub) and its detail (the group): edges and sideways scrolling. */
  hub: { left: number; right: number; sideways: boolean };
  group: { left: number; right: number; sideways: boolean };
  /** Rows and full-width buttons of the detail that reach beyond its pane. */
  outside: number;
  /** Card gutter inside each column (--bq-space-3). */
  cardInset: number;
  /** Left edge of the hub's first card and right edge of the group's first card. */
  hubCardLeft: number;
  groupCardRight: number;
}

/**
 * Measures a list beside its detail on a wide tablet (.bq-split), given the
 * detail's pane.
 */
export async function measureSplit(detail: Locator): Promise<SplitLayout> {
  return detail.evaluate((pane) => {
    const grid = pane.parentElement!;
    const [hub, group] = [...grid.children].map((pane) => {
      const { left, right } = pane.getBoundingClientRect();
      return {
        left,
        right,
        sideways: pane.scrollWidth > pane.clientWidth + 1,
      };
    });
    const outside = [
      ...pane.querySelectorAll('ion-item, ion-button.button-block'),
    ]
      .map((element) => element.getBoundingClientRect())
      .filter(
        ({ width, left, right }) =>
          width > 0 && (left < group.left - 1 || right > group.right + 1),
      ).length;
    const tokens = getComputedStyle(document.documentElement);
    const gutter = parseFloat(tokens.getPropertyValue('--bq-content-gutter'));
    const cardInset = parseFloat(tokens.getPropertyValue('--bq-space-3'));
    // Cards of the page that sit outside the group pane belong to the hub.
    const cards = [...document.querySelectorAll('ion-list, ion-card')]
      .filter((list) => list.getBoundingClientRect().width > 0)
      .map((list) => ({ list, rect: list.getBoundingClientRect() }));
    const hubCard = cards.find(({ list }) => !pane.contains(list))!;
    const groupCard = cards.find(({ list }) => pane.contains(list))!;
    return {
      gutter,
      viewportWidth: window.innerWidth,
      hub,
      group,
      outside,
      cardInset,
      hubCardLeft: hubCard.rect.left,
      groupCardRight: groupCard.rect.right,
    };
  });
}

/** The upper edge of `locator` on the screen. */
export async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, 'element has a layout box').not.toBeNull();
  return box!.y;
}

/** Waits until entry transitions have finished, so elements have their final position. */
export async function waitForAnimations(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().length))
    .toBe(0);
}

export interface SheetPanel {
  left: number;
  right: number;
  width: number;
  top: number;
  bottom: number;
  viewportWidth: number;
  sheetMaxWidth: number;
}

/**
 * Position of the open sheet's panel. On a tablet the sheet opens as a centred dialog without
 * breakpoints, so it is a .bq-sheet but no .modal-sheet.
 */
export async function measureSheet(page: Page): Promise<SheetPanel> {
  await waitForAnimations(page);
  return page.locator('ion-modal.bq-sheet').evaluate((modal) => {
    const wrapper = modal.shadowRoot!.querySelector('.modal-wrapper')!;
    const rect = wrapper.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      top: rect.top,
      bottom: rect.bottom,
      viewportWidth: window.innerWidth,
      sheetMaxWidth: parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          '--bq-sheet-max-width',
        ),
      ),
    };
  });
}

/** Opens the menu sheet of the first bean card; needs a bean (startWithFirstBrew). */
export async function openBeanMenuSheet(page: Page): Promise<void> {
  await openTab(page, 'Beans');
  // From the keyboard: on a phone turned sideways the tab bar covers the button.
  await (await openFirstBeanCard(page)).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('ion-modal.bq-sheet').getByRole('menuitem').first(),
  ).toBeVisible();
}

/**
 * Shortens the viewport the way an open on-screen keyboard does: the screen keeps its
 * size. page.setViewportSize would resize the emulated screen as well. Chromium only.
 */
export async function shortenViewportForKeyboard(
  page: Page,
  height: number,
): Promise<void> {
  const { width } = page.viewportSize()!;
  const screen = await page.evaluate(() => ({
    width: window.screen.width,
    height: window.screen.height,
    deviceScaleFactor: window.devicePixelRatio,
  }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: screen.deviceScaleFactor,
    mobile: true,
    screenWidth: screen.width,
    screenHeight: screen.height,
  });
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(height);
}

/**
 * Presses Tab from where focus is now and returns the indexes of `controls` in
 * the order focus first reaches them. Controls in between are passed over.
 */
export async function tabOrder(
  page: Page,
  controls: Locator[],
  maxPresses = 30,
): Promise<number[]> {
  const reached: number[] = [];
  for (
    let press = 0;
    press < maxPresses && reached.length < controls.length;
    press++
  ) {
    await page.keyboard.press(tabKey(page));
    for (const [index, control] of controls.entries()) {
      // On iOS Ionic briefly shows a copy of a focused field while it scrolls
      // it above the keyboard.
      const focused = await control
        .and(page.locator(':not(.cloned-input)'))
        .evaluate(
          (element) =>
            (element.getRootNode() as Document | ShadowRoot).activeElement ===
            element,
        );
      if (focused && !reached.includes(index)) {
        reached.push(index);
      }
    }
  }
  return reached;
}
