import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { FilesystemWeb } from '@capacitor/filesystem/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { FAILED_DATA_UPDATE_STORAGE_KEY } from '../../classes/changeTracking/localStorageKeys';
import { StorageClass } from '../../classes/storageClass';
import { Version } from '../../classes/version/iVersion';
import { hasLegacyVessel } from '../../stores/vessels/vessel-migration-rules';
import {
  createLegacyBackup,
  createLegacyData,
  LEGACY_OLD_FORMS_BREW_UUID,
  lostEntryFields,
} from '../../test-utils/legacy-data-fixture';
import { createMockTranslateService } from '../../test-utils/mock-services';
import { DATA_UPDATES } from '../dataUpdates/data-update-rules';
import { DeletionJournalService } from '../deletionJournal/deletion-journal.service';
import { DeviceIdentityService } from '../deviceIdentity/device-identity.service';
import { EventQueueService } from '../queueService/queue-service.service';
import { ShareService } from '../shareService/share-service.service';
import { UIAccessoryStorage } from '../uiAccessoryStorage';
import { UIAlert } from '../uiAlert';
import { UIBaristamodeBrewStorage } from '../uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIGraphStorage } from '../uiGraphStorage.service';
import { UIGreenBeanStorage } from '../uiGreenBeanStorage';
import { UILog } from '../uiLog';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UIRoastingMachineStorage } from '../uiRoastingMachineStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';
import { UIUpdate } from '../uiUpdate';
import { UiVersionStorage } from '../uiVersionStorage';
import { UIVesselStorage } from '../uiVesselStorage';
import { UIWaterStorage } from '../uiWaterStorage';

/** The methods of UIFileHelper that change or remove files. */
const FILE_CHANGES = [
  'deleteFile',
  'deleteInternalFile',
  'deleteExternalSharedFile',
  'deleteOldAutomaticBackups',
  'renameInternalFile',
] as const;

/** The methods of the file system that change or remove files. */
const FILE_SYSTEM_CHANGES = ['deleteFile', 'rename', 'copy', 'rmdir'] as const;

/** Behaves like IndexedDB: values are copied when written and read. */
function createDeviceDatabase(_initial: Record<string, unknown>) {
  const data = new Map<string, unknown>(
    Object.entries(structuredClone(_initial)),
  );
  return {
    data,
    database: {
      set: (_key: string, _value: unknown) => {
        data.set(_key, structuredClone(_value));
        return Promise.resolve();
      },
      remove: (_key: string) => {
        data.delete(_key);
        return Promise.resolve();
      },
      get: (_key: string) =>
        Promise.resolve(
          data.has(_key) ? structuredClone(data.get(_key)) : null,
        ),
      forEach: (_cb: (value: unknown, key: string, i: number) => void) => {
        let i = 0;
        for (const [key, value] of data) {
          _cb(structuredClone(value), key, i++);
        }
        return Promise.resolve();
      },
    },
  };
}

const STORAGES = [
  UIBeanStorage,
  UIBrewStorage,
  UIMillStorage,
  UIPreparationStorage,
  UIWaterStorage,
  UIVesselStorage,
  UIAccessoryStorage,
  UIGreenBeanStorage,
  UIRoastingMachineStorage,
  UIGraphStorage,
  UIBaristamodeBrewStorage,
  UISettingsStorage,
  UiVersionStorage,
];

/**
 * An installation storing `_stored`, with the real storages and data
 * updates; `_backup` stands for UIExportImportHelper.writeBackupBeforeMigration.
 */
