import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import { beanAction, startWithBeans } from './support/beans';
import { startWithFirstBrew } from './support/first-brew';
import { startWithSkippedFirstRun } from './support/first-run';

/**
 * Text grows with the user's text size, but the app itself does not zoom:
 * a zoomed app reaches past the screen, and people did not find out how to
 * undo it. Text fields stay at least 16px so they remain readable.
 */

const MIN_FIELD_FONT_SIZE_PX = 16;

async function fontSizesOf(fields: Locator): Promise<number[]> {
  return fields.evaluateAll((elements) =>
    elements.map((element) => parseFloat(getComputedStyle(element).fontSize)),
  );
}

test('text fields in the add-bean form are at least 16px', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  // The modal's content is slotted into Ionic's dialog element, so the fields
  // are found on the page; everything behind the modal is hidden from the
  // accessibility tree. Ionic's scroll assist keeps a disabled copy of a
  // focused input, hence enabled fields only.
  const fields = page
    .getByRole('textbox', { disabled: false })
    .or(page.getByRole('spinbutton', { disabled: false }))
    .or(page.getByRole('searchbox', { disabled: false }));
  await expect(page.getByRole('textbox', { name: /^Name/ })).toBeVisible();

  expect(await fontSizesOf(fields)).not.toHaveLength(0);
  for (const size of await fontSizesOf(fields)) {
    expect(size).toBeGreaterThanOrEqual(MIN_FIELD_FONT_SIZE_PX);
  }

  // The scale is in rem; a smaller root size (user setting) must not pull
  // fields under the iOS zoom threshold.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '12px';
  });
  for (const size of await fontSizesOf(fields)) {
    expect(size).toBeGreaterThanOrEqual(MIN_FIELD_FONT_SIZE_PX);
  }
});

test('bar chrome is not cut off at 200 % text size', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  // The user's text size scales the root font; rem-based text follows it.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  // The tab bar has a fixed height and shares the screen width between four
  // tabs, so its labels must neither overflow the button nor the bar.
  const viewportWidth = page.viewportSize()!.width;
  await expect(page.getByRole('tab')).toHaveCount(4);
  for (const tab of await page.getByRole('tab').all()) {
    const fit = await tab.evaluate((tabElement) => {
      // The tab role sits on Ionic's inner anchor; the label is slotted into
      // the host element.
      const root = tabElement.getRootNode();
      const button = root instanceof ShadowRoot ? root.host : tabElement;
      const label = button.querySelector('ion-label')!;
      const box = button.getBoundingClientRect();
      return {
        name: label.textContent?.trim(),
        left: box.left,
        right: box.right,
        clippedX: label.scrollWidth > label.clientWidth,
        clippedY: label.scrollHeight > label.clientHeight,
      };
    });
    expect(fit.left, `${fit.name} starts on screen`).toBeGreaterThanOrEqual(0);
    expect(fit.right, `${fit.name} ends on screen`).toBeLessThanOrEqual(
      viewportWidth,
    );
    expect(fit.clippedX, `${fit.name} label fits its width`).toBe(false);
    expect(fit.clippedY, `${fit.name} label fits its height`).toBe(false);
  }

  // The screen name heads the page and wraps; it must stay whole on screen.
  const title = page.getByRole('heading', {
    level: 1,
    name: 'Home',
    exact: true,
  });
  await expect(title).toBeVisible();
  const shown = await title.evaluate((heading) => ({
    right: heading.getBoundingClientRect().right,
    clipped: heading.scrollWidth > heading.clientWidth,
  }));
  expect(shown.right, 'screen title ends on screen').toBeLessThanOrEqual(
    viewportWidth,
  );
  expect(shown.clipped, 'screen title is not cut off').toBe(false);
});

