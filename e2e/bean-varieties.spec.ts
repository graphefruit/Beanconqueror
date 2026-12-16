import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { suggestionField } from './support/beans';
import { setParameter } from './support/brew-form';
import { contrast, firstColour } from './support/colour';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile, settingsGroupPage } from './support/profile';
import { readStoredValue } from './support/stored-values';

interface StoredBean {
  name: string;
  bean_information: { country?: string }[];
}

/**
 * Ionic's scroll assist briefly shows a disabled copy of a focused input with
 * the same name; the user only ever types into the enabled one.
 */
function textField(page: Page, name: string | RegExp) {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

/** Makes sure the origin is in the form; this installation has it off. */
async function enableVarietyInformation(page: Page): Promise<void> {
  await openFromProfile(page, 'Bean fields');
  await page.getByRole('button', { name: /^In the form/ }).click();
  await page.getByRole('button', { name: /^Not in the form/ }).click();
  await setParameter(page, 'Enable variety information', true);

  // The pages below stay in the page with their own back buttons; the page
  // on top comes last.
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(page).toHaveURL(/\/home\/profile\/fields\?focus=fields\.beans$/);
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  // The fields open from the settings group Beans; back to the hub.
  await expect(page).toHaveURL(/\/home\/profile\/settings\/bohnen$/);
  await settingsGroupPage(page)
    .getByRole('banner')
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

async function openAddBean(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Beans' }).click();
  await page
    .getByRole('button', { name: 'Add bean' })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Makes the bean a blend in the segment "Blend" of the origin. */
async function chooseBlend(page: Page): Promise<void> {
  await page
    .getByRole('radiogroup', { name: 'Blend' })
    .getByRole('radio', { name: 'Blend', exact: true })
    .click();
}

async function saveBean(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('a suggestion picked in the second origin of a blend fills that origin', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await enableVarietyInformation(page);

  // The country suggestions come from the stored beans.
  await openAddBean(page);
  await textField(page, /^Name/).fill('Guji Natural');
  await suggestionField(page, 'Country').fill('Ethiopia');
  await saveBean(page);

  await openAddBean(page);
  await textField(page, /^Name/).fill('House Blend');
  await chooseBlend(page);
  await page.getByRole('button', { name: 'Add another origin' }).click();
  await expect(
    page.getByRole('button', { name: /^Origin 2/, expanded: true }),
  ).toBeVisible();

  // The new origin is open alone.
  const country = suggestionField(page, 'Country');
  await expect(country).toHaveCount(1);
  await country.fill('Eth');

  const suggestion = page.getByRole('option', { name: /^Ethiopia/ });
  await expect(suggestion.first()).toBeVisible();
  // The list closes shortly after the field is left; a tap delivers the
  // press and the release at once, as a finger does.
  await suggestion.first().tap();
  await expect(country).toHaveValue('Ethiopia');

  await saveBean(page);
  await expect
    .poll(async () => {
      const beans = (await readStoredValue<StoredBean[]>(page, 'BEANS')) ?? [];
      return beans
        .find((bean) => bean.name === 'House Blend')
        ?.bean_information.map((information) => information.country ?? '');
    })
    .toEqual(['', 'Ethiopia']);
});

for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';
  test(`"Add another origin" and its icon stand out from the card (${theme})`, async ({
    page,
  }) => {
    await startWithSkippedFirstRun(page);
    await enableVarietyInformation(page);
    await openAddBean(page);
    await chooseBlend(page);
    await page.evaluate(
      (on) => document.documentElement.classList.toggle('ion-palette-dark', on),
      dark,
    );

    const colours = await page
      .getByRole('button', { name: 'Add another origin' })
      .evaluate((button) => ({
        icon: getComputedStyle(button.querySelector('svg')!).stroke,
        fill: getComputedStyle(button.closest('.bq-card')!).backgroundColor,
      }));
    expect(
      contrast(firstColour(colours.icon), firstColour(colours.fill)),
    ).toBeGreaterThanOrEqual(4.5);
  });
}
