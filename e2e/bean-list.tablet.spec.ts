import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { BEANS } from './support/bean-data';
import {
  beanCardHead,
  beanField,
  beanList,
  dialogsClosed,
  searchBeans,
  showBeanSegment,
  startWithBeans,
  storedBean,
} from './support/beans';
import { brewCards, openCardSheet, startWithBrews } from './support/brew-list';
import { detailBarButton, details, detailTitle } from './support/details';
import { answerDiscardQuestion, discardQuestion } from './support/discard';
import { measureLayout } from './support/layout';
import { mainNavItem } from './support/navigation';

/**
 * The beans on a tablet: list and bean side by side when it lies across, a card chooses what the
 * right column shows, which edits and adds there; upright as on a phone.
 */

/** The right column, named by the bean it shows or by the title of its form. */
function pane(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

function isAcross(page: Page): boolean {
  const viewport = page.viewportSize();
  return !!viewport && viewport.width > viewport.height;
}

test.describe('across', () => {
  test.beforeEach(async ({ page }) => {
    await startWithBeans(page);
    test.skip(!isAcross(page), 'Upright, the list is as on a phone');
    // The first of the list is chosen at first.
    await expect(pane(page, BEANS.alpha)).toBeVisible();
  });

  test('a card chooses the bean of the right column, and a second tap opens it', async ({
    page,
  }) => {
    const head = beanCardHead(page, BEANS.blend);
    await expect(beanCardHead(page, BEANS.alpha)).toHaveAttribute(
      'aria-current',
      'true',
    );
    await head.scrollIntoViewIfNeeded();
    const scrolled = () =>
      beanList(page).evaluate(
        (list) =>
          list.closest('ion-content')!.getBoundingClientRect().top -
          list.getBoundingClientRect().top,
      );
    const before = await scrolled();
    await head.click();

    const bean = pane(page, BEANS.blend);
    await expect(bean).toBeVisible();
    await expect(head).toHaveAttribute('aria-current', 'true');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(await scrolled()).toBeCloseTo(before, 0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Below the title of the list: the bar, the name and the groups a level each.
    await expect(
      bean.getByRole('heading', { name: 'Bean', exact: true }),
    ).toHaveAttribute('aria-level', '2');
    await expect(
      bean.getByRole('heading', { level: 3, name: BEANS.blend }),
    ).toBeVisible();
    await expect(
      bean.getByRole('heading', { level: 4, name: 'Roast', exact: true }),
    ).toBeVisible();
    await expect(
      bean.getByRole('button', { name: 'Brew', exact: true }),
    ).toBeVisible();
    await expect(bean.getByRole('button', { name: 'Back' })).toHaveCount(0);

    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'false');
  });

  test('the cards of the column are as wide as in any pane, in the middle of it, and nothing scrolls sideways', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    const column = async (name: string) => {
      const { x, width } = (await pane(page, name).boundingBox())!;
      return { from: x, to: x + width };
    };
    /** From the edges of the column to the first card in it. */
    const edges = async (name: string, card: Locator) => {
      const { from, to } = await column(name);
      const { x, width } = (await card.boundingBox())!;
      return [x - from, to - x - width, width];
    };
    const roast = pane(page, BEANS.alpha).getByRole('region', {
      name: 'Roast',
      exact: true,
    });
    const [before, after, width] = await edges(BEANS.alpha, roast);
    expect(width).toBe(600);
    expect(before).toBeCloseTo(after, 0);

    await pane(page, BEANS.alpha)
      .getByRole('button', { name: 'Edit bean' })
      .click();
    const field = pane(page, 'Edit bean').getByRole('textbox').first();
    await expect(field).toBeVisible();
    const [fieldBefore, fieldAfter] = await edges('Edit bean', field);
    expect(fieldBefore).toBeGreaterThan(before);
    expect(fieldAfter).toBeGreaterThan(after);
    expect((await measureLayout(page)).overflowing).toEqual([]);
  });

  test('a bean is edited in the column, and × leads back to it', async ({
    page,
  }) => {
    await pane(page, BEANS.alpha)
      .getByRole('button', { name: 'Edit bean' })
      .click();
    const form = pane(page, 'Edit bean');
    await expect(form).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await beanField(page, /^Name/).fill('Alpha Neu');
    await form.getByRole('button', { name: 'Save' }).click();

    const edited = pane(page, 'Alpha Neu');
    await expect(edited).toBeVisible();
    await expect(
      edited.getByRole('button', { name: 'Edit bean' }),
    ).toBeFocused();
    expect((await storedBean(page, 'Alpha Neu')).name).toBe('Alpha Neu');

    await edited.getByRole('button', { name: 'Edit bean' }).click();
    await form.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(edited).toBeVisible();
  });

  test('a new bean is added in the column and shown there', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Add bean' }).click();
    const form = pane(page, 'Add bean');
    await expect(form).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await beanField(page, /^Name/).fill('Omega Neu');
    await form.getByRole('button', { name: 'Save' }).click();

    await expect(pane(page, 'Omega Neu')).toBeVisible();
    await expect(beanCardHead(page, 'Omega Neu')).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  test('changes are asked about before another bean takes their place, not while searching', async ({
    page,
  }) => {
    await pane(page, BEANS.alpha)
      .getByRole('button', { name: 'Edit bean' })
      .click();
    const name = beanField(page, /^Name/);
    await name.fill('Alpha Neu');

    await searchBeans(page, 'Gamma');
    await expect(beanCardHead(page, BEANS.alpha)).toHaveCount(0);
    await expect(name).toHaveValue('Alpha Neu');
    await showBeanSegment(page, 'Available');
    await expect(name).toHaveValue('Alpha Neu');

    await beanCardHead(page, BEANS.blend).click();
    await answerDiscardQuestion(page, 'Keep editing');
    await expect(name).toHaveValue('Alpha Neu');

    // Another tab and Android back ask as well.
    await mainNavItem(page, 'Brews').click();
    await answerDiscardQuestion(page, 'Keep editing');
    await expect(name).toHaveValue('Alpha Neu');
    await pressHardwareBack(page);
    await answerDiscardQuestion(page, 'Discard');
    await expect(pane(page, BEANS.alpha)).toBeVisible();
    await expect(discardQuestion(page)).toHaveCount(0);
    expect((await storedBean(page, BEANS.alpha)).name).toBe(BEANS.alpha);
  });

  test('once the bean is archived the next one follows, its sheet has no details and no editing', async ({
    page,
  }) => {
    const bean = pane(page, BEANS.alpha);
    await bean
      .getByRole('button', { name: `More actions for ${BEANS.alpha}` })
      .click();
    await expect(
      page.getByRole('menuitem', { name: 'Brew', exact: true }),
    ).toBeVisible();
    for (const name of ['Details', 'Edit']) {
      await expect(
        page.getByRole('menuitem', { name, exact: true }),
      ).toHaveCount(0);
    }
    await page.getByRole('menuitem', { name: 'Archive' }).click();
    await page
      .getByRole('button', { name: 'Archive', exact: true })
      .filter({ visible: true })
      .last()
      .click();
    await dialogsClosed(page);

    await expect(bean).toHaveCount(0);
    await expect(beanCardHead(page, BEANS.alpha)).toHaveCount(0);
    // By name: Alpha, Äthiopien, Delta, …
    await expect(beanCardHead(page, BEANS.ethiopia)).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(pane(page, BEANS.ethiopia)).toBeVisible();
  });

  test('a form stays while the tablet is turned upright and back', async ({
    page,
  }) => {
    const across = page.viewportSize()!;
    await pane(page, BEANS.alpha)
      .getByRole('button', { name: 'Edit bean' })
      .click();
    const name = beanField(page, /^Name/);
    await name.fill('Alpha Neu');

    await page.setViewportSize({
      width: across.height,
      height: across.width,
    });
    await expect(beanList(page)).toHaveCount(0);
    await expect(name).toHaveValue('Alpha Neu');
    await page.setViewportSize(across);
    await expect(beanList(page)).toBeVisible();
    await expect(name).toHaveValue('Alpha Neu');
  });
});

test('from a brew the bean still opens over everything', async ({ page }) => {
  await startWithBrews(page);
  await openCardSheet(brewCards(page).first());
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click();
  await details(page)
    .getByRole('button', { name: /^Bean Type,/ })
    .click();

  await expect(detailTitle(page)).toHaveText('Bean');
  await expect(detailBarButton(page, 'Back')).toBeVisible();
});

test('upright, a card opens as on a phone', async ({ page }) => {
  await startWithBeans(page);
  test.skip(isAcross(page), 'Across, list and bean stand side by side');
  const head = beanCardHead(page, BEANS.alpha);
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('region')).toHaveCount(0);
});
