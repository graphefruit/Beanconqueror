import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  BEVERAGE,
  BREW_TEST_START,
  brewAction,
  brewField,
  leaveBrewForm,
  openAddBrew,
  vesselField,
  WATER,
} from './support/brew-form';
import {
  addCustomMethod,
  addEspresso,
  addSanremo,
  chooseMethod,
  connectSanremo,
  expectMethodChosen,
  globalParameters,
  pickMethod,
} from './support/brew-methods';
import { startWithFirstBrew } from './support/first-brew';

/**
 * Characterization of how the brew form follows the chosen preparation method as it works
 * today: which fields, scale buttons, toolbar entries and device indicators a filter
 * method, an espresso method, a method connected to a machine and a method with parameters of
 * its own show, and how they switch when another method is chosen in the open form, on adding
 * and on editing a brew. The web build counts a scale, a pressure sensor and a thermometer as
 * connected, so their buttons and graph series show without a device.
 */

// Setup plus several method changes per test; under parallel load this can exceed the
// default 30 s.
test.describe.configure({ timeout: 90_000 });

const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true, level: 2 });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
/**
 * The machine group of the form, named with a comma where it shows a dot: a
 * region named by the first line of its card, no heading.
 */
const SANREMO_GROUP = 'Machine, Sanremo YOU';
const machineGroup = (page: Page) =>
  page.getByRole('region', { name: SANREMO_GROUP, exact: true });
const deviceChip = (page: Page) =>
  page.getByRole('img', { name: /^Device connection: / });

async function shown(locator: Locator, visible: boolean): Promise<void> {
  if (visible) {
    await expect(locator).toBeVisible();
  } else {
    await expect(locator).toHaveCount(0);
  }
}

async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, 'element has a layout box').not.toBeNull();
  return box!.y;
}

/** One list of fields: none of the former section headings is left. */
async function expectNoSections(page: Page): Promise<void> {
  for (const name of ['Before brewing', 'While brewing', 'After brewing']) {
    await expect(heading(page, name), name).toHaveCount(0);
  }
}

/** Expects the fields to be laid out one below the other, in this order. */
async function expectAbove(page: Page, fields: Locator[]): Promise<void> {
  for (let index = 1; index < fields.length; index++) {
    expect(await top(fields[index - 1])).toBeLessThan(await top(fields[index]));
  }
}

type Kind = 'filter' | 'espresso' | 'sanremo';

/**
 * What the form shows for a kind of method. The first drip time is switched on globally, which
 * shows it for espresso only.
 */
async function expectMethodView(page: Page, kind: Kind): Promise<void> {
  const espresso = kind !== 'filter';
  await expectNoSections(page);

  // Espresso is brewed by the beverage quantity, with a first drip time and the brew time from
  // the first drip on.
  await shown(brewField(page, WATER), !espresso);
  await expect(brewField(page, BEVERAGE)).toBeVisible();
  await shown(brewField(page, 'First drip time'), espresso);
  await shown(page.getByText(/Coffee Brew Time:/), espresso);

  // The scale fills the dose, the water and the beverage quantity.
  await expect(button(page, 'Take dose from the scale')).toBeVisible();
  await shown(button(page, 'Set brew water quantity from scale'), !espresso);
  await expect(button(page, 'Set beverage quantity from scale')).toBeVisible();

  // The graph shows the pressure series for espresso only.
  await expect(button(page, 'Weight')).toBeVisible();
  await expect(button(page, 'Temperature')).toBeVisible();
  await shown(button(page, 'Pressure'), espresso);
  await expect(button(page, 'Choose reference curve')).toBeVisible();
  await expect(button(page, 'Maximize flow graph')).toBeVisible();
  await expect(button(page, 'Maximize controls')).toHaveCount(0);
  // The graph and its buttons are a named group, also for a screen reader.
  await expect(
    page.getByRole('group', { name: 'Devices', exact: true }),
  ).toBeVisible();

  // The toolbar: the web build's scale cannot be tared.
  await expect(button(page, 'Brew options')).toBeVisible();
  await expect(button(page, 'Tare scale')).toHaveCount(0);

  // A connected machine is a block right before the first measured field, the time; the
  // toolbar shows its connection in the add and the edit form alike.
  const sanremo = kind === 'sanremo';
  await shown(machineGroup(page), sanremo);
  await shown(page.getByRole('radiogroup', { name: 'Mode' }), sanremo);
  if (sanremo) {
    // A new brew only records until the program is chosen.
    await expect(
      page.getByRole('radio', { name: 'Record only' }),
    ).toBeChecked();
    await expectAbove(page, [
      brewField(page, 'Brew Temperature'),
      machineGroup(page),
      brewField(page, 'Brew time'),
    ]);
  }
  // The graph shows the water of a connected Sanremo YOU, also when it connects after the graph
  // was drawn, as on choosing it in the open form.
  await shown(button(page, 'Water dispensed'), sanremo);
  await shown(button(page, 'Water dispensed flow'), sanremo);
  if (sanremo) {
    // The simulated machine is switched off.
    await expect(deviceChip(page)).toHaveAccessibleName(
      'Device connection: Connected, off',
    );
    await expect(
      deviceChip(page).getByText('off', { exact: true }),
    ).toBeVisible();
  } else {
    await expect(deviceChip(page)).toHaveCount(0);
  }
}

