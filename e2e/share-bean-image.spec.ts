import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, ROASTER_NORTH } from './support/bean-data';
import {
  beanCard,
  beanShareAction,
  findBean,
  showBeanSegment,
  startWithBeans,
} from './support/beans';

/**
 * A bean is shared as a picture of its bean card, drawn from the preview
 * the dialog shows. Price and purchase date are never on it.
 */

// The browser cannot write the file to share; the app logs that as an error.
test.use({ allowedConsoleErrors: [/^Share - could not write the file /] });

function picture(page: Page): Locator {
  return page.getByRole('img', { name: /^Image of the bean: / });
}

/**
 * The picture shows what the bean card shows; the cards of the bean data
 * leave out the roasting type and the cost, which these tests look for.
 */
function startWithCardOfRoastingTypeAndCost(page: Page) {
  return startWithBeans(page, {
    settings: {
      bean_visible_list_view_parameters: {
        bean_information: true,
        country: true,
        bean_roasting_type: true,
        cost: true,
      },
    },
  });
}

/** Height to width of the picture: 4:5 at least. */
async function aspect(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  return box!.height / box!.width;
}

test('a bean is shared as a picture of its card, in a colour of choice', async ({
  page,
}) => {
  await startWithCardOfRoastingTypeAndCost(page);
  await beanShareAction(page, BEANS.alpha, 'Share as image');

  await expect(
    page.getByRole('heading', { level: 1, name: 'Share bean' }),
  ).toBeVisible();
  await expect(picture(page)).toHaveAccessibleName(
    new RegExp(
      `^Image of the bean: Favourite\\. ${BEANS.alpha} \\(Filter\\), ${ROASTER_NORTH}\\. .*Brews: 2\\. .*BeanConqueror$`,
    ),
  );
  // The card shows the cost of 12.5; the picture leaves it out.
  await expect(picture(page)).not.toContainText('12.5');
  await expect(picture(page)).not.toHaveAccessibleName(/12\.5|Cost/);
  await expect(picture(page)).toContainText('BeanConqueror');
  expect(await aspect(picture(page))).toBeGreaterThanOrEqual(1.249);

  const colours = page.getByRole('radiogroup', { name: 'Colour' });
  await expect(colours.getByRole('radio')).toHaveCount(4);
  await expect(colours.getByRole('radio', { name: 'App light' })).toBeChecked();
  await colours.getByRole('radio', { name: 'Sage' }).click();
  await expect(colours.getByRole('radio', { name: 'Sage' })).toBeChecked();
  await expect(picture(page)).toHaveCSS('background-color', 'rgb(47, 94, 76)');
  await page.keyboard.press('ArrowRight');
  await expect(colours.getByRole('radio', { name: 'Caramel' })).toBeChecked();

  const drawn = page.waitForEvent('console', (message) =>
    message.text().startsWith('Share - image drawn in'),
  );
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await drawn;
  // Said above "Share", which stays ready; the sheet stays open.
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'The image could not be shared. Please try again.' }),
  ).toBeVisible();
  await expect(picture(page)).toBeVisible();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(picture(page)).toHaveCount(0);
  await expect(
    beanCard(page, BEANS.alpha)
      .first()
      .getByRole('button', { name: /^More actions for / })
      .first(),
  ).toBeFocused();
});

test('the card of frozen portions and the frozen notes go on the picture', async ({
  page,
}) => {
  await startWithCardOfRoastingTypeAndCost(page);
  await showBeanSegment(page, 'Frozen');

  // The card of the group shares the portion it shows.
  await beanShareAction(page, BEANS.portion, 'Share as image');
  await expect(picture(page)).toHaveAccessibleName(
    new RegExp(
      `^Image of the bean: Frozen\\. ${BEANS.portion} .*Frozen id: Z P \\d\\.`,
    ),
  );
  await expect(page.getByRole('switch', { name: 'Show notes' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(picture(page)).toHaveCount(0);

  await beanShareAction(page, BEANS.frozen, 'Share as image');
  await expect(picture(page)).toHaveAccessibleName(
    /Frozen notes: Vakuumiert\./,
  );
  await page.getByRole('switch', { name: 'Show notes' }).click();
  await expect(picture(page)).not.toHaveAccessibleName(/Vakuumiert/);
  await expect(picture(page)).not.toContainText('Vakuumiert');
});

test('the photo of the bean goes on the picture only when it is switched on', async ({
  page,
  baseURL,
}) => {
  // The web build shows an attachment that is a web address as it is.
  await startWithBeans(page, {
    photoUrl: `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
  });
  // The blend sits below the fold and the list only draws what is in view.
  await findBean(page, BEANS.blend);
  await beanShareAction(page, BEANS.blend, 'Share as image');

  const toggle = page.getByRole('switch', { name: 'Show photo' });
  await expect(toggle).not.toBeChecked();
  await expect(picture(page).locator('img.share-photo')).toHaveCount(0);
  await expect(picture(page)).not.toHaveAccessibleName(/Photo of the bean/);

  await toggle.click();
  await expect(picture(page).locator('img.share-photo')).toBeVisible();
  await expect(picture(page)).toHaveAccessibleName(/\. Photo of the bean\. /);
  const drawn = page.waitForEvent('console', (message) =>
    message.text().startsWith('Share - image drawn in'),
  );
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await drawn;
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'The image could not be shared. Please try again.' }),
  ).toBeVisible();

  await toggle.click();
  await expect(picture(page).locator('img.share-photo')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // A bean without a photo offers no switch.
  await findBean(page, BEANS.alpha);
  await beanShareAction(page, BEANS.alpha, 'Share as image');
  await expect(picture(page)).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Show photo' })).toHaveCount(0);
});
