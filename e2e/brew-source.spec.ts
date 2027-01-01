import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { doubleTextSize, expectNoAxeViolations } from './support/axe';
import {
  brewCard,
  brewCardAction,
  createBrewListDataSet,
  startWithBrews,
} from './support/brew-list';
import { viewButton, viewChoice } from './support/card-level';
import { detailGroup, details } from './support/details';
import { measureLayout } from './support/layout';

/*
 * A brew that another app handed over, stored by an earlier version: who it came from stands on
 * its card, in its details and on its shared picture, without any data being changed.
 */

const LINKED = {
  source: 'example',
  sourceName: 'Example Brewer',
  device: 'Example Brewer Mk I 0042',
  sourceUrl: 'https://example.com/brews/42',
  schema: 1,
};

async function start(page: Page, imported: unknown = LINKED): Promise<void> {
  const data = createBrewListDataSet();
  const [first] = data.BREWS as unknown as Record<string, unknown>[];
  first['customInformation'] = { imported };
  await startWithBrews(page, data);
}

test('the card names the app in standard and detailed, not in compact', async ({
  page,
}) => {
  await start(page);
  const source = brewCard(page, 'favourite').getByText('From Example Brewer', {
    exact: true,
  });
  await expect(source).toBeVisible();
  await expect(brewCard(page, 'blend')).toBeVisible();
  await expect(brewCard(page, 'blend').getByText(/^From /)).toHaveCount(0);

  await viewButton(page).click();
  await viewChoice(page, 'Detailed').click();
  await expect(source).toBeVisible();

  await viewButton(page).click();
  await viewChoice(page, 'Compact').click();
  await expect(source).toHaveCount(0);
});

test('the details end the equipment with the app, a key only with a safe address', async ({
  page,
}) => {
  await start(page);
  await brewCardAction(page, 'favourite', 'Details');
  const key = detailGroup(page, 'Equipment').getByRole('button', {
    name: 'From Example Brewer, Example Brewer Mk I 0042, opens example.com in the browser',
    exact: true,
  });
  await expect(key).toBeVisible();
  await expectNoAxeViolations(page);

  await page.setViewportSize({ width: 320, height: 568 });
  await doubleTextSize(page);
  await key.scrollIntoViewIfNeeded();
  await expect(key).toBeInViewport();
  expect((await measureLayout(page)).overflowing).toEqual([]);
});

test('the details name an app without a safe address as plain text', async ({
  page,
}) => {
  await start(page, { ...LINKED, sourceUrl: 'http://example.com/42' });
  await brewCardAction(page, 'favourite', 'Details');
  await expect(details(page).getByText('From Example Brewer')).toBeVisible();
  await expect(
    details(page).getByRole('button', { name: /^From Example Brewer/ }),
  ).toHaveCount(0);
  await expect(details(page).getByText(/^opens /)).toHaveCount(0);
});

test('the shared picture names the app, never its device', async ({ page }) => {
  await start(page);
  await brewCardAction(page, 'favourite', 'Share as image');
  const picture = page.getByRole('img', { name: /^Image of the brew: / });
  await expect(picture).toContainText('From Example Brewer');
  await expect(picture).not.toContainText('0042');
  await expect(picture).toHaveAccessibleName(
    /\. Added from the app Example Brewer\. /,
  );
});
