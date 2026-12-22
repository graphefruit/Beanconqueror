import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  beanCard,
  beanCardHead,
  showBeanSegment,
  startWithBeans,
} from '../support/beans';
import { waitForAnimations } from '../support/layout';
import { conceptFile, openFrame } from './measure';

/** The open card of a frozen bag with its portions, beside the frame "Packung offen" of the concept. */

/** The caption of the frame: the bag opened, at 390 and at 320 / 200 %. */
const CAPTION = 'Packung offen';

async function frame(page: Page, testInfo: TestInfo): Promise<void> {
  const width = page.viewportSize()!.width;
  // The concept draws the open bag at 390 / 100 % and 320 / 200 % only.
  if (width !== 390 && width !== 320) {
    return;
  }
  const { framePage } = await openFrame(page, 'bean-bag-open');
  const drawn = framePage
    .locator('figure.fr5')
    .filter({ has: framePage.locator('figcaption', { hasText: CAPTION }) })
    .nth(width === 390 ? 0 : 1)
    .locator('.ph5');
  await drawn.scrollIntoViewIfNeeded();
  await drawn.screenshot({
    path: conceptFile(`frozen-bag/${testInfo.project.name}-frame.png`),
  });
  await framePage.close();
}

test('open card of a frozen bag against the concept frame', async ({
  page,
}, testInfo) => {
  await startWithBeans(page, {
    // Follows the browser's colour scheme, which each project sets.
    settings: { theme_mode: 'DEVICE' },
  });
  await showBeanSegment(page, 'Frozen');
  const head = beanCardHead(page, BEANS.portion);
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  const card = beanCard(page, BEANS.portion).first();
  // Unlike the frame, each portion has "Brew" after its row.
  await expect(card.getByRole('list').getByRole('button')).toHaveCount(6);
  await waitForAnimations(page);

  const name = `frozen-bag/${testInfo.project.name}`;
  await card.screenshot({ path: conceptFile(`${name}-card.png`) });
  await page.screenshot({ path: conceptFile(`${name}-page.png`) });
  await frame(page, testInfo);
});