test.describe('brew cards at 200 % text size', () => {
  // A fixed date keeps the cards' text the same on every run.
  const now = new Date('2026-09-23T10:30:00+02:00');

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(now);
    await startWithFirstBrew(page, now);
  });

  test('the brew list card keeps labels, date and time readable', async ({
    page,
  }) => {
    // The time with 24 hours in the time zone of the browser: "10:30",
    // "08:30" in UTC.
    const clock = await page.evaluate(
      (at) =>
        new Intl.DateTimeFormat('en', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(at),
      now.getTime(),
    );
    await page.getByRole('tab', { name: 'Brews' }).click();
    const card = page.locator('brew app-brew-card').first();
    await expect(card).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });

    const layout = await card.evaluate((cardElement, clock) => {
      const lines = [
        ...cardElement.querySelectorAll(
          '.bq-card-value-label, .bq-card-value-text',
        ),
      ].map((part) => {
        const style = getComputedStyle(part);
        return {
          text: part.textContent?.trim(),
          fontSize: parseFloat(style.fontSize),
          lineHeight: parseFloat(style.lineHeight),
        };
      });
      const sub = cardElement.querySelector('.sub')!;
      const title = cardElement
        .querySelector('.title')!
        .getBoundingClientRect();
      const values = cardElement
        .querySelector('.values')!
        .getBoundingClientRect();
      return {
        lines,
        clockShown: !!sub.textContent?.includes(clock),
        subClipped:
          sub.scrollWidth > sub.clientWidth ||
          sub.scrollHeight > sub.clientHeight,
        titleBottom: title.bottom,
        valuesTop: values.top,
      };
    }, clock);

    // Wrapped labels ("Brew Temperature") must not stack their lines on top
    // of each other.
    expect(layout.lines).not.toHaveLength(0);
    for (const line of layout.lines) {
      expect(
        line.lineHeight,
        `${line.text} line height`,
      ).toBeGreaterThanOrEqual(line.fontSize);
    }
    expect(layout.clockShown, 'the time is shown').toBe(true);
    expect(layout.subClipped, 'date and time are not cut off').toBe(false);
    expect(
      layout.titleBottom,
      'bean name stays above the values',
    ).toBeLessThanOrEqual(layout.valuesTop);
  });

  test.describe('on Home', () => {
    // Measured at the start, so the compact line knows the size it wraps at.
    test.use({ textSize: '200%' });

    test('the compact brew card keeps its whole line on screen', async ({
      page,
    }) => {
      await page.getByRole('tab', { name: 'Home' }).click();
      // eslint-disable-next-line playwright/no-raw-locators -- the card and its line have no role of their own
      const card = page.locator('dashboard app-brew-card').first();
      // eslint-disable-next-line playwright/no-raw-locators -- the card and its line have no role of their own
      const line = card.locator('app-brew-line');
      await expect(line).toBeVisible();

      const fit = await line.evaluate((element) => ({
        right: element.getBoundingClientRect().right,
        clipped: element.scrollWidth > element.clientWidth + 1,
        viewport: window.innerWidth,
      }));
      expect(fit.clipped, 'the line wraps instead of being cut').toBe(false);
      expect(fit.right, 'the line ends on screen').toBeLessThanOrEqual(
        fit.viewport,
      );
    });
  });
});

test.describe('screen text at 200 % text size', () => {
  /**
   * Sets the root to 200 % and checks that the given size of the text doubles
   * with it and that neither the text nor the page needs horizontal scrolling.
   */
  async function expectTextToGrow(
    page: Page,
    text: Locator,
    name: string,
    size: 'fontSize' | 'lineHeight' = 'fontSize',
  ): Promise<void> {
    const sizesOf = (): Promise<number[]> =>
      text.evaluateAll(
        (elements, property) =>
          elements.map((element) =>
            parseFloat(getComputedStyle(element)[property]),
          ),
        size,
      );
    await expect(text.first()).toBeVisible();
    const before = await sizesOf();
    expect(before, `${name} found`).not.toHaveLength(0);

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const after = await sizesOf();
    after.forEach((value, index) => {
      expect(value, `${name} grows with the text size`).toBeCloseTo(
        before[index]! * 2,
        0,
      );
    });

    const clipped = await text.evaluateAll((elements) =>
      elements
        .filter((element) => element.scrollWidth > element.clientWidth + 1)
        .map((element) => element.textContent?.trim()),
    );
    expect(clipped, `${name} is not cut off`).toEqual([]);
    const width = await page.evaluate(() => ({
      content: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(
      width.content,
      `${name}: no horizontal page scroll`,
    ).toBeLessThanOrEqual(width.viewport);
  }

  test('home without a brew', async ({ page }) => {
    await startWithSkippedFirstRun(page);
    await page.getByRole('tab', { name: 'Home' }).click();
    await expectTextToGrow(
      page,
      // The title keeps the size of the empty state's heading token.
      page.locator('dashboard app-empty-state').locator('p'),
      'empty Home text',
    );
  });

  test('freeze dialog lines', async ({ page }) => {
    await startWithBeans(page);
    await beanAction(page, BEANS.alpha, 'Freeze');
    // Wrapped lines must keep their spacing instead of running into each
    // other.
    await expectTextToGrow(
      page,
      page.locator('app-bean-popover-freeze').locator('ion-label, .ion-label'),
      'freeze dialog text',
      'lineHeight',
    );
  });
});