async function openForm(page: Page, open: () => Promise<void>): Promise<void> {
  await open();
  // A trial click waits until the modal has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await expect(
    page.getByRole('button', { name: /^Bean Type, / }),
  ).toBeVisible();
}

/**
 * Leaves a new brew without saving. It asks first when it holds input; a method chosen and
 * changed back again is none, because the machine data of the other method does not stay.
 */
async function cancelForm(page: Page, asks: boolean): Promise<void> {
  await leaveBrewForm(page);
  if (asks) {
    await page
      .getByRole('alertdialog', { name: /^Are you sure\?/ })
      .getByRole('button', { name: 'Yes' })
      .click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

const openAdd = (page: Page) =>
  openForm(page, () =>
    page
      .getByRole('button', { name: 'New brew' })
      .filter({ visible: true })
      .click(),
  );

test('each kind of method shows its fields, scale buttons and devices, and switches them in the open form', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await connectSanremo(page);
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    globalParameters(data).coffee_first_drip_time = true;
    addEspresso(data);
    addSanremo(data);
  });

  // A new brew opens with the method used last, the V60.
  await openAdd(page);
  await expect(
    page.getByRole('button', { name: 'Preparation, V60' }),
  ).toBeVisible();
  await chooseMethod(page, 'Portafilter');
  await expect(
    page.getByRole('button', { name: 'Preparation, Portafilter' }),
  ).toBeVisible();
  await expectMethodView(page, 'espresso');
  await chooseMethod(page, 'V60');
  await expectMethodView(page, 'filter');
  // Its radio tells the machine, which the entry shows as an icon.
  await chooseMethod(page, 'Sanremo', 'Sanremo, connected to Sanremo YOU');
  await expectMethodView(page, 'sanremo');
  await chooseMethod(page, 'V60');
  await expectMethodView(page, 'filter');
  await cancelForm(page, false);

  // The stored brew was made with the V60.
  await openForm(page, () => brewAction(page, 'Edit'));
  await expectMethodView(page, 'filter');
  await chooseMethod(page, 'Sanremo');
  await expectMethodView(page, 'sanremo');
  await chooseMethod(page, 'Portafilter');
  await expectMethodView(page, 'espresso');
});

