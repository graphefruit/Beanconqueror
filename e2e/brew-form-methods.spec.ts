import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  BEVERAGE,
  BREW_TEST_START,
  brewAction,
  brewField,
  openAddBrewWithoutTime,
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
 * today: which sections, fields, scale buttons, toolbar entries and device indicators a filter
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
/** The machine group of the form, named with a comma where it shows a dot. */
const SANREMO_GROUP = 'Machine, Sanremo YOU';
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

/** Expects the field to be laid out in the section below the heading. */
async function expectInSection(
  page: Page,
  field: Locator,
  section: 'Before brewing' | 'While brewing' | 'After brewing',
): Promise<void> {
  const order = ['Before brewing', 'While brewing', 'After brewing'];
  const fieldTop = await top(field);
  expect(fieldTop).toBeGreaterThan(await top(heading(page, section)));
  const next = order[order.indexOf(section) + 1];
  if (next && (await heading(page, next).count()) > 0) {
    expect(fieldTop).toBeLessThan(await top(heading(page, next)));
  }
}

type Kind = 'filter' | 'espresso' | 'sanremo';

/**
 * What the form shows for a kind of method. The first drip time is switched on globally, which
 * shows it for espresso only.
 */
async function expectMethodView(page: Page, kind: Kind): Promise<void> {
  const espresso = kind !== 'filter';
  for (const section of ['Before brewing', 'While brewing', 'After brewing']) {
    await expect(heading(page, section), section).toBeVisible();
  }

  // Espresso is brewed by the beverage quantity, with a first drip time and the brew time from
  // the first drip on.
  await shown(brewField(page, WATER), !espresso);
  await expect(brewField(page, BEVERAGE)).toBeVisible();
  await shown(brewField(page, 'First drip time'), espresso);
  await shown(page.getByText(/Coffee Brew Time:/), espresso);

  // The scale fills the dose, the water and the beverage quantity.
  await expect(button(page, 'Set grind dose from scale')).toBeVisible();
  await shown(button(page, 'Set brew water quantity from scale'), !espresso);
  await expect(button(page, 'Set beverage quantity from scale')).toBeVisible();

  // The graph shows the pressure series for espresso only.
  await expect(button(page, 'Weight')).toBeVisible();
  await expect(button(page, 'Temperature')).toBeVisible();
  await shown(button(page, 'Pressure'), espresso);
  await expect(button(page, 'Choose reference graph')).toBeVisible();
  await expect(button(page, 'Maximize flow graph')).toBeVisible();
  await expect(button(page, 'Maximize controls')).toHaveCount(0);

  // The toolbar: the web build's scale cannot be tared.
  await expect(button(page, 'Brew options')).toBeVisible();
  await expect(button(page, 'Tare scale')).toHaveCount(0);

  // A connected machine gets its own section between "Before brewing" and "While brewing"; the
  // toolbar shows its connection in the add and the edit form alike.
  const sanremo = kind === 'sanremo';
  await shown(heading(page, SANREMO_GROUP), sanremo);
  await shown(page.getByRole('radiogroup', { name: 'Mode' }), sanremo);
  if (sanremo) {
    // A new brew only records until the program is chosen.
    await expect(
      page.getByRole('radio', { name: 'Record only' }),
    ).toBeChecked();
    expect(await top(heading(page, SANREMO_GROUP))).toBeGreaterThan(
      await top(heading(page, 'Before brewing')),
    );
    expect(await top(heading(page, SANREMO_GROUP))).toBeLessThan(
      await top(heading(page, 'While brewing')),
    );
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
 * Leaves a new brew without saving. It asks first when its method is another than the one it
 * opened with.
 */
async function cancelForm(page: Page, asks: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Cancel' }).click();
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
      .getByRole('button', { name: 'Add brew' })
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

  // A new brew opens with the method that sorts first.
  await openAdd(page);
  await expect(
    page.getByRole('button', { name: 'Preparation method, Portafilter' }),
  ).toBeVisible();
  await expectMethodView(page, 'espresso');
  await chooseMethod(page, 'V60');
  await expectMethodView(page, 'filter');
  // Its radio tells the machine, which the entry shows as an icon.
  await chooseMethod(page, 'Sanremo', 'Sanremo, connected to Sanremo YOU');
  await expectMethodView(page, 'sanremo');
  await chooseMethod(page, 'V60');
  await expectMethodView(page, 'filter');
  await cancelForm(page, true);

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
    const machine = heading(page, SANREMO_GROUP);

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

    // An error answer or none at all: the form says so and leaves the machine out.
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
      await expect(machine).toHaveCount(0);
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

  // The standard firmware: the keys and manual, no place.
  await page.getByRole('radio', { name: 'Control' }).click();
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
  await expect(
    page.getByRole('button', {
      name: 'Place 12, own place, starts only from the app, change',
    }),
  ).toBeVisible();
});

test('the parameters of a method hide its sections and suggestion fields until another method is chosen', async ({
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
    await expect(heading(page, 'Before brewing')).toBeVisible();
    await expect(heading(page, 'While brewing')).toHaveCount(0);
    await expect(heading(page, 'After brewing')).toHaveCount(0);
    for (const name of ['Profile', 'Vessel name', 'Coffee Type']) {
      await expect(brewField(page, name), name).toHaveCount(0);
    }
    // Without "While brewing" there is no graph and no timer.
    await expect(button(page, 'Start timer')).toHaveCount(0);
    await expect(button(page, 'Choose reference graph')).toHaveCount(0);
    await expect(button(page, 'Brew options')).toBeVisible();
  };
  const expectGlobalParameters = async () => {
    await expect(heading(page, 'While brewing')).toBeVisible();
    await expect(heading(page, 'After brewing')).toBeVisible();
    await expect(button(page, 'Start timer')).toBeVisible();
    // The suggestion fields: profile and vessel before brewing, coffee type after it.
    await expectInSection(page, brewField(page, 'Profile'), 'Before brewing');
    await expectInSection(
      page,
      brewField(page, 'Vessel name'),
      'Before brewing',
    );
    await expect(brewField(page, 'Vessel weight')).toBeVisible();
    await expectInSection(
      page,
      brewField(page, 'Coffee Type'),
      'After brewing',
    );
  };

  // Kalita Wave sorts before the V60, so a new brew opens with it.
  await openAdd(page);
  await expect(
    page.getByRole('button', { name: 'Preparation method, Kalita Wave' }),
  ).toBeVisible();
  await expectOwnParameters();
  await chooseMethod(page, 'V60');
  await expectGlobalParameters();
  await chooseMethod(page, 'Kalita Wave');
  await expectOwnParameters();
  await cancelForm(page, false);

  await openForm(page, () => brewAction(page, 'Edit'));
  await expectGlobalParameters();
  await chooseMethod(page, 'Kalita Wave');
  await expectOwnParameters();
  await chooseMethod(page, 'V60');
  await expectGlobalParameters();
});

test('the profile alone shows "While brewing", though its field is laid out before brewing', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    const global = globalParameters(data);
    global.pressure_profile = true;
    global.brew_time = false;
    global.coffee_blooming_time = false;
  });

  // Without the brew time a new brew asks once to show it.
  await openAddBrewWithoutTime(page, 'Not now');
  await expect(heading(page, 'While brewing')).toBeVisible();
  // The section has the graph only.
  await expect(button(page, 'Choose reference graph')).toBeVisible();
  await expect(button(page, 'Start timer')).toHaveCount(0);
  await expect(brewField(page, 'Bloom Time / Pre-infusion')).toHaveCount(0);
  await expectInSection(page, brewField(page, 'Profile'), 'Before brewing');
});
