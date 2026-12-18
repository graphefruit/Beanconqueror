import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { BEANS } from './support/bean-data';
import { associatedBrewCards } from './support/brew-list';
import {
  createMillDataSet,
  millBarAction,
  MILLS,
  startWithMills,
} from './support/mills';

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

  await millBarAction(page, MILLS.hand, 'Details');
  await expect(
    page.getByRole('heading', { level: 1, name: MILLS.hand }),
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

test('the head shows Back and Edit as outlines at 24 with a stroke of 1.75 and "…" as filled dots (V5 T10)', async ({
  page,
}) => {
  await startWithMills(page);
  await millBarAction(page, MILLS.hand, 'Details');
  const [back, edit, more] = [
    'Back',
    'Edit',
    `More actions for ${MILLS.hand}`,
  ].map((name) =>
    page
      .getByRole('button', { name, exact: true })
      .filter({ visible: true })
      .last(),
  );
  await expect(edit).toBeVisible();

  // The icons are drawn in shadow roots, once loaded. The button found by
  // role can be the native one in the shadow root of its host, which gets
  // the icon through a slot.
  const drawn = (symbol: typeof edit) =>
    symbol.evaluate((button) => {
      const icon =
        button.shadowRoot?.querySelector('ion-icon') ??
        button.querySelector('ion-icon') ??
        (button.getRootNode() as ShadowRoot).host?.querySelector('ion-icon');
      const shape = icon?.shadowRoot?.querySelector('path, circle');
      return shape
        ? {
            size: Math.round(icon!.getBoundingClientRect().width),
            // 37 on the grid of 512 is 1.75 at 24.
            stroke: getComputedStyle(shape).strokeWidth,
            filled: getComputedStyle(shape).fill !== 'none',
            shape: shape.localName,
          }
        : undefined;
    });
  for (const symbol of [back, edit]) {
    await expect
      .poll(() => drawn(symbol))
      .toMatchObject({ size: 24, stroke: '37px', filled: false });
  }
  // The dots are filled as in the frame (V5 shared PATH.dots).
  await expect
    .poll(() => drawn(more))
    .toMatchObject({ size: 24, filled: true, shape: 'circle' });
});

test.describe('with the largest text on the smallest phone', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('keeps Edit and "…" in targets of 44 side by side (V5 T10)', async ({
    page,
  }) => {
    await startWithMills(page);
    await millBarAction(page, MILLS.hand, 'Details');
    // Until the page has slid in, the last visible "Edit" is the one of the card.
    await expect(
      page.getByRole('button', {
        name: `More actions for ${MILLS.hand}`,
        exact: true,
      }),
    ).toBeVisible();
    const boxes = await Promise.all(
      ['Edit', `More actions for ${MILLS.hand}`].map(async (name) => {
        const button = page
          .getByRole('button', { name, exact: true })
          .filter({ visible: true })
          .last();
        await expect(button).toBeVisible();
        return (await button.boundingBox())!;
      }),
    );

    for (const box of boxes) {
      expect(Math.round(box.width)).toBe(44);
      expect(Math.round(box.height)).toBe(44);
    }
    // Ionic's 3rem doubled the targets at 200 %, the symbols stood 96 apart.
    expect(Math.round(boxes[1].x - boxes[0].x)).toBe(44);
  });
});
