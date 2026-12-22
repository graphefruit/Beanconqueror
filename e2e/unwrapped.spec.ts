import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { readStoredValue } from './support/stored-values';
import { startsWith, text } from './support/texts';
import { toastButton } from './support/toast';
import {
  createUnwrappedDataSet,
  hideRecapButton,
  openUnwrapped,
  slides,
  slideTexts,
  startWithUnwrapped,
  unwrapped,
  unwrappedButton,
} from './support/unwrapped';

/**
 * Unwrapped as it is: the texts of every slide for the data in `support/unwrapped.ts` (2026, the
 * clock in December), closing it with the keyboard, hiding its row on Home and what a screen
 * reader hears. Kept as the app
 * shows it today, including what may look odd: beans count by their buying date, not by their
 * brews, the summary calls them "explored", and the peak hour is in the zone of the device.
 */

/** The hour of the day of most brews in the browser's zone: 13:00 in Berlin, 12:00 in UTC. */
async function peakHour(page: Page): Promise<number> {
  return page.evaluate(() => new Date('2026-01-15T12:00:00Z').getHours());
}

test('every slide shows the numbers of the year', async ({ page }) => {
  await startWithUnwrapped(page);
  await openUnwrapped(page);
  const hour = await peakHour(page);

  const texts = [];
  for (const slide of await slides(page).all()) {
    texts.push(await slideTexts(slide));
  }
  expect(texts).toEqual([
    ['Your Year in Coffee', "Let's see what you brewed in 2026"],
    [
      'The Numbers',
      '4',
      'Beans Tracked',
      '7',
      'Total Brews',
      '1,000 g',
      'Total Weight',
      '66.50 €',
      'Total Spent',
    ],
    [
      'Insights',
      // 8 mg per gram ground, 125 g.
      '1,000 mg',
      'Caffeine Intake',
      // Of the beans' own ratings; the frozen bag and Brazil have none.
      '3.5',
      'Average Rating',
      // Of the brews' ratings.
      'Brazil Santos',
      'Roastery South',
      '4.0',
      'Highest Rated Bean',
      // The frozen portions together: 30 € for 250 g.
      'Kenya Peaberry',
      '120.00 €/kg',
      'Most Expensive Bean',
      // 7 brews on 6 days.
      '1.2',
      'Avg Brews/Day',
      '10.03',
      'Busiest Day (2)',
      `${hour}:00`,
      'Peak Hour',
    ],
    ['Coffee Journey', 'Kenya', '2', 'Colombia', '1', 'Brazil', '1'],
    ['Top Roasters', 'Roastery North', '3', 'Roastery South', '1'],
    ['Top Preparations', 'V60', '5', 'AeroPress', '2'],
    ['Top Varieties', 'SL28', '2', 'SL34', '1', 'Caturra', '1'],
    ['Top Processing', 'Washed', '3', 'Natural', '1', 'Anaerobic', '1'],
    ['Top Grinders', 'Hand grinder', '4', 'Electric', '3'],
    [
      "That's a Wrap!",
      'Beans explored',
      '4',
      'Countries',
      '3',
      'Roasters',
      '2',
      'Close',
    ],
  ]);
});

test('the slides go one by one with the dots below them', async ({ page }) => {
  await startWithUnwrapped(page);
  await openUnwrapped(page);
  const all = slides(page);
  const count = await all.count();
  for (let index = 1; index < count; index++) {
    await unwrapped(page)
      .getByRole('button', { name: `Go to slide ${index + 1}` })
      .click();
    await expect(all.nth(index)).toHaveClass(/swiper-slide-active/);
    await expect(all.nth(index).getByRole('heading')).toBeInViewport();
  }
  await all.last().getByRole('button', { name: 'Close', exact: true }).click();
  await expect(unwrapped(page)).toHaveCount(0);
});

