import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BREW_TEST_START, brewAction } from './support/brew-form';
import { brewCards } from './support/brew-list';
import { startWithFirstBrew } from './support/first-brew';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';

/**
 * A brew is shared as a picture of its brew card, with the graph below it
 * when it has one. The picture is drawn from the preview the sheet shows.
 */

// The browser cannot write the file to share; the app logs that as an error.
test.use({ allowedConsoleErrors: [/^Share - could not write the file /] });

/** "…" of the opened card; the focus comes back to it. */
function options(page: Page): Locator {
  return brewCards(page)
    .first()
    .getByRole('button', { name: /^More actions for / });
}

async function shareAsImage(page: Page): Promise<void> {
  await brewAction(page, 'Share as image');
}

function picture(page: Page): Locator {
  return page.getByRole('img', { name: /^Image of the brew: / });
}

/** Height to width of the picture: 4:5 at least, 9:16 with a graph. */
async function aspect(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  return box!.height / box!.width;
}

test('a brew is shared as a picture of its card, in a colour of choice', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await shareAsImage(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Share brew' }),
  ).toBeVisible();
  await expect(picture(page)).toHaveAccessibleName(
    /^Image of the brew: [\d.]+ [\d:]+\. Ethiopia Yirgacheffe Natural\. .*Grinder: Comandante C40\. In\/Out \(BR\): 18\sg \/ 300\sg \(1\s:\s16\.7\)\..* BeanConqueror$/,
  );
  await expect(picture(page)).toContainText('BeanConqueror');
  expect(await aspect(picture(page))).toBeGreaterThanOrEqual(1.249);

  const colours = page.getByRole('radiogroup', { name: 'Colour' });
  await expect(colours.getByRole('radio')).toHaveCount(4);
  // The app is light, so the picture starts in the app's light colours.
  await expect(colours.getByRole('radio', { name: 'App light' })).toBeChecked();
  await expect(picture(page)).toHaveCSS(
    'background-color',
    'rgb(234, 217, 196)',
  );
  await colours.getByRole('radio', { name: 'App dark' }).click();
  await expect(colours.getByRole('radio', { name: 'App dark' })).toBeChecked();
  await expect(picture(page)).toHaveCSS('background-color', 'rgb(22, 17, 14)');
  await colours.getByRole('radio', { name: 'Sage' }).click();
  await expect(colours.getByRole('radio', { name: 'Sage' })).toBeChecked();
  await expect(picture(page)).toHaveCSS('background-color', 'rgb(47, 94, 76)');
  // The keyboard moves through the colours with the arrow keys.
  await page.keyboard.press('ArrowRight');
  await expect(colours.getByRole('radio', { name: 'Caramel' })).toBeChecked();

  const drawn = page.waitForEvent('console', (message) =>
    message.text().startsWith('Share - image drawn in'),
  );
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await drawn;
  // The browser cannot write the file, so the app says it was not shared,
  // above "Share", which stays ready; the sheet stays open.
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'The image could not be shared. Please try again.' }),
  ).toBeVisible();
  await expect(picture(page)).toBeVisible();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(picture(page)).toHaveCount(0);
  await expect(options(page)).toBeFocused();
});

test('the graph of a brew goes below its card on the picture, named and in 9:16', async ({
  page,
}) => {
  const data = generateDataSet({ brews: 1, beans: 1, archivedBeanShare: 0 });
  data.SETTINGS[0].welcome_page_showed = true;
  data.BREWS[0].flow_profile = `brews/${data.BREWS[0].config.uuid}_flow_profile.json`;
  await seedDatabase(page, data);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Brews' }).click();

  await shareAsImage(page);

  await expect(picture(page)).toHaveAccessibleName(
    /\. With graph: .+\. BeanConqueror$/,
  );
  const graph = picture(page).locator('.share-plot img');
  await expect(graph).toHaveAttribute('src', /^data:image\/png;base64,/);
  // Every curve named on the margin beside it.
  await expect
    .poll(() =>
      graph.evaluate(
        (img) =>
          img.closest('.share-graph')?.querySelectorAll('.share-curves li')
            .length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  // Drawn three times as sharp as its plot, to the height of the plot.
  await expect
    .poll(() => graph.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(660);
  expect(await aspect(picture(page))).toBeGreaterThanOrEqual(1.77);

  // A dark colour set draws the graph again, in its dark lines.
  const light = await graph.getAttribute('src');
  await page
    .getByRole('radiogroup', { name: 'Colour' })
    .getByRole('radio', { name: 'App dark' })
    .click();
  await expect(graph).not.toHaveAttribute('src', light!);
  await expect(graph).toHaveAttribute('src', /^data:image\/png;base64,/);

  // Without the graph the picture is 4:5 again.
  await page.getByRole('switch', { name: 'Show graph' }).click();
  await expect(graph).toHaveCount(0);
  expect(await aspect(picture(page))).toBeLessThan(1.5);
});
