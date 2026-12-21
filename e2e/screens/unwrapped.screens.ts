import { expect, test } from '../fixtures';
import {
  openUnwrapped,
  slides,
  startWithUnwrapped,
  unwrapped,
  unwrappedButton,
} from '../support/unwrapped';

/** The screens of Unwrapped, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

test('the recap row on Home and every slide', async ({ page }) => {
  await startWithUnwrapped(page);
  await expect(unwrappedButton(page)).toBeVisible();
  await expect(page).toHaveScreenshot('dashboard.png');

  await openUnwrapped(page);
  const all = slides(page);
  const count = await all.count();
  for (let index = 0; index < count; index++) {
    if (index > 0) {
      await unwrapped(page)
        .getByRole('button', { name: `Go to slide ${index + 1}` })
        .click();
    }
    await expect(all.nth(index)).toHaveClass(/swiper-slide-active/);
    await expect(page).toHaveScreenshot(`slide-${index + 1}.png`);
  }
});