for (const key of ['Enter', ' '] as const) {
  test(`the close button closes Unwrapped with ${key === ' ' ? 'Space' : key}`, async ({
    page,
  }) => {
    await startWithUnwrapped(page);
    await unwrappedButton(page).press('Enter');
    await expect(slides(page).first().getByRole('heading')).toBeVisible();
    // The close button comes first.
    await page.keyboard.press('Tab');
    await expect(
      unwrapped(page)
        .getByRole('button', { name: 'Close', exact: true })
        .first(),
    ).toBeFocused();
    await page.keyboard.press(key);
    await expect(unwrapped(page)).toHaveCount(0);
    // Opened once, the recap leaves Home until the next December.
    await expect(unwrappedButton(page)).toHaveCount(0);
  });
}

test('Escape closes Unwrapped', async ({ page }) => {
  await startWithUnwrapped(page);
  await openUnwrapped(page);
  await page.keyboard.press('Escape');
  await expect(unwrapped(page)).toHaveCount(0);
  await expect(unwrappedButton(page)).toHaveCount(0);
});

test('the recap row hides until the next December, and the message brings it back', async ({
  page,
}) => {
  await startWithUnwrapped(page);
  await expect(unwrappedButton(page)).toBeVisible();

  await hideRecapButton(page).click();
  await expect(unwrappedButton(page)).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          await readStoredValue<{ statistics?: { recap_hidden?: number } }[]>(
            page,
            'SETTINGS',
          )
        )?.[0]?.statistics?.recap_hidden,
    )
    .toBe(2026);

  await toastButton(page, 'Recap hidden', 'Undo').click();
  await expect(unwrappedButton(page)).toBeVisible();
});

test('a screen reader hears each value with its name and the dots in German', async ({
  page,
}) => {
  const data = createUnwrappedDataSet();
  data.SETTINGS[0].language = 'de';
  await startWithUnwrapped(page, data);
  await page
    .getByRole('button', {
      name: startsWith(text('de', 'UNWRAPPED.BUTTON.TITLE')),
    })
    .click();
  await expect(slides(page).first().getByRole('heading')).toBeVisible();

  await unwrapped(page)
    .getByRole('button', { name: 'Gehe zu Folie 2' })
    .click();
  // The numbers keep the English format in every language, as on the screen.
  await expect(slides(page).nth(1)).toMatchAriaSnapshot(`
    - group "2 / 10":
      - heading "${text('de', 'UNWRAPPED.NUMBERS.TITLE')}" [level=2]
      - text: "${text('de', 'UNWRAPPED.NUMBERS.BEANS')}: 4 ${text('de', 'UNWRAPPED.NUMBERS.BREWS')}: 7 ${text('de', 'UNWRAPPED.NUMBERS.WEIGHT')}: 1,000 g ${text('de', 'UNWRAPPED.NUMBERS.COST')}: 66.50 €"
  `);
});

test.describe('on the smallest phone at 200 % text size', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('the recap row keeps every word of its German title whole', async ({
    page,
  }) => {
    const data = createUnwrappedDataSet();
    data.SETTINGS[0].language = 'de';
    await startWithUnwrapped(page, data);
    const title = text('de', 'UNWRAPPED.BUTTON.TITLE');
    const button = page.getByRole('button', { name: startsWith(title) });
    await expect(button).toBeVisible();

    // A word that does not fit is broken without a hyphen: its letters then lie on two lines.
    const split = await button.evaluate((element) => {
      const node = document
        .createTreeWalker(element, NodeFilter.SHOW_TEXT, (candidate) =>
          candidate.textContent?.trim()
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP,
        )
        .nextNode();
      const content = node?.textContent ?? '';
      const words: string[] = [];
      for (const match of content.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node as Node, match.index);
        range.setEnd(node as Node, match.index + match[0].length);
        const tops = new Set(
          [...range.getClientRects()].map((rect) => Math.round(rect.top)),
        );
        if (tops.size > 1) {
          words.push(match[0]);
        }
      }
      return { content, words };
    });
    expect(split.content.trim()).toBe(title);
    expect(split.words, 'words broken across lines').toEqual([]);
  });
});
