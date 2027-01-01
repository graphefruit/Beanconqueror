import { expect, type Locator, type Page } from '@playwright/test';

import { PAGE_CONTENT, waitForAnimations } from './layout';
import {
  atCardEdge,
  clippedTexts,
  misrounded,
  onSeveralLines,
  outsideViewport,
  overflowing,
  overlapping,
  smallTargets,
  type Box,
  type Edge,
  type Extent,
  type RowContent,
  type RowCorners,
  type Target,
  type TargetException,
  type TextBox,
} from './layout-rules';

/** Layout checks for the small-screen projects; the judging rules are in layout-rules.ts. */

/**
 * The page in front: an open modal, otherwise the visible routed page. Hidden tab pages stay in
 * the DOM and must not count.
 */
export async function frontPage(page: Page): Promise<Locator> {
  await waitForAnimations(page);
  // The same element list as nth() below: the locator also pierces shadow roots.
  // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
  const pages = page.locator('.ion-page');
  const index = await pages.evaluateAll((elements, content) => {
    const isFront = (element: Element) =>
      element.checkVisibility() &&
      element.getBoundingClientRect().width > 0 &&
      !element.classList.contains('ion-page-hidden') &&
      element.querySelector(content)?.checkVisibility() === true;
    const front = elements.map(isFront).lastIndexOf(true);
    if (front < 0) {
      throw new Error('no visible page with content');
    }
    return front;
  }, PAGE_CONTENT);
  return pages.nth(index);
}

/** The front page, and the tab bar while no modal covers it. */
export async function screenParts(page: Page): Promise<Locator[]> {
  const front = await frontPage(page);
  const inModal = await front.evaluate(
    (element) => element.closest('ion-modal') !== null,
  );
  // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
  const tabBar = page.locator('ion-tab-bar');
  return inModal || !(await tabBar.isVisible()) ? [front] : [front, tabBar];
}

/** Nothing scrolls sideways and nothing visible reaches past the screen's edges. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const front = await frontPage(page);
  const { scrollers, edges, viewportWidth } = await front.evaluate(
    (frontElement, content) => {
      const nameOf = (element: Element) =>
        [element.tagName.toLowerCase(), element.classList[0]]
          .filter(Boolean)
          .join('.');
      const extent = (name: string, element: Element) => ({
        name,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      });
      const contents = [...frontElement.querySelectorAll(content)];
      const scrollers: Extent[] = [
        extent('html', document.documentElement),
        extent('body', document.body),
        ...contents.map((content) =>
          extent(
            nameOf(content),
            content.shadowRoot?.querySelector('.inner-scroll') ?? content,
          ),
        ),
      ];
      // Content of a deliberately sideways-scrolling strip may lie past the edge.
      const inScroller = (element: Element) => {
        for (
          let parent = element.parentElement;
          parent && parent !== frontElement;
          parent = parent.parentElement
        ) {
          if (/auto|scroll/.test(getComputedStyle(parent).overflowX)) {
            return true;
          }
        }
        return false;
      };
      const edges: Edge[] = [...frontElement.querySelectorAll('*')]
        .filter((element) => element.checkVisibility())
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .filter((element) => !inScroller(element))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            name: nameOf(element),
            left: rect.left,
            right: rect.right,
          };
        });
      return { scrollers, edges, viewportWidth: window.innerWidth };
    },
    PAGE_CONTENT,
  );
  expect(overflowing(scrollers), 'scrolls sideways').toEqual([]);
  expect(
    [...new Set(outsideViewport(edges, viewportWidth))],
    'past the screen edge',
  ).toEqual([]);
}

/**
 * No text in `scope` is wider than its box, unless its box shortens it with an ellipsis on
 * purpose. Checks the boxes that hold text, also inside Ionic's shadow roots.
 */
