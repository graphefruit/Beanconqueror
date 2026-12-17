import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  BREW_PREPARATIONS,
  brewCard,
  brewCardAction,
  brewCardHeart,
  BREWS,
  createBrewListDataSet,
  openBrewCard,
  shownBrews,
  startWithBrews,
  storedBrew,
  storedBrews,
} from './support/brew-list';
import { toast } from './support/toast';

// Tall enough that the list renders all brews of the data set.
test.use({ viewport: { width: 390, height: 2000 } });

/**
 * The actions of a brew card in the brew list, with the brews of
 * `createBrewListDataSet`. Repeating, editing, the details and deleting are in
 * brew-journey.spec.ts and brew-list.spec.ts.
 */

test('the heart makes a brew a favourite and takes it back', async ({
  page,
}) => {
  await startWithBrews(page);
  const card = brewCard(page, 'blend');
  await openBrewCard(card);
  const heart = brewCardHeart(card);

  await heart.click();
  await expect(toast(page, 'Favourite added')).toBeVisible();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(true);
  await expect(heart).toHaveAttribute('aria-pressed', 'true');

  await heart.click();
  await expect(toast(page, 'Favourite removed')).toBeVisible();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(false);
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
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
  await expect(brewCard(page, 'favourite').locator('.best')).toBeVisible();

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
  await expect.poll(async () => (await shownBrews(page)).length).toBe(6);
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

test('a half rating on the five-star scale shows one star and the number', async ({
  page,
}) => {
  const data = createBrewListDataSet();
  Object.assign(data.SETTINGS[0], { brew_rating_steps: 0.5 });
  data.BREWS.find((brew) => brew.config.uuid === BREWS.favourite)!.rating = 4.5;
  await startWithBrews(page, data);

  // No stars over 5 and no half star drawn: "★ 4.5", in the head of
  // the card, said with its scale.
  const card = brewCard(page, 'favourite');
  await expect(card.getByText(/^★\s4\.5$/)).toBeVisible();
  await expect(card.getByText('Rating 4.5 of 5')).toBeAttached();
});

test('choosing the preparation method of a new brew shows when each was last used', async ({
  page,
}) => {
  await startWithBrews(page);
  // A long press on "+", a quiet shortcut (V5 T4).
  // A handle: once the sheet opens, the "+" behind it is no longer visible.
  const add = await page
    .getByRole('button', { name: 'New brew' })
    .filter({ visible: true })
    .elementHandle();
  await add!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await add!.dispatchEvent('touchend');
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
