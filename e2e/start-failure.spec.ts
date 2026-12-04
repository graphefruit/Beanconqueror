import { expect, test } from './fixtures';

// The page without its root element: Angular rejects the bootstrap as any start failure would.
test.use({
  allowedConsoleErrors: [/App start failed|NG05104/],
});

for (const { locale, heading, retry } of [
  {
    locale: 'en-US',
    heading: 'BeanConqueror could not start',
    retry: 'Try again',
  },
  {
    locale: 'de-DE',
    heading: 'BeanConqueror konnte nicht starten',
    retry: 'Erneut versuchen',
  },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('a failed start shows what happened instead of a blank page', async ({
      page,
    }) => {
      await page.route('/', async (route) => {
        const response = await route.fetch();
        const html = (await response.text()).replace(
          '<app-root></app-root>',
          '',
        );
        await route.fulfill({ response, body: html });
      });

      await page.goto('/');

      const title = page.getByRole('heading', { level: 1, name: heading });
      await expect(title).toBeFocused();
      await expect(page.getByRole('main')).toContainText(
        'info@beanconqueror.com',
      );
      await expect(page.getByRole('button', { name: retry })).toBeVisible();

      await page.getByText('Details', { exact: true }).click();
      await expect(page.getByText(/NG05104/)).toBeVisible();

      await page.getByRole('button', { name: retry }).click();
      await expect(title).toBeFocused();
    });
  });
}
