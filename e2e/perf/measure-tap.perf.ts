import { expect, test, type Page } from '@playwright/test';

import { installPerfObserver, measureTap } from './perf';

/** The measuring itself, on a page whose frames are known instead of the app. */

/** Too short for a long task, which starts at 50 ms, and longer than two frames. */
const BUSY_MS = 45;

/**
 * Opens a page whose button shows a text after `shownAfter` milliseconds and holds up a frame for
 * `BUSY_MS` after `busyAfter`.
 */
async function openPage(
  page: Page,
  shownAfter: number,
  busyAfter: number,
): Promise<void> {
  await installPerfObserver(page);
  const html = `<!doctype html>
<button>Open</button>
<script>
  const show = () => {
    const text = document.createElement('p');
    text.textContent = 'Shown';
    document.body.append(text);
  };
  const busy = () => {
    const start = performance.now();
    while (performance.now() - start < ${BUSY_MS});
  };
  document.querySelector('button').addEventListener('click', () => {
    setTimeout(show, ${shownAfter});
    setTimeout(busy, ${busyAfter});
  });
</script>`;
  await page.goto(`data:text/html,${encodeURIComponent(html)}`);
}

const tap = (page: Page) => page.getByRole('button', { name: 'Open' }).click();

test('a frame counts as long as it was held up', async ({ page }) => {
  await openPage(page, 200, 100);
  const opened = await measureTap(page, () => tap(page), { selector: 'p' });
  expect(opened.longestFrame).toBeGreaterThanOrEqual(BUSY_MS);
});

test('a frame held up after the content is shown counts until the page is quiet', async ({
  page,
}) => {
  await openPage(page, 0, 200);
  const opened = await measureTap(
    page,
    () => tap(page),
    { selector: 'p' },
    'quiet',
  );
  expect(opened.longestFrame).toBeGreaterThanOrEqual(BUSY_MS);
});
