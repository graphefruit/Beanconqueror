import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Brew } from '../../classes/brew/brew';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  applyPatch,
  newInstallationSettings,
} from '../../stores/settings/settings-rules';
import { MemoryDatabase } from '../../test-utils/memory-database';
import { BrewReferencesService } from '../brewReferences/brew-references.service';
import { ChangeTrackingMigrationService } from '../changeTracking/change-tracking-migration.service';
import { DuplicateEntriesMigrationService } from '../changeTracking/duplicate-entries-migration.service';
import { DATA_UPDATES } from '../dataUpdates/data-update-rules';
import { UIAlert } from '../uiAlert';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIUpdate } from '../uiUpdate';
import { UiVersionStorage } from '../uiVersionStorage';

/** Runs one data update, as the start-up check does. */
function runUpdate(_uiUpdate: UIUpdate, _version: string): Promise<boolean> {
  return (
    _uiUpdate as unknown as {
      __updateDataVersion(_version: string): Promise<boolean>;
    }
  ).__updateDataVersion(_version);
}

type Stored = Record<string, any>;

function plain<T>(_instance: T): Stored {
  return JSON.parse(JSON.stringify(_instance)) as Stored;
}

/**
 * Settings as the versions before UPDATE_1 stored them: the switches of the
 * brew parameters on the settings themselves and an order of the brew
 * parameters without the ones added since.
 */
function settingsBeforeUpdate1(): Stored {
  const settings = plain(new Settings());
  settings.brew_order.before = {
    bean_type: 1,
    grind_weight: 2,
    mill: 3,
    grind_size: 4,
    mill_timer: 5,
    mill_speed: 6,
    method_of_preparation: 7,
    brew_temperature: 8,
    pressure_profile: 9,
  };
  settings.brew_order.after = {
    coffee_type: 1,
    coffee_concentration: 2,
    brew_quantity: 3,
    rating: 4,
    note: 5,
    set_custom_brew_time: 6,
    attachments: 7,
  };
  Object.assign(settings, {
    brew_time: true,
    grind_size: false,
    grind_weight: true,
    mill_speed: false,
    pressure_profile: false,
    brew_temperature: true,
    note: false,
    rating: true,
    tds: true,
    brew_beverage_quantity: false,
  });
  for (const key of ['method_of_preparation', 'bean_type', 'mill']) {
    settings.manage_parameters[key] = false;
  }
  settings.default_last_coffee_parameters.method_of_preparation = false;
  return settings;
}