async function startInstallation(
  _stored: Record<string, unknown>,
  _backup: jasmine.Spy,
  _fileHelper: Record<string, jasmine.Spy> = {},
) {
  const device = createDeviceDatabase(_stored);
  spyOn(device.database, 'set').and.callThrough();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: Storage,
        useValue: { create: () => Promise.resolve(device.database) },
      },
      { provide: EventQueueService, useValue: { dispatch: () => undefined } },
      { provide: TranslateService, useValue: createMockTranslateService() },
      {
        provide: DeviceIdentityService,
        useValue: { getDeviceId: () => 'device-a' },
      },
      {
        provide: DeletionJournalService,
        useValue: {
          record: () => Promise.resolve(),
          forgetExistingEntries: () => Promise.resolve(),
        },
      },
      {
        provide: UILog,
        useValue: {
          log: () => undefined,
          info: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        },
      },
      { provide: UIFileHelper, useValue: _fileHelper },
      {
        provide: UIExportImportHelper,
        useValue: { writeBackupBeforeMigration: _backup },
      },
      { provide: Platform, useValue: { is: () => true } },
      { provide: ModalController, useValue: {} },
      {
        provide: UIAlert,
        useValue: {
          showLoadingSpinner: () => Promise.resolve(),
          hideLoadingSpinner: () => Promise.resolve(),
          setLoadingSpinnerMessage: () => undefined,
          isLoadingSpinnerShown: () => false,
          showConfirmWithYesNoTranslation: () => Promise.resolve('NO'),
        },
      },
      { provide: ShareService, useValue: {} },
    ],
  });
  await TestBed.inject(UIStorage).init();
  for (const type of STORAGES) {
    const storage = TestBed.inject<StorageClass>(type);
    await storage.initializeStorage();
  }
  return device;
}

type Installation = Awaited<ReturnType<typeof startInstallation>>;

describe('The data updates of 9.0', () => {
  beforeEach(() => {
    // Failed writes show an alert; that is not part of these tests.
    spyOn(StorageClass.prototype as any, 'showAlertSafely').and.resolveTo();
  });

  it('change no files: no file is deleted, renamed, moved or copied while they run', async () => {
    // Data of 8.8 with every update up to UPDATE_15 done; the updates of
    // 9.0 have something to do in each collection they touch.
    const legacy = createLegacyData({ brews: 20, beans: 4 });
    legacy.BEANS.push(structuredClone(legacy.BEANS[1]));
    legacy.MILL.push(structuredClone(legacy.MILL[0]));
    const fileHelper: Record<string, jasmine.Spy> = Object.fromEntries(
      FILE_CHANGES.map((_method) => [_method, jasmine.createSpy(_method)]),
    );
    const fileSystem = FILE_SYSTEM_CHANGES.map((_method) =>
      spyOn(FilesystemWeb.prototype, _method).and.rejectWith(
        new Error(`${_method} called`),
      ),
    );
    const writeBackupBeforeMigration = jasmine
      .createSpy('writeBackupBeforeMigration')
      .and.resolveTo(true);
    const device = await startInstallation(
      legacy,
      writeBackupBeforeMigration,
      fileHelper,
    );

    await TestBed.inject(UIUpdate).checkUpdate();

    expect(writeBackupBeforeMigration).toHaveBeenCalledOnceWith(
      'UPDATE_16',
      true,
    );
    const done = (
      device.data.get('VERSION') as { updatedDataVersions: string[] }[]
    )[0].updatedDataVersions;
    expect(done).toEqual(
      jasmine.arrayContaining([
        'UPDATE_16',
        'UPDATE_17',
        'UPDATE_18',
        'UPDATE_19',
        'UPDATE_20',
        'UPDATE_21',
        'UPDATE_22',
      ]),
    );
    for (const method of FILE_CHANGES) {
      expect(fileHelper[method]).withContext(method).not.toHaveBeenCalled();
    }
    for (const [i, spy] of fileSystem.entries()) {
      expect(spy).withContext(FILE_SYSTEM_CHANGES[i]).not.toHaveBeenCalled();
    }
  });
});

