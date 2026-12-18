import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { BEANS } from './support/bean-data';
import {
  associatedBrewCards,
  BREW_MILLS,
  brewCardAction,
  startWithBrews,
} from './support/brew-list';
import {
  detailBarButton,
  detailBarEditWord,
  detailDefinition,
  detailTitle,
} from './support/details';
import {
  createMillDataSet,
  millBarAction,
  millDetailPage,
  MILLS,
  startWithMills,
} from './support/mills';
import { tallScreen } from './support/virtual-list';

/**
 * The grinder detail: a page of its own on a phone with the values of the card, the
 * grind size per bean and preparation, whose rows open the brews they sum up, narrowed by a chip
 * that removes the narrowing, and the rows that open the form at their field.
 */

const CLICKS = { kind: 'clicks', step: 1, min: 0, max: 40, rc: false };

/** The hand grinder with clicks; its three brews of Delta Minus at 14, 16 and 16. */
function clicksDataSet() {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const overused = data.BEANS.find((bean) => bean.name === BEANS.overused)!;
  let overusedBrews = 0;
  return {
    ...data,
    MILL: data.MILL.map((mill) =>
      mill === hand ? { ...mill, grind_scale: CLICKS } : mill,
    ),
    BREWS: data.BREWS.map((brew) =>
      brew.mill === hand.config.uuid && brew.bean === overused.config.uuid
        ? { ...brew, grind_size: overusedBrews++ === 0 ? '14' : '16' }
        : brew,
    ),
  };
}

test('a statistics row opens its brews, narrowed by a chip that removes the narrowing', async ({
  page,
}) => {
  const data = clicksDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const handBrews = data.BREWS.filter(
    (brew) => brew.mill === hand.config.uuid,
  ).length;
  await startWithMills(page, data);
  // All its brews at once: a list renders only those near the screen.
  await tallScreen(page);

  await millBarAction(page, MILLS.hand, 'Details');
  await expect(
    millDetailPage(page).getByRole('heading', { level: 2, name: MILLS.hand }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Grind size per bean' }),
  ).toBeVisible();
  const row = page.getByRole('button', {
    name: `${BEANS.overused}, V60, 3 brews, 14 to 16 clicks, mostly 16 clicks, show brews`,
  });
  await expect(row).toBeVisible();
  await expectNoAxeViolations(page);

  await row.click();
  // Content of an Ionic modal is slotted into it, so locators start at the page.
  await expect(
    page.getByRole('dialog', { name: `Brews: ${MILLS.hand}` }),
  ).toBeVisible();
  // The bar of the redesigned pages: Back as a chevron, the title in one line.
  const back = page
    .getByRole('button', { name: 'Back', exact: true })
    .filter({ visible: true })
    .last();
  await expect
    .poll(() =>
      back.evaluate((button) => {
        const host =
          button.closest('ion-button') ??
          (button.getRootNode() as ShadowRoot).host;
        return {
          oneLine: !!host?.closest('ion-toolbar.bq-head'),
          symbol: host?.querySelector('ion-icon')?.getAttribute('name'),
          title: host
            ?.closest('ion-toolbar')
            ?.querySelector('[role="heading"][aria-level="1"]')
            ?.textContent?.trim(),
        };
      }),
    )
    .toEqual({
      oneLine: true,
      symbol: 'beanconqueror-chevron-back',
      title: 'Brews',
    });
  const cards = associatedBrewCards(page);
  const chip = page.getByRole('button', {
    name: `Remove filter: ${MILLS.hand} · ${BEANS.overused} · V60`,
  });
  await expect(chip).toBeVisible();
  await expect(cards).toHaveCount(3);

  await chip.click();
  await expect(chip).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Back' }).filter({ visible: true }).last(),
  ).toBeFocused();
  await expect(cards).toHaveCount(handBrews);
  expect(handBrews).toBeGreaterThan(3);
});