export async function expectNoClippedText(scope: Locator): Promise<void> {
  const boxes = await scope.evaluateAll((roots) => {
    const result: TextBox[] = [];
    const holdsText = (element: Element) =>
      [...element.childNodes].some(
        (node) =>
          (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) ||
          (node instanceof HTMLElement &&
            getComputedStyle(node).display === 'inline' &&
            node.textContent?.trim()),
      );
    // Every clipping ancestor counts. The parent across shadow boundaries: a slotted text is clipped by its slot's box.
    const parentOf = (element: Element) =>
      element.assignedSlot ??
      element.parentElement ??
      ((element.getRootNode() as ShadowRoot).host || null);
    const visibleWidth = (element: Element, rect: DOMRect) => {
      let left = rect.left;
      let right = rect.right;
      for (let parent = parentOf(element); parent; parent = parentOf(parent)) {
        if (/hidden|clip/.test(getComputedStyle(parent).overflowX)) {
          const clip = parent.getBoundingClientRect();
          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
      }
      return right - left;
    };
    const visit = (element: Element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const measurable =
        element.checkVisibility() &&
        // Screen-reader-only texts are one pixel wide on purpose.
        rect.width > 1 &&
        rect.height > 1 &&
        !['inline', 'contents', 'none'].includes(style.display) &&
        !/auto|scroll/.test(style.overflowX) &&
        !element.matches('input, textarea, select');
      if (measurable && holdsText(element)) {
        result.push({
          name: `${element.tagName.toLowerCase()} "${element.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}"`,
          // The box plus what its own text overflows; borders count on both sides.
          contentWidth:
            rect.width + Math.max(0, element.scrollWidth - element.clientWidth),
          visibleWidth: visibleWidth(element, rect),
          ellipsis: style.textOverflow === 'ellipsis',
        });
      }
      for (const child of [
        ...element.children,
        ...(element.shadowRoot?.children ?? []),
      ]) {
        visit(child);
      }
    };
    roots.forEach(visit);
    return result;
  });
  expect(clippedTexts(boxes), 'cut-off text').toEqual([]);
}

/**
 * Every visible control on screen is at least `min` CSS pixels wide and high (Apple: 44 pt;
 * WCAG 2.5.5). `exceptions` name the controls that may be smaller and why.
 */
export async function expectTapTargets(
  page: Page,
  min: number,
  exceptions: readonly TargetException[] = [],
): Promise<void> {
  const targets: Target[] = [];
  for (const part of await screenParts(page)) {
    targets.push(
      ...(await part.evaluate((root) => {
        const controls = root.querySelectorAll(
          [
            'button',
            'a[href]',
            'input:not([type=hidden])',
            'select',
            'textarea',
            '[role=button]',
            '[role=link]',
            '[role=tab]',
            '[role=checkbox]',
            '[role=switch]',
            '[role=radio]',
            'ion-button',
            'ion-back-button',
            'ion-tab-button',
            'ion-segment-button',
            'ion-checkbox',
            'ion-toggle',
            'ion-radio',
            'ion-select',
            // Ionic marks items that react to a tap, router links included.
            'ion-item.ion-activatable',
          ].join(', '),
        );
        // A field is reached through its label as well: the field's host is the target.
        const target = (element: Element) =>
          element.matches('input, select, textarea')
            ? (element.closest('ion-input, ion-textarea, ion-item') ?? element)
            : element;
        const targets = new Set(
          [...controls]
            .filter((element) => element.checkVisibility())
            // A control inside another one is reached through it.
            .filter(
              (element) =>
                !element.parentElement?.closest(
                  'button, a[href], ion-button, ion-back-button, ion-tab-button, ion-segment-button',
                ),
            )
            .map(target),
        );
        return [...targets]
          .map((element) => {
            const rect = element.getBoundingClientRect();
            const name =
              element.getAttribute('aria-label') ??
              // Ionic moves the host's label to the native button in its shadow root.
              (element.shadowRoot ?? element)
                .querySelector('[aria-label]')
                ?.getAttribute('aria-label') ??
              element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40);
            const kind = [element.tagName.toLowerCase(), element.classList[0]]
              .filter(Boolean)
              .join('.');
            return {
              name: name ? `${kind} "${name}"` : kind,
              width: rect.width,
              height: rect.height,
              inline: getComputedStyle(element).display === 'inline',
            };
          })
          .filter((box) => box.width > 0 && box.height > 0);
      })),
    );
  }
  expect(targets.length, 'controls on screen').toBeGreaterThan(0);
  expect(smallTargets(targets, min, exceptions), 'small tap targets').toEqual(
    [],
  );
}