describe('The data updates after an import of an 8.x backup', () => {
  it('lose no field of the imported entries', async () => {
    spyOn(StorageClass.prototype as any, 'showAlertSafely').and.resolveTo();
    // The import stores the backup as it was written, then runs the updates.
    const backup = createLegacyBackup();
    const device = await startInstallation(
      backup,
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    await TestBed.inject(UIUpdate).checkUpdate(true);

    const withoutConfig = Object.fromEntries(
      Object.entries(backup).map(([_key, _entries]) => [
        _key,
        _entries.map((_entry: Record<string, any>) =>
          _entry.config
            ? { ..._entry, config: { uuid: _entry.config.uuid } }
            : _entry,
        ),
      ]),
    );
    // The vessel moved into the list of vessels.
    const brew = `BREWS[${LEGACY_OLD_FORMS_BREW_UUID}]`;
    expect(
      lostEntryFields(withoutConfig, Object.fromEntries(device.data)),
    ).toEqual([`${brew}.vessel_name`, `${brew}.vessel_weight`]);
    const vessels = device.data.get('VESSEL') as {
      name: string;
      weight: number;
      config: { uuid: string };
    }[];
    expect(vessels.map(({ name, weight }) => ({ name, weight }))).toEqual([
      { name: 'Carafe', weight: 300.5 },
    ]);
    const stored = (
      device.data.get('BREWS') as {
        vessel?: string;
        config: { uuid: string };
      }[]
    ).find((_brew) => _brew.config.uuid === LEGACY_OLD_FORMS_BREW_UUID);
    expect(stored?.vessel).toBe(vessels[0].config.uuid);
  });
});

describe('The data updates after an import of a backup with shared accessories', () => {
  it('leave the accessories and the brews that name them as they are, and add no list to other brews', async () => {
    spyOn(
      StorageClass.prototype as unknown as {
        showAlertSafely: () => Promise<void>;
      },
      'showAlertSafely',
    ).and.resolveTo();
    const device = await startInstallation(
      createLegacyData({ brews: 1, beans: 1, dataUpdatesDone: 22 }),
      jasmine.createSpy('backup').and.resolveTo(true),
    );
    const backup = createLegacyData({
      brews: 3,
      beans: 1,
      dataUpdatesDone: 22,
    });
    backup.ACCESSORY[0].attachments = ['photo_basket.jpg'];
    const [withShared, withForeignTool] = backup.BREWS;
    withShared.accessories = ['accessory-0', 'deleted-accessory'];
    // The updates store this brew again without the tool nobody has.
    withForeignTool.accessories = ['accessory-1'];
    withForeignTool.method_of_preparation_tools = ['deleted-tool'];

    await TestBed.inject(UIStorage).import(structuredClone(backup));
    for (const type of STORAGES) {
      await TestBed.inject<StorageClass>(type).reinitializeStorage();
    }
    await TestBed.inject(UIUpdate).checkUpdate(true);

    const withoutConfig = (entries: unknown) =>
      (entries as Record<string, unknown>[]).map(
        ({ config: _config, ...fields }) => fields,
      );
    expect(withoutConfig(device.data.get('ACCESSORY'))).toEqual(
      withoutConfig(backup.ACCESSORY),
    );
    const brews = device.data.get('BREWS') as {
      accessories?: string[];
      method_of_preparation_tools: string[];
    }[];
    expect(brews[0].accessories).toEqual(['accessory-0', 'deleted-accessory']);
    expect(brews[1].method_of_preparation_tools).toEqual([]);
    expect(brews[1].accessories).toEqual(['accessory-1']);
    expect(brews.slice(2).some((brew) => 'accessories' in brew)).toBeFalse();
  });
});

describe('The data updates without the list of the done ones, on an iPhone', () => {
  beforeEach(() => {
    spyOn(
      StorageClass.prototype as unknown as {
        showAlertSafely: () => Promise<void>;
      },
      'showAlertSafely',
    ).and.resolveTo();
    // The file plugin takes the two directories of UPDATE_4 for the same
    // folder there. It holds the photos, so moving one changes nothing.
    spyOn(FilesystemWeb.prototype, 'rename').and.resolveTo();
    spyOn(FilesystemWeb.prototype, 'getUri').and.callFake(({ path }) =>
      Promise.resolve({ uri: `file:///var/mobile/Documents/${path}` }),
    );
  });

  it('all run after the import of a backup that has none, although this installation has done them', async () => {
    const device = await startInstallation(
      createLegacyData({ brews: 1, beans: 1, dataUpdatesDone: 22 }),
      jasmine.createSpy('backup').and.resolveTo(true),
    );
    // Its beans keep their photo and their origin in fields of their own.
    const backup = createLegacyData({ brews: 1, beans: 1 });
    Object.assign(backup.BEANS[0], {
      filePath: '/photo_old.jpg',
      attachments: [],
      country: 'Kenya',
      variety: 'SL28',
      processing: 'Washed',
      bean_information: [],
    });
    // A file from before there was the list, as it is prepared for the import.
    backup.VERSION = [];

    await TestBed.inject(UIStorage).import(backup);
    for (const type of STORAGES) {
      await TestBed.inject<StorageClass>(type).reinitializeStorage();
    }
    await TestBed.inject(UIUpdate).checkUpdate(true);

    const [bean] = device.data.get('BEANS') as {
      attachments: string[];
      bean_information: unknown;
    }[];
    expect(bean.attachments).toEqual(['photo_old.jpg']);
    expect(bean.bean_information).toEqual([
      { country: 'Kenya', variety: 'SL28', processing: 'Washed' },
    ]);
    const [version] = device.data.get('VERSION') as Version[];
    expect(version.updatedDataVersions).toEqual([...DATA_UPDATES]);
    // This installation has shown them.
    expect(version.alreadyDisplayedVersions).toEqual(['8.8.0']);
  });

  it('leave every photo a name the app finds at a start that lost the list', async () => {
    const withPhotos = ['BREWS', 'MILL', 'PREPARATION', 'BEANS'];
    const legacy = createLegacyData({ brews: 1, beans: 1, dataUpdatesDone: 0 });
    for (const key of withPhotos) {
      legacy[key][0].attachments = ['photo_x.jpg', '/photo_y.jpg'];
    }
    const device = await startInstallation(
      legacy,
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    await TestBed.inject(UIUpdate).checkUpdate();

    for (const key of withPhotos) {
      const [entry] = device.data.get(key) as { attachments: string[] }[];
      expect(entry.attachments)
        .withContext(key)
        .toEqual(['photo_x.jpg', 'photo_y.jpg']);
    }
  });
});

describe('The vessels of the brews of a backup', () => {
  beforeEach(() => {
    spyOn(
      StorageClass.prototype as unknown as {
        showAlertSafely: () => Promise<void>;
      },
      'showAlertSafely',
    ).and.resolveTo();
  });

  type StoredBrew = Record<string, unknown> & { config: { uuid: string } };
  interface StoredVessel {
    name: string;
    weight: number;
    config: { uuid: string };
  }

  function brewsOf(_device: Installation): StoredBrew[] {
    return _device.data.get('BREWS') as StoredBrew[];
  }

  it('get their vessel from the list at the start after an 8.x backup was restored', async () => {
    // A restore at the start stores the backup before the collections are
    // read; its VERSION entry leaves UPDATE_20 open.
    const device = await startInstallation(
      createLegacyBackup(),
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    await TestBed.inject(UIUpdate).checkUpdate();

    const [carafe] = device.data.get('VESSEL') as StoredVessel[];
    expect(carafe).toEqual(
      jasmine.objectContaining({ name: 'Carafe', weight: 300.5 }),
    );
    const brew = brewsOf(device).find(
      (_brew) => _brew.config.uuid === LEGACY_OLD_FORMS_BREW_UUID,
    );
    expect(brew?.vessel).toBe(carafe.config.uuid);
    expect(brewsOf(device).filter(hasLegacyVessel)).toEqual([]);
  });

  it('get one vessel each when the backup holds moved and old brews and says the update is done', async () => {
    const backup = createLegacyData({
      brews: 4,
      beans: 1,
      dataUpdatesDone: 20,
    });
    Object.assign(backup.VESSEL[0], { name: 'Carafe', weight: 300.5 });
    const [moved, oldCarafe, oldMug, otherMug] = backup.BREWS as StoredBrew[];
    moved.vessel = 'vessel-0';
    delete oldCarafe.vessel;
    Object.assign(oldCarafe, {
      vessel_name: 'Carafe ',
      vessel_weight: '300,5',
    });
    Object.assign(oldMug, { vessel_name: 'Mug', vessel_weight: 250 });
    Object.assign(otherMug, { vessel_name: 'Mug', vessel_weight: '250' });
    // The device holds other data, a vessel of the same name among it.
    const onDevice = createLegacyData({
      brews: 2,
      beans: 1,
      dataUpdatesDone: 20,
    });
    onDevice.VESSEL = [
      {
        ...onDevice.VESSEL[0],
        name: 'Mug',
        weight: 250,
        config: { uuid: 'device-mug', unix_timestamp: 1 },
      },
    ];
    const device = await startInstallation(
      onDevice,
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    // As the import of the settings does it: store, read anew, update.
    const result = await TestBed.inject(UIStorage).import(backup);
    for (const type of STORAGES) {
      await TestBed.inject<StorageClass>(type).reinitializeStorage();
    }
    await TestBed.inject(UIUpdate).checkUpdate(true);

    expect(result).toEqual({ BACKUP: false });
    const vessels = device.data.get('VESSEL') as StoredVessel[];
    expect(vessels.map(({ name, weight }) => `${name} ${weight}`)).toEqual([
      'Carafe 300.5',
      ' 0',
      'Mug 250',
    ]);
    const mug = vessels[2].config.uuid;
    expect(mug).not.toBe('device-mug');
    const vesselOf = (_uuid: string) =>
      brewsOf(device).find((_brew) => _brew.config.uuid === _uuid)?.vessel;
    expect(vesselOf(moved.config.uuid)).toBe('vessel-0');
    expect(vesselOf(oldCarafe.config.uuid)).toBe('vessel-0');
    expect(vesselOf(oldMug.config.uuid)).toBe(mug);
    expect(vesselOf(otherMug.config.uuid)).toBe(mug);
    expect(brewsOf(device).filter(hasLegacyVessel)).toEqual([]);
  });
});

describe('The cut brews of a backup', () => {
  it('get the time they were cut to, also when the backup says the update is done', async () => {
    spyOn(
      StorageClass.prototype as unknown as {
        showAlertSafely: () => Promise<void>;
      },
      'showAlertSafely',
    ).and.resolveTo();
    // 8.8 was installed over the newer app again, and a graph was cut there.
    const backup = createLegacyData({
      brews: 2,
      beans: 1,
      dataUpdatesDone: 21,
    });
    Object.assign(backup.BREWS[0], {
      brew_time: 29,
      brew_time_milliseconds: 28500,
    });
    const device = await startInstallation(
      backup,
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    await TestBed.inject(UIUpdate).checkUpdate(true);

    const timeOf = (_brew: Record<string, unknown>) => [
      _brew.brew_time,
      _brew.brew_time_milliseconds,
    ];
    const [cut, other] = device.data.get('BREWS') as Record<string, unknown>[];
    expect(timeOf(cut)).toEqual([28, 500]);
    expect(timeOf(other)).toEqual(timeOf(backup.BREWS[1]));
  });
});

describe('The installed burrs of a backup', () => {
  /** What an import stores as installed for burrs a brew was made with. */
  async function installedAfterImport(
    _done: number,
  ): Promise<(number | undefined)[]> {
    spyOn(
      StorageClass.prototype as unknown as {
        showAlertSafely: () => Promise<void>;
      },
      'showAlertSafely',
    ).and.resolveTo();
    const backup = createLegacyData({
      brews: 1,
      beans: 1,
      dataUpdatesDone: _done,
    });
    backup.MILL[0].burrs = ['mill-0', 'ssp'].map((uuid) => ({
      config: { uuid, unix_timestamp: 1 },
      name: uuid,
      archived: false,
    }));
    backup.BREWS[0].mill_burr = 'ssp';
    const device = await startInstallation(
      backup,
      jasmine.createSpy('backup').and.resolveTo(true),
    );

    await TestBed.inject(UIUpdate).checkUpdate(true);

    const [mill] = device.data.get('MILL') as {
      burrs: { installed_at?: number }[];
    }[];
    return mill.burrs.map((_burr) => _burr.installed_at);
  }

  it('are those used last in a backup from before the update', async () => {
    const [original, ssp] = await installedAfterImport(21);

    expect(original).toBeUndefined();
    expect(ssp).toBeGreaterThan(0);
  });

  it('are what the user installed in a backup made after it', async () => {
    expect(await installedAfterImport(22)).toEqual([undefined, undefined]);
  });
});

describe('The backup before the data updates at the start', () => {
  /** What the backup was written from, and the writes before it. */
  let backedUp: { values: Record<string, unknown>; writesBefore: number }[];
  let device: Installation;
  /** The stored values when the check starts. */
  let before: Record<string, unknown>;
  let backup: jasmine.Spy;

  beforeEach(() => {
    spyOn(StorageClass.prototype as any, 'showAlertSafely').and.resolveTo();
    backedUp = [];
  });

  /**
   * Data of 8.8, stored as done after the updates up to UPDATE_`_done`,
   * together with the values `_more`.
   */
  async function start(
    _done: number,
    _backupResult: () => Promise<boolean>,
    _more: Record<string, unknown> = {},
  ) {
    const legacy = createLegacyData({
      brews: 20,
      beans: 4,
      dataUpdatesDone: _done,
    });
    legacy.BEANS.push(structuredClone(legacy.BEANS[1]));
    backup = jasmine.createSpy('backup').and.callFake(() => {
      backedUp.push({
        values: structuredClone(Object.fromEntries(device.data)),
        writesBefore: (device.database.set as jasmine.Spy).calls.count(),
      });
      return _backupResult();
    });
    device = await startInstallation({ ...legacy, ..._more }, backup);
    before = structuredClone(Object.fromEntries(device.data));
    (device.database.set as jasmine.Spy).calls.reset();
    return await TestBed.inject(UIUpdate).checkUpdate();
  }

  it('is written from the stored data before an update changes it', async () => {
    await start(15, () => Promise.resolve(true));

    expect(backedUp.length).toBe(1);
    expect(backedUp[0].writesBefore).toBe(0);
    expect(backedUp[0].values).toEqual(before);
    // The updates did change the data the backup holds.
    expect(Object.fromEntries(device.data)).not.toEqual(before);
  });

  it('keeps every stored value when it could not be written', async () => {
    await start(15, () => Promise.resolve(false));

    expect(backedUp.length).toBe(1);
    expect(device.database.set).not.toHaveBeenCalled();
    expect(Object.fromEntries(device.data)).toEqual(before);
  });

  it('keeps every stored value when writing it throws', async () => {
    const signal = await start(15, () =>
      Promise.reject(new Error('disk full')),
    );

    expect(signal).toBe('backup_failed');

    expect(backedUp.length).toBe(1);
    expect(device.database.set).not.toHaveBeenCalled();
    expect(Object.fromEntries(device.data)).toEqual(before);
  });

  it('is written before the updates up to UPDATE_15 change the data', async () => {
    await start(1, () => Promise.resolve(true));

    expect(backup).toHaveBeenCalledOnceWith('UPDATE_2', true);
    expect(backedUp[0]?.writesBefore).toBe(0);
    expect(backedUp[0]?.values).toEqual(before);
  });

  it('is written before the updates change brews stored without a done update', async () => {
    await start(0, () => Promise.resolve(true));

    expect(backedUp.length).toBe(1);
    expect(backedUp[0]?.writesBefore).toBe(0);
    expect(backedUp[0]?.values).toEqual(before);
  });

  it('is written anew for brews stored without a done update, also when an earlier start wrote one', async () => {
    // VERSION can be lost again after the updates of an earlier loss ran.
    await start(0, () => Promise.resolve(true));

    expect(backup).toHaveBeenCalledOnceWith('UPDATE_1', false);
  });

  it('is kept from the last start for brews stored without a done update when the first update stayed open there', async () => {
    await start(0, () => Promise.resolve(true), {
      [FAILED_DATA_UPDATE_STORAGE_KEY]: { update: 'UPDATE_1', starts: 1 },
    });

    expect(backup).toHaveBeenCalledOnceWith('UPDATE_1', true);
  });

  it('keeps every stored value when the backup of brews stored without a done update could not be written', async () => {
    await start(0, () => Promise.resolve(false));

    expect(backedUp.length).toBe(1);
    expect(device.database.set).not.toHaveBeenCalled();
    expect(Object.fromEntries(device.data)).toEqual(before);
  });
});
