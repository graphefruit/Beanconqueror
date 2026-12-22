import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { connectMachine } from './support/baristamode';
import { brewField } from './support/brew-form';
import {
  BREW_PREPARATIONS,
  brewCardAction,
  startWithBrews,
} from './support/brew-list';
import {
  detailBarButton,
  detailBarEditWord,
  detailDefinition,
  detailTitle,
} from './support/details';
import {
  createPreparationDataSet,
  ESPRESSO_NOTE,
  leavePreparationDetail,
  openPreparationDetail,
  preparationDetailPage,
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
 * accessories with their brews, the note and the fields, and "Brew" in its foot. The list opens
 * it from "Details" of the sheet "More actions" of a card.
 */

test('"Details" of the sheet of a card shows the detail of the method', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openPreparationDetail(page, PREPARATIONS.v60);
  await expect(
    page.getByRole('heading', { level: 2, name: PREPARATIONS.v60 }),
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
  await leavePreparationDetail(page);

  await openPreparationDetail(page, PREPARATIONS.espresso);
  await expect(
    page.getByRole('heading', { level: 2, name: PREPARATIONS.espresso }),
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
    page.getByRole('button', { name: 'New brew' }).filter({ visible: true }),
  ).toBeVisible();
  // The app starts on its first tab; the route is followed as a link would be.
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, `/home/profile/preparations/${v60.config.uuid}`);

  await expect(
    page.getByRole('heading', { level: 2, name: PREPARATIONS.v60 }),
  ).toBeVisible();
  // The bar of all details: Back, the kind, Edit as a word and "…".
  const detail = preparationDetailPage(page);
  await expect(detailTitle(page, detail)).toHaveText('Preparation');
  await expect(detailBarButton(page, 'Back', detail)).toBeVisible();
  await expect(detailBarButton(page, 'Edit', detail)).toHaveAccessibleName(
    'Edit preparation',
  );
  await expect(detailBarEditWord(detail)).toBeVisible();
  await expect(detailBarButton(page, 'More', detail)).toHaveAccessibleName(
    `More actions for ${PREPARATIONS.v60}`,
  );
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Brew', exact: true }).click();
  await expect(brewField(page, 'Creation Date')).toBeVisible();
});

test('opened from the details of a brew, the method is a dialog that Back closes', async ({
  page,
}) => {
  await startWithBrews(page);
  await brewCardAction(page, 'favourite', 'Details');
  await detailDefinition(page, 'Preparation').getByRole('button').click();

  const detail = preparationDetailPage(page);
  await expect(
    detail.getByRole('heading', { level: 2, name: BREW_PREPARATIONS.v60 }),
  ).toBeVisible();
  await expect(detailTitle(page, detail)).toHaveText('Preparation');
  await expect(detailBarButton(page, 'Edit', detail)).toHaveAccessibleName(
    'Edit preparation',
  );

  await detailBarButton(page, 'Back', detail).click();
  await expect(detail).toHaveCount(0);
  await expect(detailTitle(page)).toHaveText('Brew');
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

  await openPreparationDetail(page, PREPARATIONS.espresso);
  await expect(page.getByText('Sanremo YOU, Machine, standby')).toBeAttached();
  // The card of the list stays behind the page; Baristamode is the foot of the page.
  await expect(
    page.getByRole('contentinfo').getByRole('button', {
      name: 'Baristamode',
      exact: true,
    }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Power on, Sanremo YOU' }).click();
  await expect(toast(page, 'Machine turned on successfully')).toBeVisible();
});

test('the start view Sanremo YOU opens the machine page after a restart', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  seededPreparation(data, PREPARATIONS.espresso).connectedPreparationDevice = {
    type: 'SANREMO_YOU',
    url: SANREMO_URL,
    bluetoothId: '',
    bluetoothName: '',
    customParams: {},
  };
  Object.assign(data.SETTINGS[0], { startup_view: '4' });
  await connectMachine(page);
  // The machine page reads the boiler values.
  await page.route(/\/api\/(temperature|pressure)\//, (route) =>
    route.fulfill({
      status: 200,
      json: { tempGroup: 93, coffeeBoiler: 93, steamPressure: 1.5 },
    }),
  );
  await startAppWith(page, data);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Sanremo YOU' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sanremo YOU' }),
  ).toBeVisible();

  // Nothing came before the page, so the way back leads up to the method.
  await page
    .getByRole('button', { name: `Back to ${PREPARATIONS.espresso}` })
    .click();
  await expect(
    page.getByRole('heading', { level: 2, name: PREPARATIONS.espresso }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/home\/profile\/preparations\/[^/]+$/);
});
