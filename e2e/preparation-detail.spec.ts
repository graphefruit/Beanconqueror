import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { connectMachine } from './support/baristamode';
import { dialogsClosed } from './support/beans';
import { brewField } from './support/brew-form';
import {
  createPreparationDataSet,
  ESPRESSO_NOTE,
  preparationAction,
  preparationCard,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
  startWithPreparations,
  TOOLS,
} from './support/preparations';
import { SANREMO_URL } from './support/synthetic-data';
import { toast } from './support/toast';

/**
 * The detail of a preparation method: a page of its own with the type, the line of use, the
 * accessories with their brews, the note and the fields, and "Brew" in its foot; over the list
 * of today it opens as a modal from the card and from "Details".
 */

test('a tap on a card and "Details" show the detail of the method', async ({
  page,
}) => {
  await startWithPreparations(page);

  for (const open of [
    () =>
      preparationCard(page, PREPARATIONS.v60)
        .getByRole('heading', { name: PREPARATIONS.v60 })
        .click(),
    () => preparationAction(page, PREPARATIONS.v60, 'Details'),
  ]) {
    await open();
    await expect(
      page.getByRole('heading', { level: 1, name: PREPARATIONS.v60 }),
    ).toBeVisible();
    await expect(page.getByText('Type: V60, Pourover')).toBeAttached();
    // The current accessories, the archived one left out, each with its brews.
    await expect(
      page.getByRole('list', { name: 'Accessories' }).getByRole('listitem'),
    ).toHaveText([
      new RegExp(`^${TOOLS.paper}\\s*,?\\s*2 brews$`),
      new RegExp(`^${TOOLS.metal}\\s*,?\\s*1 brew$`),
    ]);
    await expect(
      page.getByRole('button', { name: /^Fields\s+as the template$/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await dialogsClosed(page);
  }

  await preparationAction(page, PREPARATIONS.espresso, 'Details');
  await expect(
    page.getByRole('heading', { level: 1, name: PREPARATIONS.espresso }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Accessories' })).toHaveCount(0);
  // The line breaks of the note stay.
  await expect(page.getByText(ESPRESSO_NOTE.replace('\n', ' '))).toHaveText(
    ESPRESSO_NOTE,
    { useInnerText: true },
  );
  await expectNoAxeViolations(page);
});

test('the detail is a page of its own with "Brew" in its foot', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  const v60 = seededPreparation(data, PREPARATIONS.v60);
  await startAppWith(page, data);
  await expect(
    page.getByRole('button', { name: 'Add brew' }).filter({ visible: true }),
  ).toBeVisible();
  // The app starts on its first tab; the route is followed as a link would be.
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, `/home/profile/preparations/${v60.config.uuid}`);

  await expect(
    page.getByRole('heading', { level: 1, name: PREPARATIONS.v60 }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Back to preparation methods' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Edit: ${PREPARATIONS.v60}` }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Brew', exact: true }).click();
  await expect(brewField(page, 'Creation Date')).toBeVisible();
});

test('the machine of a method shows its state, and is switched on from its row', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  const espresso = seededPreparation(data, PREPARATIONS.espresso);
  espresso.connectedPreparationDevice = {
    type: 'SANREMO_YOU',
    url: SANREMO_URL,
    bluetoothId: '',
    bluetoothName: '',
    customParams: {},
  };
  await connectMachine(page);
  await page.route(`${SANREMO_URL}/api/action/on`, (route) =>
    route.fulfill({ status: 200, json: { result: true } }),
  );
  await startWithPreparations(page, data);

  // The heading of today's card also names the connection.
  await page
    .getByRole('button', { name: `More actions for ${PREPARATIONS.espresso}` })
    .click();
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click();
  await expect(page.getByText('Sanremo YOU, Machine, standby')).toBeAttached();
  await expect(
    page.getByRole('button', { name: 'Barista', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Power on, Sanremo YOU' }).click();
  await expect(toast(page, 'Machine turned on successfully')).toBeVisible();
});