test.describe('the Sanremo YOU check', () => {
  // The browser logs the failed requests, and the app the unreachable machine.
  test.use({
    // One pattern: Playwright reads a second entry as the option's settings.
    allowedConsoleErrors: [
      /^(Failed to load resource: .*(503|ERR_CONNECTION_REFUSED)|SanremoYOUDevice: Error in deviceConnected\(\):)/,
    ],
  });

  test('a Sanremo YOU counts as connected when it answers, and is reported when it answers with an error or cannot be reached', async ({
    page,
  }) => {
    await page.clock.install({ time: BREW_TEST_START });
    await connectSanremo(page, 'on');
    await startWithFirstBrew(page, BREW_TEST_START, (data) => {
      addSanremo(data);
    });
    const machine = machineGroup(page);

    // Switched on or off it answers, and the form shows the machine; the chip says when it is off.
    await openAdd(page);
    for (const [answer, chip, offShown] of [
      ['on', 'Device connection: Connected', false],
      ['off', 'Device connection: Connected, off', true],
    ] as const) {
      await chooseMethod(page, 'V60');
      await connectSanremo(page, answer);
      await chooseMethod(page, 'Sanremo');
      await expect(machine).toBeVisible();
      await expect(deviceChip(page)).toHaveAccessibleName(chip);
      await shown(deviceChip(page).getByText('off', { exact: true }), offShown);
    }

    // An error answer or none at all: the form says so, and the group of the machine says it cannot be
    // reached instead of offering what to choose.
    for (const answer of ['http-error', 'unreachable'] as const) {
      await chooseMethod(page, 'V60');
      await connectSanremo(page, answer);
      await pickMethod(page, 'Sanremo');
      const alert = page.getByRole('alertdialog', { name: /^Care/ });
      await expect(alert).toContainText(
        'The connection to the Sanremo YOU machine could not be established.',
      );
      await alert.getByRole('button', { name: 'Ok' }).click();
      await expectMethodChosen(page, 'Sanremo');
      await expect(machine).toBeVisible();
      await expect(
        machine.getByText('Not reachable', { exact: true }),
      ).toBeVisible();
      await expect(
        machine.getByRole('radiogroup', { name: 'Mode' }),
      ).toHaveCount(0);
      await expect(deviceChip(page)).toHaveAccessibleName(
        'Device connection: Disconnected',
      );
    }
  });

  test('the chip of a newly chosen machine says disconnected until the machine answered', async ({
    page,
  }) => {
    await page.clock.install({ time: BREW_TEST_START });
    await connectSanremo(page, 'on');
    await startWithFirstBrew(page, BREW_TEST_START, (data) => {
      addSanremo(data);
      addSanremo(data, 'Sanremo 2', '0b6f3c1e-2a7d-4f55-9a3e-5c8d1e2f3a42');
    });
    // The spinner of the check hides the form from the accessibility tree, the attribute not.
    const chipName = page.locator('brew-device-chip ion-chip');

    await openAdd(page);
    for (const answer of ['on', 'unreachable'] as const) {
      await connectSanremo(page, 'on');
      await chooseMethod(page, 'Sanremo');
      await expect(deviceChip(page)).toHaveAccessibleName(
        'Device connection: Connected',
      );

      // Coming from a connected machine, the check of the next one starts from disconnected.
      let release!: () => void;
      await connectSanremo(
        page,
        answer,
        new Promise<void>((resolve) => (release = resolve)),
      );
      const asked = page.waitForRequest(/\/api\/runtime$/);
      await pickMethod(page, 'Sanremo 2');
      await asked;
      await expect(chipName).toHaveAttribute(
        'aria-label',
        'Device connection: Disconnected',
      );
      await expect(chipName).toHaveClass(/machine-disconnected/);

      release();
      if (answer === 'unreachable') {
        const alert = page.getByRole('alertdialog', { name: /^Care/ });
        await alert.getByRole('button', { name: 'Ok' }).click();
      }
      await expectMethodChosen(page, 'Sanremo 2');
      await expect(deviceChip(page)).toHaveAccessibleName(
        answer === 'on'
          ? 'Device connection: Connected'
          : 'Device connection: Disconnected',
      );
    }
  });
});

