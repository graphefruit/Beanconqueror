import { expect, test } from './fixtures';
import {
  BREW_TEST_START,
  brewField,
  fillBrewField,
  openAddBrew,
  resumeButton,
  startBrew,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';

test('a note that somebody types as the shot ends by itself keeps its field and its text', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    data.PREPARATION[0].style_type = 'ESPRESSO';
    const webhook = data.SETTINGS[0].brew_by_weight_webhook;
    webhook.active = true;
    webhook.url = 'http://plug.local';
  });
  await openAddBrew(page);
  await fillBrewField(page, /^Stop at weight/, '10');
  await startBrew(page);
  const note = brewField(page, 'Notes');
  await note.click();
  await page.keyboard.type('sweet');

  await page.clock.runFor(16_000);

  await expect(resumeButton(page)).toBeVisible();
  // WebKit tells nothing of a field that is moved or taken away with the focus in it.
  await expect(note).toBeFocused();
  await expect(page.getByRole('group', { name: 'Recipe' })).toBeVisible();
  await page.keyboard.type(' and round');
  await note.blur();

  await expect(page.getByRole('group', { name: 'Result' })).toBeVisible();
  await expect(note).toHaveValue('sweet and round');
});