/**
 * The texts and controls of the rows in the cards of the front page
 * (`ion-list.bq-rows`) keep at least `min` CSS pixels from the card's edges,
 * where its rounded corners would cut them.
 */
export async function expectRowsInset(page: Page, min: number): Promise<void> {
  const front = await frontPage(page);
  const contents: RowContent[] = await front.evaluate((root) => {
    const items = [...root.querySelectorAll('ion-list.bq-rows ion-item')];
    // The underline of a field is drawn by its row, in Ionic's shadow root.
    const underlines = items
      .filter((item) =>
        item.querySelector(':scope > :is(ion-input, ion-textarea)'),
      )
      .flatMap((item) =>
        [
          ...(item.shadowRoot?.querySelectorAll('.item-native, .item-inner') ??
            []),
        ]
          .filter(
            (box) => parseFloat(getComputedStyle(box).borderBottomWidth) > 0,
          )
          .map((box) => ({
            element: box,
            label: `underline of ${item.querySelector('ion-input, ion-textarea')!.id}`,
          })),
      );
    return [
      ...items
        .flatMap((item) => [...item.children])
        .map((element) => ({ element, label: '' })),
      ...underlines,
    ]
      .filter(({ element }) => element.checkVisibility())
      .map((entry) => ({
        ...entry,
        rect: entry.element.getBoundingClientRect(),
      }))
      .filter(({ rect }) => rect.width > 0 && rect.height > 0)
      .map(({ element, label, rect }) => {
        const host = (element.getRootNode() as ShadowRoot).host ?? element;
        const card = host.closest('ion-list.bq-rows')!.getBoundingClientRect();
        const text = element.textContent?.trim().replace(/\s+/g, ' ');
        return {
          name:
            label || `${element.tagName.toLowerCase()} "${text?.slice(0, 40)}"`,
          start: rect.left - card.left,
          end: card.right - rect.right,
        };
      });
  });
  expect(contents.length, 'rows in cards').toBeGreaterThan(0);
  expect(atCardEdge(contents, min), 'row content at the card edge').toEqual([]);
}

/**
 * Each text in `scope` stays on one line, e.g. a name that ends in "…" instead of breaking, and
 * keeps its full text as title.
 */
/** Every element of `scope` shows its text whole: nothing is cut off at its end ("…"). */
export async function expectUncut(scope: Locator): Promise<void> {
  await expect(scope.first()).toBeVisible();
  const cut = await scope.evaluateAll((elements) =>
    elements
      .filter((element) => element.scrollWidth - element.clientWidth > 1)
      .map((element) => element.textContent?.trim()),
  );
  expect(cut, 'cut off at the end').toEqual([]);
}

export async function expectOneLine(scope: Locator): Promise<void> {
  await expect(scope.first()).toBeVisible();
  const untitled = await scope.evaluateAll((elements) =>
    elements
      .filter(
        (element) =>
          !element.getAttribute('title') ||
          !element.textContent
            ?.trim()
            .startsWith(element.getAttribute('title')!),
      )
      .map((element) => element.textContent?.trim()),
  );
  expect(untitled, 'without its text as title').toEqual([]);
  const texts = await scope.evaluateAll((elements) =>
    elements.map((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        name: element.textContent?.trim() ?? '',
        tops: [...range.getClientRects()].map((rect) => rect.top),
      };
    }),
  );
  expect(onSeveralLines(texts), 'on several lines').toEqual([]);
}

/**
 * The texts in `scope` are not hyphenated. Chromium on Linux has no hyphenation dictionaries, so
 * the style is checked instead of the lines.
 */
