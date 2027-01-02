import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { dialogsClosed } from './support/beans';
import { answerDiscardQuestion } from './support/discard';
import { toast, toastButton } from './support/toast';
import {
  createWaterDataSet,
  startWithWaters,
  storedWater,
  storedWaters,
  waterCard,
  waterField,
  waterNames,
  WATERS,
} from './support/waters';

/**
 * Adding a water: the profiles come first, custom water on top, the
 * profiles of Third Wave Water and the others with their pictures and
 * values; a profile fills in the form, "Save" stores it. Closing with input
 * asks first.
 */

async function openAddWater(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add water', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
}

test('the profiles come first, each with its picture and values', async ({
  page,
}) => {
  await startWithWaters(page);
  await openAddWater(page);

  await expect(
    page.getByRole('button', {
      name: /^Custom water ?, Values from your supplier or the label$/,
    }),
  ).toBeVisible();
  // Each group with its number; within it the profiles without the maker.
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'Third Wave Water, 6 profiles',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'More water profiles, 3 profiles',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /^Cold Brew,/,
    }),
  ).toContainText('Cold Brew');
  const glacial = page.getByRole('button', {
    name: /^empirical water GLACIAL, General hardness 34\.6 milligrams per litre, Total alkalinity 29\.4 milligrams per litre, Total dissolved solids 70\.2 parts per million$/,
  });
  await expect(glacial).toBeVisible();
  // The packing pictures of the profiles stay, made small for the list.
  await expect(glacial.locator('app-thumb img')).toHaveAttribute(
    'src',
    'assets/img/water-presets/empirical-water-glacial.png',
  );
  // Dissolved solids by their name, not "TDS".
  await expect(glacial).toContainText('Total dissolved solids 70.2\u00a0ppm');
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);

  // From 9 profiles on they are found by a word of their name.
  await page.getByRole('searchbox', { name: 'Search 9 profiles' }).fill('glac');
  await expect(glacial).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cold Brew,/ })).toHaveCount(
    0,
  );
  await expectNoAxeViolations(page);

  await page.getByRole('searchbox', { name: 'Search 9 profiles' }).fill('xyz');
  await expect(
    page.getByRole('status').filter({ hasText: 'No profile matches “xyz”.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reset search' }).click();
  await expect(glacial).toBeVisible();
  await expect(
    page.getByRole('searchbox', { name: 'Search 9 profiles' }),
  ).toBeFocused();
});

test('a profile fills in the form and is stored with its minerals', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  await openAddWater(page);

  await page.getByRole('button', { name: /^Classic Light Roast,/ }).click();
  await expect(waterField(page, 'Name')).toHaveValue(
    'Third Wave Water - Classic Light Roast Profile',
  );
  await expect(waterField(page, 'Calcium milligrams per litre')).toHaveValue(
    '45',
  );
  await expect(page.getByText('Values from the template')).toBeVisible();
  await expect(
    page.getByText('Bottles mostly state mg/l, which is the same as ppm.'),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  // The key of every form to add a photo.
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water added successfully')).toBeVisible();
  await dialogsClosed(page);
  await expect(
    waterCard(page, 'Third Wave Water - Classic Light Roast Profile'),
  ).toBeVisible();
  expect(
    await storedWater(page, 'Third Wave Water - Classic Light Roast Profile'),
  ).toEqual(
    expect.objectContaining({
      type: 'THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE',
      general_hardness: 220,
      total_alkalinity: 35,
      calcium: 45,
      magnesium: 95,
      sodium: 10,
      potassium: 0,
      tds: 150,
      general_hardness_type: 'MG_L',
      // Minerals are in mg/l, also those a maker gives no number for.
      chloride_type: 'MG_L',
      sulfate_type: 'MG_L',
      tds_type: 'PPM',
      note: 'https://thirdwavewater.com/',
      finished: false,
      attachments: [],
    }),
  );
  expect(await storedWaters(page)).toHaveLength(data.WATER.length + 1);
});

