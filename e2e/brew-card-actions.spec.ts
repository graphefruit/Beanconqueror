import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  BREW_PREPARATIONS,
  brewCard,
  brewCardAction,
  BREWS,
  createBrewListDataSet,
  startWithBrews,
  storedBrew,
  storedBrews,
} from './support/brew-list';
import { toast } from './support/toast';

/**
 * The actions of the menu of a brew card in the brew list, with the brews of
 * `createBrewListDataSet`. Repeating, editing, the details and deleting are in
 * brew-journey.spec.ts and brew-list.spec.ts.
 */

test('a brew becomes a favourite and stops being one', async ({ page }) => {
  await startWithBrews(page);
  const card = brewCard(page, 'blend');

  await brewCardAction(page, 'blend', 'Favourite');
  await expect(toast(page, 'Favourite added')).toBeVisible();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(true);
  await expect(card.locator('ion-card.favourite-brew').first()).toBeVisible();

  await brewCardAction(page, 'blend', 'Favourite');
  await expect(toast(page, 'Favourite removed')).toBeVisible();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(false);
  await expect(card.locator('ion-card.favourite-brew')).toHaveCount(0);
});

test('a bean has one best brew: marking another takes the mark from the first', async ({
  page,
}) => {
  await startWithBrews(page);
  const bestOf = async () =>
    Object.fromEntries(
      (await storedBrews(page)).map((brew) => [
        brew.config.uuid,
        brew.best_brew,
      ]),
    );

  // "Alpha Filter": its best brew so far is the archived one.
  await brewCardAction(page, 'favourite', 'Best brew');
  await expect.poll(async () => (await bestOf())[BREWS.favourite]).toBe(true);
  const marked = await bestOf();
  expect(marked[BREWS.archivedMill]).toBe(false);
  // The best brew of another bean keeps its mark.
  expect(marked[BREWS.best]).toBe(true);
  await expect(
    brewCard(page, 'favourite').locator('ion-card.best-brew').first(),
  ).toBeVisible();

  await brewCardAction(page, 'favourite', 'Best brew');
  await expect.poll(async () => (await bestOf())[BREWS.favourite]).toBe(false);
  // Taking the mark away gives it back to no other brew.
  expect((await bestOf())[BREWS.archivedMill]).toBe(false);
});

test('a fast repeat stores a copy of the brew as the newest one', async ({
  page,
}) => {
  await startWithBrews(page);
  const blend = (await storedBrew(page, 'blend'))!;
  const known = new Set(Object.values(BREWS) as string[]);

  await brewCardAction(page, 'blend', 'Fast brew repeat');
  await expect(toast(page, 'Brew repeated successfully')).toBeVisible();
  await expect.poll(async () => (await storedBrews(page)).length).toBe(9);
  const copy = (await storedBrews(page)).find(
    (brew) => !known.has(brew.config.uuid),
  )!;
  expect({
    bean: copy.bean,
    mill: copy.mill,
    method_of_preparation: copy.method_of_preparation,
    grind_weight: copy.grind_weight,
    rating: copy.rating,
  }).toEqual({
    bean: blend.bean,
    mill: blend.mill,
    method_of_preparation: blend.method_of_preparation,
    grind_weight: blend.grind_weight,
    // The rating is copied too.
    rating: blend.rating,
  });
  expect(copy.config.unix_timestamp).toBeGreaterThan(
    blend.config.unix_timestamp,
  );
  await expect(
    page.getByRole('tab', { name: 'Current, 6 in total' }),
  ).toBeVisible();
});

test('the rating sheet saves the rating and the note', async ({ page }) => {
  await startWithBrews(page);
  await brewCardAction(page, 'blend', 'Rating');
  const slider = page.getByRole('slider', { name: 'Rating' });
  await expect(slider).toBeVisible();
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('textbox', { name: 'Notes' }).fill('Too bitter');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await dialogsClosed(page);

  await expect
    .poll(async () => {
      const brew = await storedBrew(page, 'blend');
      return { rating: brew?.rating, note: brew?.note };
    })
    .toEqual({ rating: 4, note: 'Too bitter' });
});

test('a half rating on the five-star scale shows half a star, not half a bean', async ({
  page,
}) => {
  const data = createBrewListDataSet();
  Object.assign(data.SETTINGS[0], { brew_rating_steps: 0.5 });
  data.BREWS.find((brew) => brew.config.uuid === BREWS.favourite)!.rating = 4.5;
  await startWithBrews(page, data);

  // The stars are drawn by CSS masks; the one half star must use the star icon,
  // filled on the side of the full stars: the left, and the right when read right to left.
  const halfStars = () =>
    brewCard(page, 'favourite')
      .first()
      .evaluate((card) => {
        const fullStar = card.querySelector('ngx-stars .star-full');
        const full = fullStar ? getComputedStyle(fullStar).backgroundColor : '';
        return Array.from(
          card.querySelectorAll('ngx-stars .star-half'),
          (star) => {
            const style = getComputedStyle(star);
            const colors = style.backgroundImage.match(/rgba?\([^)]*\)/g) ?? [];
            return {
              mask: style.maskImage || style.webkitMaskImage,
              fullSide:
                colors.length === 2
                  ? ['left', 'right'][colors.indexOf(full)]
                  : colors.join(),
            };
          },
        );
      });

  await expect
    .poll(halfStars)
    .toEqual([
      { mask: expect.stringContaining('brew-rating'), fullSide: 'left' },
    ]);

  await page.evaluate(() => (document.documentElement.dir = 'rtl'));
  await expect
    .poll(halfStars)
    .toEqual([
      { mask: expect.stringContaining('brew-rating'), fullSide: 'right' },
    ]);
});

test('choosing the preparation method of a new brew shows when each was last used', async ({
  page,
}) => {
  await startWithBrews(page);
  await page
    .locator('brew')
    .getByRole('button', { name: 'Use last brew as preset' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Use last brew as preset', level: 1 }),
  ).toBeVisible();
  const entries = page.locator('ion-modal ion-item[detail="true"]');
  // Archived methods are left out.
  await expect(entries).toHaveCount(2);
  await expect(
    entries.filter({ hasText: BREW_PREPARATIONS.espresso }),
  ).toContainText('Last used: 27.02.2026');
  await expect(
    entries.filter({ hasText: BREW_PREPARATIONS.v60 }),
  ).toContainText('Last used: 28.02.2026');
});
