import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';

test('the chosen app language is announced to assistive technology', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await openFromProfile(page, 'General');
  // Opened by keyboard, as screen reader users do.
  await page.getByRole('button', { name: /^Language Settings/ }).press('Enter');
  await page.getByRole('radio', { name: 'German' }).click();
  await page.getByRole('button', { name: 'Choose' }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByText('Spracheinstellung')).toBeVisible();

  // Names for screen readers are translated too, the back button's included.
  // It takes its name when its page opens.
  await page
    .locator('app-settings-group-page:not(.ion-page-hidden) ion-back-button')
    .click();
  await page
    .locator('app-profile')
    .getByRole('link', { name: /^Allgemein/ })
    .click();
  await expect(
    page
      .locator('app-settings-group-page:not(.ion-page-hidden)')
      .getByRole('button', { name: 'Zurück', exact: true }),
  ).toBeVisible();
});

test('a text not yet translated shows in English, not empty', async ({
  page,
}) => {
  // Lokalise writes a text not yet translated as an empty string. The Italian
  // file is changed here, so the case holds whatever Lokalise delivers next.
  await page.route('**/assets/i18n/it.json', async (route) => {
    const response = await route.fetch();
    const texts = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: { ...texts, PAGE_SETTINGS_LANGUAGE: '' },
    });
  });
  await startWithSkippedFirstRun(page);

  await openFromProfile(page, 'General');
  await page.getByRole('button', { name: /^Language Settings/ }).press('Enter');
  await page.getByRole('radio', { name: 'Italiano' }).click();
  await page.getByRole('button', { name: 'Choose' }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  await expect(page.getByText('Formato date')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Language Settings/ }),
  ).toBeVisible();
});