describe('UIUpdate on the settings, preparations and brews of old versions', () => {
  let database: MemoryDatabase;
  let settings: Stored;
  let uiUpdate: UIUpdate;

  beforeEach(() => {
    database = new MemoryDatabase();
    settings = plain(new Settings());
    TestBed.configureTestingModule({
      providers: [
        ...database.providers(),
        UIUpdate,
        { provide: UIMillStorage, useValue: { getAllEntries: () => [] } },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => settings,
            saveSettings: () => Promise.resolve(true),
          },
        },
        { provide: UiVersionStorage, useValue: {} },
        { provide: ChangeTrackingMigrationService, useValue: {} },
        { provide: DuplicateEntriesMigrationService, useValue: {} },
        {
          provide: BrewReferencesService,
          useValue: { addStandardMill: () => Promise.resolve(true) },
        },
        { provide: Platform, useValue: { is: () => false } },
        { provide: ModalController, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIHelper, useValue: {} },
      ],
    });
    uiUpdate = TestBed.inject(UIUpdate);
  });

  /** Stores the collections, reads them as a start does and runs the update. */
  async function update(
    version: string,
    stored: { PREPARATION?: Stored[]; BREWS?: Stored[] } = {},
  ) {
    database.values.set('BEANS', []);
    database.values.set(
      'PREPARATION',
      structuredClone(stored.PREPARATION ?? []),
    );
    database.values.set('BREWS', structuredClone(stored.BREWS ?? []));
    await TestBed.inject(UIBeanStorage).initializeStorage();
    await TestBed.inject(UIPreparationStorage).initializeStorage();
    await TestBed.inject(UIBrewStorage).initializeStorage();
    expect(await runUpdate(uiUpdate, version)).toBeTrue();
  }

  function preparation(uuid: string, type: string): Stored {
    const prep = plain(new Preparation());
    delete prep.style_type;
    return { ...prep, type, config: { uuid, unix_timestamp: 1 } };
  }

  function brew(uuid: string, preparationUuid: string, fields: Stored): Stored {
    return {
      ...plain(new Brew()),
      config: { uuid, unix_timestamp: 1 },
      method_of_preparation: preparationUuid,
      ...fields,
    };
  }

  function storedBrew(uuid: string): Stored {
    return (database.values.get('BREWS') as Stored[]).find(
      (b) => b.config.uuid === uuid,
    );
  }

  it('UPDATE_1 takes the brew quantity of an espresso as its beverage quantity when none was entered', async () => {
    await update('UPDATE_1', {
      PREPARATION: [preparation('espresso', 'PORTAFILTER')],
      BREWS: [
        brew('shot', 'espresso', {
          brew_quantity: 36,
          brew_quantity_type: 'GR',
          brew_beverage_quantity: 0,
        }),
        brew('weighed', 'espresso', {
          brew_quantity: 36,
          brew_quantity_type: 'GR',
          brew_beverage_quantity: 40,
          brew_beverage_quantity_type: 'GR',
        }),
      ],
    });

    expect(storedBrew('shot').brew_beverage_quantity).toBe(36);
    expect(storedBrew('shot').brew_beverage_quantity_type).toBe('GR');
    expect(storedBrew('weighed').brew_beverage_quantity).toBe(40);
  });

  it('UPDATE_1 leaves the beverage quantity of brews that are no espresso empty', async () => {
    await update('UPDATE_1', {
      PREPARATION: [preparation('pour-over', 'V60')],
      BREWS: [
        brew('filter', 'pour-over', {
          brew_quantity: 250,
          brew_beverage_quantity: 0,
        }),
      ],
    });

    expect(storedBrew('filter').brew_beverage_quantity).toBe(0);
  });

  it('UPDATE_1 gives every preparation the kind of brewing of its type', async () => {
    await update('UPDATE_1', {
      PREPARATION: [
        preparation('espresso', 'PORTAFILTER'),
        preparation('pour-over', 'V60'),
      ],
    });

    const [espresso, pourOver] = database.values.get('PREPARATION') as Stored[];
    expect(espresso.style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
    expect(pourOver.style_type).toBe(PREPARATION_STYLE_TYPE.POUR_OVER);
  });

  it('UPDATE_1 adds TDS, beverage quantity and the preparation tool at the end of the brew parameter order', async () => {
    settings = settingsBeforeUpdate1();

    await update('UPDATE_1');

    expect(settings.brew_order.after.tds).toBe(8);
    expect(settings.brew_order.after.brew_beverage_quantity).toBe(9);
    expect(settings.brew_order.before.method_of_preparation_tool).toBe(10);
    // The order the user chose stays.
    expect(settings.brew_order.after.coffee_type).toBe(1);
    expect(settings.brew_order.before.mill).toBe(3);
  });

  it('UPDATE_1 keeps which brew parameters were switched on, and always shows preparation, bean and grinder', async () => {
    settings = settingsBeforeUpdate1();

    await update('UPDATE_1');

    expect(settings.manage_parameters).toEqual(
      jasmine.objectContaining({
        brew_time: true,
        grind_size: false,
        grind_weight: true,
        mill_speed: false,
        pressure_profile: false,
        brew_temperature: true,
        note: false,
        rating: true,
        tds: true,
        brew_beverage_quantity: false,
        method_of_preparation: true,
        bean_type: true,
        mill: true,
      }),
    );
    expect(
      settings.default_last_coffee_parameters.method_of_preparation,
    ).toBeTrue();
    for (const moved of ['brew_time', 'grind_size', 'tds', 'note', 'rating']) {
      expect(moved in settings)
        .withContext(moved)
        .toBeFalse();
    }
  });

  it('UPDATE_1 leaves an order of the brew parameters that has them all as it is', async () => {
    const order = structuredClone(settings.brew_order);

    await update('UPDATE_1');

    expect(settings.brew_order).toEqual(order);
  });

  it('UPDATE_3 removes the switch of the old analytics', async () => {
    settings.analytics = true;

    await update('UPDATE_3');

    expect('analytics' in settings).toBeFalse();
  });

  it('UPDATE_5 adds water, bean weight and vessel after the last parameter before the brew, also for each preparation', async () => {
    settings = settingsBeforeUpdate1();
    settings.brew_order.before.method_of_preparation_tool = 10;
    const prep = preparation('espresso', 'PORTAFILTER');
    prep.brew_order = structuredClone(settings.brew_order);

    await update('UPDATE_5', { PREPARATION: [prep] });

    const expected = { water: 11, bean_weight_in: 12, vessel: 13 };
    expect(settings.brew_order.before).toEqual(
      jasmine.objectContaining(expected),
    );
    const [storedPrep] = database.values.get('PREPARATION') as Stored[];
    expect(storedPrep.brew_order.before).toEqual(
      jasmine.objectContaining({ ...expected, method_of_preparation: 7 }),
    );
  });

  it('UPDATE_5 leaves an order that has water already as it is', async () => {
    const order = structuredClone(settings.brew_order);

    await update('UPDATE_5');

    expect(settings.brew_order).toEqual(order);
  });

  it('UPDATE_7 turns the rating steps written as text into a number', async () => {
    settings.brew_rating_steps = '2';

    await update('UPDATE_7');

    expect(settings.brew_rating_steps).toBe(2);
  });

  it('UPDATE_8 rates in whole steps when no steps were set, and asks again about analytics', async () => {
    delete settings.brew_rating_steps;
    settings.bean_rating_steps = null;
    settings.matomo_analytics = true;

    await update('UPDATE_8');

    expect(settings.brew_rating_steps).toBe(1);
    expect(settings.bean_rating_steps).toBe(1);
    expect(settings.matomo_analytics).toBeUndefined();
  });

  it('UPDATE_8 keeps rating steps that were set', async () => {
    settings.brew_rating_steps = 4;
    settings.bean_rating_steps = 2;

    await update('UPDATE_8');

    expect(settings.brew_rating_steps).toBe(4);
    expect(settings.bean_rating_steps).toBe(2);
  });

  it('UPDATE_14 shows the bean photo on brews when the bean image was switched on', async () => {
    settings.brew_display_bean_image = true;

    await update('UPDATE_14');

    expect(settings.brew_display_image_type).toBe(BREW_DISPLAY_IMAGE_TYPE.BEAN);
    expect('brew_display_bean_image' in settings).toBeFalse();
  });

  it('UPDATE_14 keeps the image shown on brews when the bean image was switched off', async () => {
    settings.brew_display_bean_image = false;
    settings.brew_display_image_type = BREW_DISPLAY_IMAGE_TYPE.PREPARATION;

    await update('UPDATE_14');

    expect(settings.brew_display_image_type).toBe(
      BREW_DISPLAY_IMAGE_TYPE.PREPARATION,
    );
    expect('brew_display_bean_image' in settings).toBeFalse();
  });

  it('leaves what a new installation starts with, on which every update runs', async () => {
    const created = new Settings();
    applyPatch(created, newInstallationSettings());
    settings = created;
    const before = plain(created);
    // Later ones change entries alone.
    const ofSettings = DATA_UPDATES.slice(0, DATA_UPDATES.indexOf('UPDATE_16'));

    for (const version of ofSettings) {
      await update(version);
    }

    const after = plain(created);
    for (const key of Object.keys(newInstallationSettings())) {
      expect(after[key]).withContext(key).toEqual(before[key]);
    }
  });
});