test('the Sanremo YOU starts a program, and with YOUmod a place 1–16 chosen in its own sheet', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await connectSanremo(page, 'on');
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    addSanremo(data);
  });
  await openAdd(page);
  await chooseMethod(page, 'Sanremo');

  // Only recorded, the shot is started at the machine.
  const main = page
    .getByRole('region', { name: 'Brewing' })
    .getByRole('button')
    .last();
  await expect(main).toHaveAccessibleName('Wait for the machine, Sanremo YOU');

  // The standard firmware: the keys and manual, no place.
  await page.getByRole('radio', { name: 'Control' }).click();
  await expect(main).toHaveAccessibleName('Start, P1');
  const program = page.getByRole('button', { name: /^Program/ });
  await expect(program).toHaveAccessibleName('Program, P1');
  await program.click();
  // The dialog role sits in the shadow root of ion-modal and its content is slotted, so the
  // radios are found on the page: one sheet is open at a time.
  for (const name of ['P1', 'P2', 'P3', 'Manual']) {
    await expect(page.getByRole('radio', { name })).toBeVisible();
  }
  await expect(page.getByRole('radio', { name: /^Place/ })).toHaveCount(0);
  await page.getByRole('radio', { name: /^P2/ }).click();
  await expect(program).toHaveAccessibleName('Program, P2');
  await expect(main).toHaveAccessibleName('Start, P2');

  // YOUmod reports itself in the runtime: a place is offered and chosen in its own sheet.
  await chooseMethod(page, 'V60');
  await connectSanremo(page, 'youmod');
  await chooseMethod(page, 'Sanremo');
  await program.click();
  await page.getByRole('radio', { name: /^Place/ }).click();
  const places = page.getByRole('dialog', { name: 'Choose a place' });
  await expect(places).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Built-in places' }).getByRole('radio'),
  ).toHaveCount(11);
  await page
    .getByRole('radio', {
      name: 'Place 12, own place, starts only from the app',
    })
    .click();
  await expect(places).toHaveCount(0);
  await expect(program).toHaveAccessibleName('Program, Place');
  await expect(main).toHaveAccessibleName('Start, place 12');
  await expect(
    page.getByRole('button', {
      name: 'Place 12, own place, starts only from the app, change',
    }),
  ).toBeVisible();
});

test('the parameters of a method hide its fields but keep graph and timer until another method is chosen', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    const global = globalParameters(data);
    global.pressure_profile = true;
    global.coffee_type = true;
    global.vessel = true;
    addCustomMethod(data, (parameters) => {
      for (const name of [
        'pressure_profile',
        'brew_temperature_time',
        'brew_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_quantity',
        'coffee_type',
        'coffee_concentration',
        'rating',
        'note',
        'set_custom_brew_time',
        'attachments',
        'tds',
        'brew_beverage_quantity',
        'vessel',
      ] as const) {
        parameters[name] = false;
      }
    });
  });

  const expectOwnParameters = async () => {
    for (const name of ['Brew profile', 'Coffee Type']) {
      await expect(brewField(page, name), name).toHaveCount(0);
    }
    await expect(vesselField(page)).toHaveCount(0);
    // Without any timed field the graph and the timer stay with the devices.
    await expect(button(page, 'Start timer')).toBeVisible();
    await expect(button(page, 'Choose reference curve')).toBeVisible();
    await expect(button(page, 'Brew options')).toBeVisible();
  };
  const expectGlobalParameters = async () => {
    await expect(button(page, 'Start timer')).toBeVisible();
    // The suggestion fields in the stored order: profile and vessel of the
    // recipe, the coffee type after the time.
    await expectAbove(page, [
      vesselField(page),
      brewField(page, 'Brew profile'),
      brewField(page, 'Brew time'),
      brewField(page, 'Coffee Type'),
    ]);
  };

  await openAdd(page);
  await chooseMethod(page, 'Kalita Wave');
  await expect(
    page.getByRole('button', { name: 'Preparation, Kalita Wave' }),
  ).toBeVisible();
  await expectOwnParameters();
  await chooseMethod(page, 'V60');
  await expectGlobalParameters();
  await chooseMethod(page, 'Kalita Wave');
  await expectOwnParameters();
  // The form opened with the V60, used last.
  await cancelForm(page, true);

  await openForm(page, () => brewAction(page, 'Edit'));
  await expectGlobalParameters();
  await chooseMethod(page, 'Kalita Wave');
  await expectOwnParameters();
  await chooseMethod(page, 'V60');
  await expectGlobalParameters();
});

test('the profile alone shows its field with the graph, without the time', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    const global = globalParameters(data);
    global.pressure_profile = true;
    global.brew_time = false;
    global.coffee_blooming_time = false;
  });

  await openAddBrew(page);
  await expectNoSections(page);
  // The graph and the timer stay with the devices.
  await expect(button(page, 'Choose reference curve')).toBeVisible();
  await expect(button(page, 'Start timer')).toBeVisible();
  await expect(brewField(page, 'Bloom Time / Pre-infusion')).toHaveCount(0);
  await expect(brewField(page, 'Brew profile')).toBeVisible();
});
