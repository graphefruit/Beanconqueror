import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { settle } from './support/axe';
import { BEAN_TEST_NOW } from './support/beans';
import { createMillDataSet, MILLS } from './support/mills';
import { seedDatabase } from './support/seed';

/**
 * The photo row of the forms on the smallest phone at 200 % text size, in German and in Persian
 * (layout projects in playwright.config.ts): with many photos it wraps instead of scrolling
 * sideways, nothing overlaps, the photo opened in full keeps its buttons on the screen, and the
 * toast after deleting one keeps its message readable. The screens are found without their
 * texts, which differ per language.
 */

// Apple's minimum; WCAG 2.5.5 asks the same.
const MIN_TARGET = 44;

const PHOTO_COUNT = 5;

/** Opens the form of a grinder with so many photos: its card on the grinder page, then Edit. */
async function openFormWithPhotos(
  page: Page,
  baseURL: string | undefined,
  appLanguage: string,
  count = PHOTO_COUNT,
) {
  const data = createMillDataSet();
  data.SETTINGS[0].language = appLanguage;
  const mill = data.MILL.find((entry) => entry.name === MILLS.electric)!;
  // Each photo its own address: the row tells photos apart by it.
  mill.attachments = Array.from(
    { length: count },
    (_, index) =>
      `${baseURL}/assets/img/water-presets/empirical-water-spring.png?${index}`,
  );
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  // eslint-disable-next-line playwright/no-raw-locators -- the language is the one stored above
  await expect(page.locator('html')).toHaveAttribute(
    'lang',
    appLanguage.replace('_', '-'),
  );
  /* eslint-disable playwright/no-raw-locators -- the way there by places, not by texts */
  await page.locator('ion-tab-button[tab=profile]').click();
  await page.locator('app-profile [data-row="/home/profile/mills"]').click();
  const card = page.locator(`app-mill-card[data-mill="${mill.config.uuid}"]`);
  await card.getByRole('button').first().click();
  const edit = card.locator('app-card-actions button.pill').first();
  const modal = page.locator('ion-modal');
  const row = modal.locator('photo-add [role="group"]');
  /* eslint-enable playwright/no-raw-locators */
  // Retried: at 200 % text in WebKit a click while the card still opens
  // can miss Edit; clicked again only while no form is open.
  await expect(async () => {
    if ((await modal.count()) === 0) {
      await edit.click();
    }
    await expect(row.getByRole('button')).toHaveCount(count + 1, {
      timeout: 3000,
    });
  }).toPass({ timeout: 20_000 });
  // Measured once the form has come in.
  await settle(page);
  return row;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

async function boxes(buttons: Locator): Promise<Box[]> {
  return buttons.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
}

const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('the photo row wraps, keeps every photo and the add tile on the screen and overlaps nothing', async ({
  page,
  baseURL,
  appLanguage,
}) => {
  const row = await openFormWithPhotos(page, baseURL, appLanguage);

  const { scrollWidth, clientWidth } = await row.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

  const viewport = page.viewportSize()!;
  const placed = await boxes(row.getByRole('button'));
  for (const box of placed) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(viewport.width);
    expect(box.right - box.left).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(MIN_TARGET);
  }
  const overlapping = placed.flatMap((a, i) =>
    placed.slice(i + 1).filter((b) => overlap(a, b)),
  );
  expect(overlapping).toEqual([]);
  // Five photos and the tile do not fit in one line at 320 px.
  expect(new Set(placed.map((box) => box.top)).size).toBeGreaterThan(1);
});

test('without a photo the key to add one takes the row above the field, and both stay whole', async ({
  page,
  baseURL,
  appLanguage,
}) => {
  const row = await openFormWithPhotos(page, baseURL, appLanguage, 0);
  const key = row.getByRole('button');
  /* eslint-disable playwright/no-raw-locators -- layout checks measure without the texts */
  const field = page.locator('#mill-form-model');
  const section = page.locator('app-mill-form .bq-form-section').first();
  /* eslint-enable playwright/no-raw-locators */

  const [keyBox] = await boxes(key);
  const [fieldBox] = await boxes(field);
  const [card] = await boxes(section);
  expect(keyBox.bottom).toBeLessThan(fieldBox.top);
  expect(keyBox.left).toBeCloseTo(fieldBox.left, 0);
  expect(keyBox.right).toBeCloseTo(fieldBox.right, 0);
  for (const [box, part] of [
    [keyBox, key],
    [fieldBox, field],
  ] as const) {
    expect(box.left).toBeGreaterThan(card.left);
    expect(box.right).toBeLessThan(card.right);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(MIN_TARGET);
    const { scrollWidth, clientWidth } = await part.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  }
});

test('a photo opened in full keeps its buttons on the screen', async ({
  page,
  baseURL,
  appLanguage,
}) => {
  const row = await openFormWithPhotos(page, baseURL, appLanguage);

  await row.getByRole('button').nth(1).click();
  // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure the dialog without a role
  const actions = page.locator('photo-popover ion-footer ion-button');
  await expect(actions).toHaveCount(2);
  // Retried: the dialog slides in.
  await expect(actions.first()).toBeInViewport({ ratio: 1 });
  await expect(actions.last()).toBeInViewport({ ratio: 1 });

  const placed = await boxes(actions);
  for (const box of placed) {
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(MIN_TARGET);
  }
  expect(overlap(placed[0], placed[1])).toBe(false);
  // They do not fit side by side: one above the other, alike.
  expect(placed[1].top).toBeGreaterThanOrEqual(placed[0].bottom);
  expect(placed[1].left).toBeCloseTo(placed[0].left, 0);
  expect(placed[1].right).toBeCloseTo(placed[0].right, 0);
});

test('the undo toast after deleting a photo keeps its message readable', async ({
  page,
  baseURL,
  appLanguage,
}) => {
  const row = await openFormWithPhotos(page, baseURL, appLanguage);

  await row.getByRole('button').nth(1).click();
  /* eslint-disable playwright/no-raw-locators -- layout checks measure the overlays without their texts */
  await page.locator('photo-popover ion-footer ion-button').last().click();
  const toast = page.locator('ion-toast');
  // Ionic first shows a hidden copy of the message and swaps in the read one
  // a moment later; only the read one counts.
  const message = toast.locator('[part="message"]:not([aria-hidden])');
  /* eslint-enable playwright/no-raw-locators */
  await expect(message).toBeVisible();

  // Measured from the toast in one go and retried: the swap can replace the
  // message between finding and measuring it.
  await expect(async () => {
    const sizes = await toast.evaluate((host) => {
      const wrapper = host.shadowRoot?.querySelector('[part="wrapper"]');
      const text = wrapper?.querySelector(
        '[part="message"]:not([aria-hidden])',
      );
      return wrapper && text
        ? {
            width: text.getBoundingClientRect().width,
            toastWidth: wrapper.getBoundingClientRect().width,
            scrollWidth: text.scrollWidth,
            clientWidth: text.clientWidth,
          }
        : null;
    });
    expect(sizes).not.toBeNull();
    expect(sizes!.scrollWidth).toBeLessThanOrEqual(sizes!.clientWidth);
    // Not squeezed beside the buttons to a few letters.
    expect(sizes!.width).toBeGreaterThan(sizes!.toastWidth / 2);
  }).toPass();
  await expect(toast.getByRole('button')).toBeInViewport({ ratio: 1 });
});