test('the best brews name bean and preparation, also two of the same bean and preparation', async ({
  page,
}) => {
  const data = clicksDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const overused = data.BEANS.find((bean) => bean.name === BEANS.overused)!;
  // Above the 4 of the newer brew of Alpha, so all three are the best.
  await startWithMills(page, {
    ...data,
    BREWS: data.BREWS.map((brew) =>
      brew.mill === hand.config.uuid && brew.bean === overused.config.uuid
        ? { ...brew, rating: 5 }
        : brew,
    ),
  });

  await millBarAction(page, MILLS.hand, 'Details');

  await expect(
    page.getByRole('heading', { level: 2, name: 'Best brews' }),
  ).toBeVisible();
  // What a screen reader says of each; shown as bean and "V60 · date".
  await expect(
    page.getByText(new RegExp(`^${BEANS.overused}, V60, .+, Grind size`)),
  ).toHaveCount(3);
  await expect(page.getByText('Unknown')).toHaveCount(0);
});

test('the rows of scale, speed and timer open the form at their field', async ({
  page,
}) => {
  await startWithMills(page, clicksDataSet());
  await millBarAction(page, MILLS.electric, 'Details');

  await page.getByRole('button', { name: /^Grind timer, On, Edit$/ }).click();
  const form = page.getByRole('dialog', { name: 'Edit grinder' });
  await expect(page.getByRole('switch', { name: 'Grind timer' })).toBeFocused();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(form).toHaveCount(0);

  await page
    .getByRole('button', { name: 'Back', exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await millBarAction(page, MILLS.hand, 'Details');
  await page
    .getByRole('button', { name: /^Grind scale, Clicks 0 to 40, Edit$/ })
    .click();
  await expect(form).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Clicks' })).toBeFocused();
});

test('the bar is the one of every detail: Back, the kind, Edit as a word and "…"', async ({
  page,
}) => {
  await startWithMills(page);
  await millBarAction(page, MILLS.hand, 'Details');
  const detail = millDetailPage(page);

  await expect(detailTitle(page, detail)).toHaveText('Grinder');
  await expect(
    detail.getByRole('heading', { level: 2, name: MILLS.hand }),
  ).toBeVisible();
  const edit = detailBarButton(page, 'Edit', detail);
  await expect(edit).toHaveAccessibleName('Edit grinder');
  // Where the bar has room, the word stands in place of the pencil.
  await expect(detailBarEditWord(detail)).toBeVisible();
  await expect(detailBarButton(page, 'More', detail)).toHaveAccessibleName(
    `More actions for ${MILLS.hand}`,
  );

  await edit.click();
  await expect(
    page.getByRole('dialog', { name: 'Edit grinder' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await detailBarButton(page, 'Back', detail).click();
  await expect(page).toHaveURL(/\/home\/profile\/mills$/);
});

test('opened from the details of a brew, the grinder is a dialog that Back closes', async ({
  page,
}) => {
  await startWithBrews(page);
  await brewCardAction(page, 'favourite', 'Details');
  await detailDefinition(page, 'Grinder').getByRole('button').click();

  const detail = millDetailPage(page);
  await expect(
    detail.getByRole('heading', { level: 2, name: BREW_MILLS.hand }),
  ).toBeVisible();
  await expect(detailTitle(page, detail)).toHaveText('Grinder');
  await expect(detailBarButton(page, 'Edit', detail)).toBeVisible();
  await expectNoAxeViolations(page);

  await detailBarButton(page, 'Back', detail).click();
  await expect(detail).toHaveCount(0);
  await expect(detailTitle(page)).toHaveText('Brew');
});

test.describe('with the largest text on the smallest phone', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('keeps Edit as the pencil and "…" in targets of 44 side by side', async ({
    page,
  }) => {
    await startWithMills(page);
    await millBarAction(page, MILLS.hand, 'Details');
    // The card behind the sliding page has an "Edit" and "…" of its own.
    const detail = millDetailPage(page);
    const edit = detailBarButton(page, 'Edit', detail);
    const more = detailBarButton(page, 'More', detail);
    await expect(more).toBeVisible();
    await expect(detailBarEditWord(detail)).toBeAttached();
    await expect(detailBarEditWord(detail)).toBeHidden();
    await expect(edit).toHaveAccessibleName('Edit grinder');

    const [editBox, moreBox] = [
      (await edit.boundingBox())!,
      (await more.boundingBox())!,
    ];
    for (const box of [editBox, moreBox]) {
      expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
      expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    }
    expect(Math.round(moreBox.x)).toBeGreaterThanOrEqual(
      Math.round(editBox.x + editBox.width),
    );
    expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(320);
  });
});