test('a custom water starts with the units of the language, one row sets the unit of the hardness, the minerals stay in mg/l', async ({
  page,
}) => {
  await startWithWaters(page);
  await openAddWater(page);
  await page.getByRole('button', { name: /^Custom water ?,/ }).click();

  // English: hardness in ppm as CaCO3, minerals in mg/l.
  await expect(
    page.getByRole('button', {
      name: 'Unit of the hardness, parts per million as calcium carbonate',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'Minerals in milligrams per litre',
    }),
  ).toContainText('Minerals\u00a0· mg/L');
  await expect(
    page.getByRole('button', { name: /^Unit of the minerals/ }),
  ).toHaveCount(0);
  await waterField(page, 'Name').fill('Volvic');
  await waterField(page, 'Calcium milligrams per litre').fill('11,5');
  await waterField(
    page,
    'General hardness parts per million as calcium carbonate',
  ).fill('150');
  await page
    .getByRole('button', {
      name: 'Unit of the hardness, parts per million as calcium carbonate',
    })
    .click();
  await page.getByRole('radio', { name: /^°dH/ }).click();
  // The hardness is converted, and Undo takes only its number back.
  const hardness = waterField(
    page,
    'General hardness degrees of German hardness',
  );
  await expect(hardness).toHaveValue('8.4');
  await expect(
    page.getByRole('button', {
      name: 'Unit of the hardness, degrees of German hardness',
    }),
  ).toBeFocused();
  await toastButton(page, 'Hardness converted', 'Undo').click();
  await expect(hardness).toHaveValue('150');
  await hardness.fill('8.4');
  await page.getByRole('button', { name: 'Save' }).click();

  await dialogsClosed(page);
  await expect.poll(() => waterNames(page)).toContain('Volvic');
  expect(await storedWater(page, 'Volvic')).toEqual(
    expect.objectContaining({
      type: 'CUSTOM_WATER',
      calcium: 11.5,
      calcium_type: 'MG_L',
      magnesium_type: 'MG_L',
      general_hardness: 8.4,
      general_hardness_type: 'DH',
    }),
  );
});

test('a water without a name is not added, and closing with input asks first', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  await openAddWater(page);
  await page.getByRole('button', { name: /^Custom water ?,/ }).click();

  await waterField(page, 'Total dissolved solids parts per million').fill(
    '120',
  );
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(waterField(page, 'Name')).toHaveAttribute(
    'aria-invalid',
    'true',
  );

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Discard');
  await dialogsClosed(page);
  expect(await storedWaters(page)).toEqual(data.WATER);
  expect(await waterNames(page)).toEqual([
    WATERS.tap,
    WATERS.bottled,
    WATERS.spring,
  ]);
});

for (const textSize of ['100%', '200%']) {
  test.describe(`on the smallest phone with text at ${textSize}`, () => {
    test.use({ textSize, viewport: { width: 320, height: 568 } });

    for (const { unit, spoken, converted } of [
      {
        unit: '°dH',
        spoken: 'degrees of German hardness',
        converted: ['8.4', '5'],
      },
      {
        unit: 'mmol/L',
        spoken: 'millimoles per litre',
        converted: ['1.5', '0.9'],
      },
    ]) {
      test(`the hardness converted to ${unit} stays in sight above its message, its unit too`, async ({
        page,
      }) => {
        await startWithWaters(page);
        await openAddWater(page);
        await page.getByRole('button', { name: /^Custom water ?,/ }).click();
        const inPpm = 'parts per million as calcium carbonate';
        await waterField(page, `General hardness ${inPpm}`).fill('150');
        await waterField(page, `Total alkalinity ${inPpm}`).fill('90');
        const before = page.getByRole('button', {
          name: `Unit of the hardness, ${inPpm}`,
        });
        // The focused field is brought into view up to a second later.
        await page.clock.runFor(1500);
        // The values are then at the foot of the page, where the message shows.
        await before.evaluate((row) => row.scrollIntoView({ block: 'end' }));
        await before.click();
        await page.getByRole('radio', { name: new RegExp(`^${unit}`) }).click();

        const message = toast(page, 'Hardness converted');
        await expect(message).toBeVisible();
        const hardness = waterField(page, `General hardness ${spoken}`);
        const alkalinity = waterField(page, `Total alkalinity ${spoken}`);
        await expect(hardness).toHaveValue(converted[0]);
        await expect(alkalinity).toHaveValue(converted[1]);
        const focused = page.getByRole('button', {
          name: `Unit of the hardness, ${spoken}`,
        });
        await expect(focused).toBeFocused();
        // Large text leaves room for the unit chosen and the first value only.
        const large = textSize === '200%';
        await expect(focused).toBeInViewport({ ratio: large ? 0.55 : 1 });
        await expect(focused.getByText(unit, { exact: true })).toBeInViewport({
          ratio: 1,
        });
        const inSight = large ? [hardness] : [hardness, alkalinity];
        const over = await message.boundingBox();
        for (const part of inSight) {
          await expect(part).toBeInViewport({ ratio: 1 });
          const box = await part.boundingBox();
          expect(box!.y + box!.height).toBeLessThanOrEqual(over!.y);
        }

        // The range of the hint stays in its card.
        const range = page.getByText(/^\([^()]*\)$/).filter({ visible: true });
        const past = await range.evaluate(
          (part) =>
            part.getBoundingClientRect().right -
            part.closest('.bq-form-section')!.getBoundingClientRect().right,
        );
        expect(past).toBeLessThanOrEqual(0);
      });
    }
  });
}
