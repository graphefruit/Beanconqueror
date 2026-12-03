import { expect, type Locator, type Page } from '@playwright/test';

import { tabKey } from './keyboard';

/** Layout measurements shared by the tablet and phone-landscape specs. */

export interface Layout {
  viewportWidth: number;
  maxWidth: number;
  buttonMaxWidth: number;
  /** Visible blocks of the front page's content and footer: [left, right]. */
  blocks: { name: string; left: number; right: number }[];
  /** Full-width buttons of the front page. */
  blockButtons: { name: string; width: number }[];
  /** Elements whose content is wider than their box (horizontal scrolling). */
  overflowing: string[];
}

export async function measureLayout(page: Page): Promise<Layout> {
  return page.evaluate(() => {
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
        element.querySelector(':scope > ion-content'),
    );
    const front = pages.at(-1);
    if (!front) {
      throw new Error('no visible page with content');
    }

    const regions = front.querySelectorAll(
      ':scope > ion-content, :scope > ion-footer',
    );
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
      ...[...front.querySelectorAll(':scope > ion-content')].map(
        (content) =>
          content.shadowRoot?.querySelector('.inner-scroll') ?? content,
      ),
    ];
    const overflowing = scrollers
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .map(nameOf);

    return {
      viewportWidth: window.innerWidth,
      maxWidth: px('--bq-content-max-width'),
      buttonMaxWidth: px('--bq-button-max-width'),
      blocks,
      blockButtons,
      overflowing,
    };
  });
}

export interface SplitLayout {
  gutter: number;
  viewportWidth: number;
  /** The list (the hub) and its detail (the group): edges and sideways scrolling. */
  hub: { left: number; right: number; sideways: boolean };
  group: { left: number; right: number; sideways: boolean };
  /** Rows and full-width buttons of the detail that reach beyond its pane. */
  outside: number;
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
    const gutter = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        '--bq-content-gutter',
      ),
    );
    return { gutter, viewportWidth: window.innerWidth, hub, group, outside };
  });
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
  viewportWidth: number;
  sheetMaxWidth: number;
}

/** Position of the open sheet's panel. */
export async function measureSheet(page: Page): Promise<SheetPanel> {
  await waitForAnimations(page);
  return page.locator('ion-modal.modal-sheet').evaluate((modal) => {
    const wrapper = modal.shadowRoot!.querySelector('.modal-wrapper')!;
    const rect = wrapper.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      viewportWidth: window.innerWidth,
      sheetMaxWidth: parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          '--bq-sheet-max-width',
        ),
      ),
    };
  });
}

export async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('tab', { name });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Opens the bean import sheet from the beans tab. */
export async function openImportSheet(page: Page): Promise<void> {
  await openTab(page, 'Beans');
  await page.getByRole('button', { name: 'Import beans' }).click();
  await expect(
    page.locator('ion-modal.modal-sheet').getByText('Scan QR Code'),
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