export async function expectNoHyphenation(scope: Locator): Promise<void> {
  await expect(scope.first()).toBeVisible();
  const hyphenated = await scope.evaluateAll((elements) =>
    elements
      .filter((element) => getComputedStyle(element).hyphens === 'auto')
      .map((element) => element.textContent?.trim().slice(0, 40)),
  );
  expect(hyphenated, 'hyphenated').toEqual([]);
}

/** The buttons and the value of each stepper on the front page lie side by side, not on each other. */
export async function expectSteppersApart(page: Page): Promise<void> {
  const front = await frontPage(page);
  const steppers: Box[][] = await front.evaluate((root) =>
    [...root.querySelectorAll('app-stepper')]
      .filter((stepper) => stepper.checkVisibility())
      .map((stepper) =>
        [...stepper.querySelectorAll('button, input')].map((control) => {
          const rect = control.getBoundingClientRect();
          return {
            name:
              control.getAttribute('aria-label') ??
              control.tagName.toLowerCase(),
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        }),
      ),
  );
  expect(steppers.length, 'steppers on screen').toBeGreaterThan(0);
  expect(
    steppers.flatMap(overlapping),
    'controls of a stepper on each other',
  ).toEqual([]);
}

/**
 * The rows of `card`, in order, round their corners like it: only the first at the top, only the
 * last at the bottom, also where a component of its own holds several rows. Below the title of a
 * section no row starts the card.
 */
export async function expectRowsRoundedLikeCard(card: Locator): Promise<void> {
  const rows: RowCorners[] = await card.evaluate((root) =>
    [...root.querySelectorAll('ion-item')]
      .filter((item) => !item.parentElement?.closest('ion-item'))
      .filter(
        (item) =>
          item.checkVisibility() && item.getBoundingClientRect().height > 0,
      )
      .map((item) => {
        const native = getComputedStyle(
          item.shadowRoot!.querySelector('.item-native')!,
        );
        return {
          name: item.textContent!.trim().replace(/\s+/g, ' ').slice(0, 40),
          top: parseFloat(native.borderStartStartRadius) > 0,
          bottom: parseFloat(native.borderEndStartRadius) > 0,
        };
      }),
  );
  expect(rows.length, 'rows in the card').toBeGreaterThan(1);
  const headed = await card.evaluate(
    (root) => root.previousElementSibling?.localName === 'app-section-title',
  );
  expect(misrounded(rows, headed), 'rows rounded unlike their card').toEqual(
    [],
  );
}

/**
 * The symbol at the end of each link on the front page (e.g. "opens the website") follows the
 * last word of the link, on its line and in its size, also where the link wraps.
 */
export async function expectLinkSymbolsAfterText(page: Page): Promise<void> {
  const front = await frontPage(page);
  const apart: string[] = await front.evaluate((root) =>
    [...root.querySelectorAll('a[href]')]
      .filter(
        (link) => link.querySelector('ion-icon') && link.checkVisibility(),
      )
      .flatMap((link) => {
        const icon = link.querySelector('ion-icon')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(link);
        range.setEndBefore(link.querySelector('ion-icon')!);
        const last = [...range.getClientRects()]
          .filter((box) => box.width > 0)
          .sort((a, b) => a.top - b.top || a.right - b.right)
          .at(-1)!;
        const size = parseFloat(getComputedStyle(link).fontSize);
        const name = link.textContent!.trim();
        return icon.left - last.right > 8 ||
          icon.top >= last.bottom ||
          icon.width < size * 0.9
          ? [
              `${name} (gap ${Math.round(icon.left - last.right)}, ${Math.round(icon.width)} wide)`,
            ]
          : [];
      }),
  );
  expect(apart, 'link symbols away from their text').toEqual([]);
}

/** The widths of the pictures at the start of the rows on the front page. */
export async function rowPictureSizes(page: Page): Promise<number[]> {
  const front = await frontPage(page);
  return front.evaluate((root) =>
    [...root.querySelectorAll("app-thumb[slot='start']")]
      .filter((thumb) => thumb.checkVisibility())
      .map((thumb) => Math.round(thumb.getBoundingClientRect().width)),
  );
}
