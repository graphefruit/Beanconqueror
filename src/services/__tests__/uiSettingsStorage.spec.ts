import { TestBed } from '@angular/core/testing';

import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import { Settings } from '../../classes/settings/settings';
import { EXPERIENCE_MODE_ENUM } from '../../enums/settings/experienceMode';
import { ISettings } from '../../interfaces/settings/iSettings';
import { beanCardSource } from '../../stores/beans/bean-field-rows-rules';
import { brewCardSource } from '../../stores/brews/brew-card-rules';
import {
  DEFAULT_BREW_FIELD_ORDER,
  newInstallBrewOrder,
  readBrewFieldOrder,
  StoredBrewOrder,
} from '../../stores/brews/brew-field-order-rules';
import { cardLevelSections } from '../../stores/core/card-level-rules';
import { jsonCopy } from '../../stores/core/read-only';
import {
  newInstallationSettings,
  withPatch,
} from '../../stores/settings/settings-rules';
import { createLegacyData } from '../../test-utils/legacy-data-fixture';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

function entries(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    config: { uuid: `${prefix}-${i}`, unix_timestamp: 1600000000 + i },
    note: `${prefix} ${i}`,
  }));
}

/** Stands in for UIStorage; values are copied like IndexedDB does. */
function createStorage(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(
    Object.entries(structuredClone(initial)),
  );
  const storage = {
    data,
    failingReads: new Set<string>(),
    get: (key: string) =>
      Promise.resolve(data.has(key) ? structuredClone(data.get(key)) : null),
    getOrFail: (key: string) =>
      storage.failingReads.has(key)
        ? Promise.reject(new Error('read failed'))
        : Promise.resolve(
            data.has(key) ? structuredClone(data.get(key)) : null,
          ),
    set: (key: string, value: unknown) => {
      data.set(key, structuredClone(value));
      return Promise.resolve(true);
    },
  };
  return storage;
}

async function startSettingsStorage(
  storage: ReturnType<typeof createStorage>,
): Promise<UISettingsStorage> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      UISettingsStorage,
      { provide: UIStorage, useValue: storage },
      {
        provide: UILog,
        useValue: {
          log: () => undefined,
          info: () => undefined,
          error: () => undefined,
        },
      },
    ],
  });
  const settingsStorage = TestBed.inject(UISettingsStorage);
  await settingsStorage.initializeStorage();
  await settingsStorage.storageReady();
  return settingsStorage;
}

function storedExperienceMode(
  storage: ReturnType<typeof createStorage>,
): string {
  const stored = storage.data.get('SETTINGS') as {
    user: { experience_mode: string };
  }[];
  return stored[0].user.experience_mode;
}

