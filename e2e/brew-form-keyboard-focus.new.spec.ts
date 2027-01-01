import { expect, test } from './fixtures';
import {
  brewField,
  doneButton,
  openAddBrew,
  resumeButton,
} from './support/brew-form';
import { addSanremo, reportSanremoShots } from './support/brew-methods';
import { startWithFirstBrew } from './support/first-brew';

test('a note that somebody types as the shot ends by itself keeps its field and its text', async ({
  page,
}) => {
  const machine = await reportSanremoShots(page);
  await startWithFirstBrew(page, new Date(), (data) => {
    data.BREWS[0].method_of_preparation = addSanremo(data).config.uuid;
    // A brew goes on until nothing drips any more, and the weight of a browser never stops rising.
    data.SETTINGS[0].bluetooth_scale_espresso_stop_on_no_weight_change_min_flow = 1000;
  });
  await openAddBrew(page);
  await page.getByRole('button', { name: /^Wait for the machine/ }).click();
  machine.brews(true);
  await expect(doneButton(page)).toBeVisible();
  const note = brewField(page, 'Notes');
  await note.click();
  await page.keyboard.type('sweet');

  machine.brews(false);
  await expect(resumeButton(page)).toBeVisible({ timeout: 15_000 });
  // WebKit tells nothing of a field that is moved or taken away with the focus in it.
  await expect(note).toBeFocused();
  await expect(page.getByRole('group', { name: 'Recipe' })).toBeVisible();
  await page.keyboard.type(' and round');
  await note.blur();

  await expect(page.getByRole('group', { name: 'Result' })).toBeVisible();
  await expect(note).toHaveValue('sweet and round');
});