describe('UISettingsStorage experience mode for created settings', () => {
  afterEach(() => {
    UISettingsStorage.instance = undefined;
  });

  it('stores the beginner mode on a new installation', async () => {
    const storage = createStorage({
      VERSION: [{ updatedDataVersions: [] }],
    });

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.BEGINNER,
    );
    expect(storedExperienceMode(storage)).toBe(EXPERIENCE_MODE_ENUM.BEGINNER);
    expect(settingsStorage.isModeHintPending()).toBeFalse();
  });

  it('keeps the advanced mode when only the settings are missing', async () => {
    const storage = createStorage({
      BREWS: entries('brew', 1203),
      BEANS: entries('bean', 40),
    });

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.ADVANCED,
    );
    expect(storedExperienceMode(storage)).toBe(EXPERIENCE_MODE_ENUM.ADVANCED);
    // The app chose the mode, so the note about it is still to be shown.
    expect(settingsStorage.isModeHintPending()).toBeTrue();
    expect(
      (
        storage.data.get('SETTINGS') as {
          user: { mode_hint_pending: boolean };
        }[]
      )[0].user.mode_hint_pending,
    ).toBeTrue();
  });

  it('shows the welcome on a new installation only', async () => {
    const fresh = await startSettingsStorage(createStorage());
    expect(fresh.getSettings().welcome_page_showed).toBeFalse();

    const used = createStorage({ BREWS: entries('brew', 3) });
    const settingsStorage = await startSettingsStorage(used);

    // Only the settings went missing: the app was set up before.
    expect(settingsStorage.getSettings().welcome_page_showed).toBeTrue();
    expect(
      (used.data.get('SETTINGS') as { welcome_page_showed: boolean }[])[0]
        .welcome_page_showed,
    ).toBeTrue();
  });

  it('keeps the advanced mode when data updates already ran', async () => {
    const storage = createStorage({
      VERSION: [{ updatedDataVersions: ['UPDATE_1', 'UPDATE_2'] }],
    });

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.ADVANCED,
    );
  });

  it('keeps the advanced mode when existing data cannot be read', async () => {
    const storage = createStorage();
    storage.failingReads.add('BREWS');

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.ADVANCED,
    );
  });

  it('does the same when the storage is initialized again', async () => {
    const storage = createStorage();
    const settingsStorage = await startSettingsStorage(storage);
    storage.data.delete('SETTINGS');
    storage.data.set('BREWS', entries('brew', 3));

    await settingsStorage.reinitializeStorage();

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.ADVANCED,
    );
    expect(storedExperienceMode(storage)).toBe(EXPERIENCE_MODE_ENUM.ADVANCED);
  });

  it('keeps the display on while brewing in created settings', async () => {
    const storage = createStorage({
      VERSION: [{ updatedDataVersions: [] }],
    });

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().wake_lock).toBeTrue();
    expect(
      (storage.data.get('SETTINGS') as { wake_lock: boolean }[])[0].wake_lock,
    ).toBeTrue();
  });

  it('sorts the brew fields of created settings by topic', async () => {
    const storage = createStorage({
      VERSION: [{ updatedDataVersions: [] }],
    });

    const settingsStorage = await startSettingsStorage(storage);

    const stored = (
      storage.data.get('SETTINGS') as { brew_order: StoredBrewOrder }[]
    )[0].brew_order;
    expect(stored).toEqual(jasmine.objectContaining(newInstallBrewOrder()));
    expect(
      readBrewFieldOrder(settingsStorage.getSettings().brew_order),
    ).toEqual([...DEFAULT_BREW_FIELD_ORDER]);
    expect(settingsStorage.getSettings().brew_order.getLabel('note')).toBe(
      'BREW_DATA_NOTES',
    );
  });

  // What the sync compares a new device with: nothing more is stored.
  it('stores the values newInstallationSettings names on a new installation', async () => {
    const storage = createStorage({
      VERSION: [{ updatedDataVersions: [] }],
    });

    await startSettingsStorage(storage);

    const stored = (
      storage.data.get('SETTINGS') as Record<string, unknown>[]
    )[0];
    const expected = jsonCopy(
      withPatch<ISettings>(new Settings(), newInstallationSettings()),
    );
    for (const key of Object.keys(newInstallationSettings())) {
      expect(stored[key]).withContext(key).toEqual(expected[key]);
    }
  });

  it('leaves the switches of prefilling and repeating alone when settings are stored or only went missing', async () => {
    const lists = (settings: Settings) => [
      settings.manage_parameters.set_last_coffee_brew,
      settings.default_last_coffee_parameters.brew_time,
      settings.repeat_coffee_parameters.rating,
      settings.repeat_coffee_parameters.note,
    ];
    const before = lists(new Settings());

    for (const stored of [
      { SETTINGS: [jsonCopy(new Settings())], BREWS: entries('brew', 3) },
      { SETTINGS: [{}], BREWS: entries('brew', 3) },
      { BREWS: entries('brew', 3) },
    ]) {
      const settings = await startSettingsStorage(createStorage(stored));

      expect(lists(settings.getSettings())).toEqual(before);
    }
  });

  /** How many values a brew card and a bean card have of their own in standard. */
  const inStandard = (settings: Settings) =>
    [
      cardLevelSections(brewCardSource(settings, false)),
      cardLevelSections(beanCardSource(settings)),
    ].map(
      (sections) => sections.find(({ group }) => group === 'standard')?.count,
    );

  it('starts with cards that have room left, on a new installation only', async () => {
    const fresh = await startSettingsStorage(createStorage());
    expect(inStandard(fresh.getSettings())).toEqual([5, 5]);

    for (const stored of [
      { SETTINGS: [jsonCopy(new Settings())], BREWS: entries('brew', 3) },
      { SETTINGS: [{}], BREWS: entries('brew', 3) },
      { BREWS: entries('brew', 3) },
    ]) {
      const used = await startSettingsStorage(createStorage(stored));

      expect(inStandard(used.getSettings())).toEqual([9, 7]);
    }
  });

  it('takes the cards of an old backup as before, whatever a new installation starts with', async () => {
    const storage = createStorage();
    const settingsStorage = await startSettingsStorage(storage);
    const { visible_list_view_parameters, ...backup } = jsonCopy(
      new Settings(),
    );
    delete backup.bean_visible_list_view_parameters.cost;
    storage.data.set('SETTINGS', [backup]);

    await settingsStorage.reinitializeStorage();

    const settings = settingsStorage.getSettings();
    // What it leaves out is filled in as the versions before would.
    expect(jsonCopy(settings.visible_list_view_parameters)).toEqual(
      visible_list_view_parameters,
    );
    expect(settings.bean_visible_list_view_parameters.cost).toBeTrue();
    expect(inStandard(settings)).toEqual([9, 7]);
  });

  // Brews without settings: the order stays as the parts give it, and the
  // first sorting still saves a backup first (no flat list is stored yet).
  it('leaves the brew fields unsorted when only the settings are missing', async () => {
    const storage = createStorage({ BREWS: entries('brew', 3) });

    const settings = (await startSettingsStorage(storage)).getSettings();

    expect(settings.brew_order.fields).toBeUndefined();
    expect(
      (storage.data.get('SETTINGS') as { brew_order: StoredBrewOrder }[])[0]
        .brew_order.fields,
    ).toBeUndefined();
  });

  it('keeps the order of the brew fields of stored settings', async () => {
    const before = { ...new OrderBrewParameter().before, note: 3 };
    const storage = createStorage({
      SETTINGS: [{ brew_order: { ...new OrderBrewParameter(), before } }],
      BREWS: entries('brew', 3),
    });

    const settings = (await startSettingsStorage(storage)).getSettings();

    expect(settings.brew_order.fields).toBeUndefined();
    expect(settings.brew_order.before).toEqual(before);
  });

  it('keeps the display setting of stored settings, also when it is missing', async () => {
    const storage = createStorage({
      SETTINGS: [{ wake_lock: false }],
      BREWS: entries('brew', 3),
    });
    expect(
      (await startSettingsStorage(storage)).getSettings().wake_lock,
    ).toBeFalse();

    const older = createStorage({ SETTINGS: [{}], BREWS: entries('brew', 3) });
    expect(
      (await startSettingsStorage(older)).getSettings().wake_lock,
    ).toBeFalse();
  });

  it('leaves stored settings with a profile as they are', async () => {
    const storage = createStorage({
      SETTINGS: [
        {
          user: {
            experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
            nickname: '',
            whats_new_seen: '',
            mode_hint_pending: false,
          },
        },
      ],
      BREWS: entries('brew', 3),
    });

    const settingsStorage = await startSettingsStorage(storage);

    expect(settingsStorage.getSettings().user.experience_mode).toBe(
      EXPERIENCE_MODE_ENUM.BEGINNER,
    );
    expect(settingsStorage.isModeHintPending()).toBeFalse();
  });
});

describe('UISettingsStorage after an update from 8.8', () => {
  afterEach(() => {
    UISettingsStorage.instance = undefined;
  });

  for (const tracking of [true, false]) {
    it(`keeps caffeine tracking ${tracking ? 'on' : 'off'}`, async () => {
      const legacy = createLegacyData({ brews: 3, beans: 1 });
      legacy.SETTINGS[0].track_caffeine_consumption = tracking;
      const storage = createStorage(legacy);

      const settingsStorage = await startSettingsStorage(storage);

      expect(settingsStorage.getSettings().track_caffeine_consumption).toBe(
        tracking,
      );
      expect(
        (
          storage.data.get('SETTINGS') as {
            track_caffeine_consumption: boolean;
          }[]
        )[0].track_caffeine_consumption,
      ).toBe(tracking);
    });
  }
});
