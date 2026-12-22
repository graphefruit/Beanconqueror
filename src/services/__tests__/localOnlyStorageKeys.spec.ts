import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { fillMissingChangeInfo } from '../../classes/changeTracking/changeTracking';
import {
  ASKED_EMPTY_STORAGE_KEY,
  ATTACHMENT_MANIFEST_STORAGE_KEY,
  DELETION_JOURNAL_STORAGE_KEY,
  DEVICE_STORAGE_KEY,
  FAILED_DATA_UPDATE_STORAGE_KEY,
  LAST_RESTORE_STORAGE_KEY,
  PENDING_DELETION_STORAGE_KEY,
} from '../../classes/changeTracking/localStorageKeys';
import { Settings } from '../../classes/settings/settings';
import { AppEventType } from '../../enums/appEvent/appEvent';
import { EXPERIENCE_MODE_ENUM } from '../../enums/settings/experienceMode';
import { settle, useFakeClock } from '../../test-utils/fake-clock';
import { DeletionJournalService } from '../deletionJournal/deletion-journal.service';
import { EventQueueService } from '../queueService/queue-service.service';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

function entries(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    config: { uuid: `${prefix}-${i}`, unix_timestamp: 1600000000 + i },
    note: `${prefix} ${i}`,
  }));
}

/** Entries as an import stores them: missing change info is filled in. */
function imported<T>(_entries: T[]): T[] {
  const copy = structuredClone(_entries);
  fillMissingChangeInfo(copy);
  return copy;
}

function localValues(prefix: string) {
  return {
    [DEVICE_STORAGE_KEY]: { device_id: `${prefix}-device-id`, created_at: 1 },
    [DELETION_JOURNAL_STORAGE_KEY]: [
      {
        collection: 'BREWS',
        uuid: `${prefix}-deleted-brew`,
        deleted_at: 2,
        device_id: `${prefix}-device-id`,
        rev: 0,
      },
    ],
    [ATTACHMENT_MANIFEST_STORAGE_KEY]: {
      version: 1,
      completed_at: 3,
      entries: [{ path: `${prefix}-photo.jpg` }],
    },
    [LAST_RESTORE_STORAGE_KEY]: {
      last_restore_at: 4,
      source: `${prefix}-import`,
      record_count: 5,
    },
    [PENDING_DELETION_STORAGE_KEY]: {
      collection: 'BEANS',
      uuid: `${prefix}-pending-bean`,
      started_at: 6,
    },
    [FAILED_DATA_UPDATE_STORAGE_KEY]: { update: 'UPDATE_16', starts: 1 },
    [ASKED_EMPTY_STORAGE_KEY]: { [`${prefix}-empty-bean`]: 250 },
  };
}

/**
 * The keys of localValues(). Taken from the test data and not from
 * LOCAL_ONLY_STORAGE_KEYS: a key dropped from that list must fail these
 * tests, not leave them with one key less to check.
 */
const LOCAL_KEYS = Object.keys(localValues('any'));

/**
 * Every import removes the note about an entry that is being deleted and
 * the beans asked about an emptied bag.
 */
const KEPT_BY_FAILED_IMPORT = LOCAL_KEYS.filter(
  (_key) =>
    _key !== PENDING_DELETION_STORAGE_KEY && _key !== ASKED_EMPTY_STORAGE_KEY,
);

/** A completed import replaces the note about the last import with its own. */
const KEPT_BY_IMPORT = KEPT_BY_FAILED_IMPORT.filter(
  (_key) => _key !== LAST_RESTORE_STORAGE_KEY,
);

function restoreNote(_recordCount: number) {
  return {
    last_restore_at: jasmine.any(Number),
    source: 'import',
    record_count: _recordCount,
  };
}

function userProfile() {
  return {
    experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
    nickname: 'Kim',
    whats_new_seen: '9.0.0',
  };
}

/** Behaves like IndexedDB: values are copied when written and read. */
function createDeviceDatabase(initial: Record<string, unknown>) {
  const data = new Map<string, unknown>(
    Object.entries(structuredClone(initial)),
  );
  const failingWrites = new Set<string>();
  return {
    data,
    failingWrites,
    database: {
      set: (key: string, value: unknown) => {
        if (failingWrites.delete(key)) {
          return Promise.reject(new Error('write failed'));
        }
        data.set(key, structuredClone(value));
        return Promise.resolve();
      },
      remove: (key: string) => {
        data.delete(key);
        return Promise.resolve();
      },
      // Like localforage, a missing value is read as null.
      get: (key: string) =>
        Promise.resolve(data.has(key) ? structuredClone(data.get(key)) : null),
      forEach: (cb: (value: unknown, key: string, i: number) => void) => {
        let i = 0;
        for (const [key, value] of data) {
          cb(structuredClone(value), key, i++);
        }
        return Promise.resolve();
      },
    },
  };
}

function configure(storage: object, dispatch = () => undefined) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      UIExportImportHelper,
      UIStorage,
      {
        provide: Storage,
        useValue: { create: () => Promise.resolve(storage) },
      },
      { provide: EventQueueService, useValue: { dispatch } },
      {
        provide: UIHelper,
        useValue: { cloneData: <T>(v: T): T => structuredClone(v) },
      },
      { provide: Platform, useValue: { is: () => false } },
      {
        provide: UILog,
        useValue: {
          log: () => undefined,
          info: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        },
      },
      { provide: UISettingsStorage, useValue: {} },
      { provide: UIFileHelper, useValue: {} },
      { provide: UIAlert, useValue: {} },
      { provide: UIBrewStorage, useValue: {} },
      { provide: ModalController, useValue: {} },
    ],
  });
}

async function startDevice(initial: Record<string, unknown>) {
  const device = createDeviceDatabase(initial);
  configure(device.database);
  const uiStorage = TestBed.inject(UIStorage);
  await uiStorage.init();
  return {
    ...device,
    uiStorage,
    helper: TestBed.inject(UIExportImportHelper),
  };
}

async function readBackup(
  helper: UIExportImportHelper,
  zip: Blob,
): Promise<any> {
  return await helper.getJSONFromZIPArrayBufferContent(await zip.arrayBuffer());
}

describe('Values local to one installation', () => {
  it('are not written into the backup, while the user profile is', async () => {
    const deviceA = await startDevice({
      ...localValues('a'),
      SETTINGS: [{ language: 'de', user: userProfile() }],
      BREWS: entries('brew', 3),
      BEANS: entries('bean', 2),
    });

    const backup = await readBackup(
      deviceA.helper,
      await deviceA.helper.buildExportZIP(),
    );

    for (const key of LOCAL_KEYS) {
      expect(Object.keys(backup)).withContext(key).not.toContain(key);
    }
    const content = JSON.stringify(backup);
    for (const value of [
      'a-device-id',
      'a-deleted-brew',
      'a-photo.jpg',
      'a-import',
      'a-pending-bean',
    ]) {
      expect(content).withContext(value).not.toContain(value);
    }
    expect(backup.SETTINGS[0].user).toEqual(userProfile());
    expect(backup.BREWS).toEqual(entries('brew', 3));
    expect(backup.BEANS).toEqual(entries('bean', 2));
    // The device itself keeps its values.
    expect(deviceA.data.get(DEVICE_STORAGE_KEY)).toEqual(
      localValues('a')[DEVICE_STORAGE_KEY],
    );
  });

  it('are kept on the device that imports a backup', async () => {
    const deviceA = await startDevice({
      ...localValues('a'),
      SETTINGS: [{ language: 'de', user: userProfile() }],
      BREWS: entries('brew', 3),
    });
    const zip = await deviceA.helper.buildExportZIP();

    const deviceB = await startDevice({
      ...localValues('b'),
      SETTINGS: [{ language: 'en' }],
    });
    const result = await deviceB.uiStorage.import(
      await readBackup(deviceB.helper, zip),
    );

    expect(result).toEqual({ BACKUP: false });
    for (const key of KEPT_BY_IMPORT) {
      expect(deviceB.data.get(key)).toEqual(localValues('b')[key]);
    }
    expect(deviceB.data.get(LAST_RESTORE_STORAGE_KEY)).toEqual(restoreNote(3));
    expect(deviceB.data.has(PENDING_DELETION_STORAGE_KEY)).toBeFalse();
    expect(deviceB.data.has(ASKED_EMPTY_STORAGE_KEY)).toBeFalse();
    expect(deviceB.data.get('BREWS')).toEqual(imported(entries('brew', 3)));
    expect((deviceB.data.get('SETTINGS') as any[])[0].user).toEqual(
      userProfile(),
    );
  });

  it('are never overwritten by a backup file that contains them', async () => {
    const deviceB = await startDevice({
      ...localValues('b'),
      SETTINGS: [{ language: 'en' }],
    });

    await deviceB.uiStorage.import({
      ...localValues('manipulated'),
      SETTINGS: [{ language: 'de' }],
      BREWS: entries('brew', 2),
    });

    for (const key of KEPT_BY_IMPORT) {
      expect(deviceB.data.get(key)).toEqual(localValues('b')[key]);
    }
    // The note is the import's own, not the one in the file.
    expect(deviceB.data.get(LAST_RESTORE_STORAGE_KEY)).toEqual(restoreNote(2));
    // Neither the one of the device nor the one in the file is left.
    expect(deviceB.data.has(PENDING_DELETION_STORAGE_KEY)).toBeFalse();
    expect(deviceB.data.has(ASKED_EMPTY_STORAGE_KEY)).toBeFalse();
    expect(deviceB.data.get('BREWS')).toEqual(imported(entries('brew', 2)));
    expect((deviceB.data.get('SETTINGS') as any[])[0].language).toBe('de');
  });

  it('are not touched when a failed import writes the safety backup back', async () => {
    const deviceB = await startDevice({
      ...localValues('b'),
      SETTINGS: [{ language: 'en' }],
      BREWS: entries('own-brew', 2),
    });
    deviceB.failingWrites.add('BREWS');

    const result = await deviceB.uiStorage.import({
      SETTINGS: [{ language: 'de' }],
      BREWS: entries('brew', 2),
    });

    expect(result).toEqual({ BACKUP: true, cause: jasmine.anything() });
    expect(deviceB.data.get('BREWS')).toEqual(entries('own-brew', 2));
    expect((deviceB.data.get('SETTINGS') as any[])[0].language).toBe('en');
    for (const key of KEPT_BY_FAILED_IMPORT) {
      expect(deviceB.data.get(key))
        .withContext(key)
        .toEqual(localValues('b')[key]);
    }
    expect(deviceB.data.has(PENDING_DELETION_STORAGE_KEY)).toBeFalse();
    expect(deviceB.data.has(ASKED_EMPTY_STORAGE_KEY)).toBeFalse();
  });

  it('are not removed when a failed import removes the keys its file brought along', async () => {
    const deviceB = await startDevice({
      SETTINGS: [{ language: 'en' }],
      BREWS: entries('own-brew', 2),
    });
    // Stored while the import runs, as the device id is at a first start.
    const set = deviceB.database.set;
    spyOn(deviceB.database, 'set').and.callFake(
      (key: string, value: unknown) => {
        if (key === 'SETTINGS') {
          for (const [localKey, localValue] of Object.entries(
            localValues('b'),
          )) {
            deviceB.data.set(localKey, localValue);
          }
        }
        return set(key, value);
      },
    );
    deviceB.failingWrites.add('BREWS');

    const result = await deviceB.uiStorage.import({
      ...localValues('a'),
      SETTINGS: [{ language: 'de' }],
      WATER: entries('water', 1),
      BREWS: entries('brew', 2),
    });

    expect(result).toEqual({ BACKUP: true, cause: jasmine.anything() });
    expect(deviceB.data.has('WATER')).toBeFalse();
    for (const key of LOCAL_KEYS) {
      expect(deviceB.data.get(key))
        .withContext(key)
        .toEqual(localValues('b')[key]);
    }
  });

  it('are imported over although the note about an entry that is being deleted cannot be removed', async () => {
    const deviceB = await startDevice({
      ...localValues('b'),
      SETTINGS: [{ language: 'en' }],
    });
    const remove = deviceB.database.remove;
    spyOn(deviceB.database, 'remove').and.callFake((key: string) =>
      key === PENDING_DELETION_STORAGE_KEY
        ? Promise.reject(new Error('remove failed'))
        : remove(key),
    );

    const result = await deviceB.uiStorage.import({
      SETTINGS: [{ language: 'de' }],
      BREWS: entries('brew', 2),
    });

    expect(result).toEqual({ BACKUP: false });
    for (const key of [...KEPT_BY_IMPORT, PENDING_DELETION_STORAGE_KEY]) {
      expect(deviceB.data.get(key))
        .withContext(key)
        .toEqual(localValues('b')[key]);
    }
    expect(deviceB.data.get(LAST_RESTORE_STORAGE_KEY)).toEqual(restoreNote(2));
    expect(deviceB.data.get('BREWS')).toEqual(imported(entries('brew', 2)));
    expect([...deviceB.data.keys()].sort()).toEqual(
      [
        ...LOCAL_KEYS.filter((key) => key !== ASKED_EMPTY_STORAGE_KEY),
        'SETTINGS',
        'BREWS',
      ].sort(),
    );
  });

  it('keep the deletion journal out of the backup and unchanged by an import', async () => {
    const note = (uuid: string) => ({
      collection: 'BREWS',
      uuid,
      deleted_at: 5,
      device_id: 'device',
      rev: 1,
    });
    const deviceA = await startDevice({
      SETTINGS: [{ language: 'de' }],
      BREWS: entries('brew', 2),
    });
    await TestBed.inject(DeletionJournalService).record(note('a-deleted'));
    expect(deviceA.data.get(DELETION_JOURNAL_STORAGE_KEY)).toEqual([
      note('a-deleted'),
    ]);
    const backup = await readBackup(
      deviceA.helper,
      await deviceA.helper.buildExportZIP(),
    );
    expect(Object.keys(backup)).not.toContain(DELETION_JOURNAL_STORAGE_KEY);
    expect(JSON.stringify(backup)).not.toContain('a-deleted');

    const deviceB = await startDevice({ SETTINGS: [{ language: 'en' }] });
    const journalB = TestBed.inject(DeletionJournalService);
    await journalB.record(note('b-deleted'));
    await deviceB.uiStorage.import(backup);

    expect(deviceB.data.get(DELETION_JOURNAL_STORAGE_KEY)).toEqual([
      note('b-deleted'),
    ]);
    expect(journalB.getEntries()).toEqual([note('b-deleted')]);
  });

  it('gives settings imported from a backup without a user profile the advanced mode', async () => {
    const legacySettings = JSON.parse(JSON.stringify(new Settings()));
    Reflect.deleteProperty(legacySettings, 'user');
    const deviceB = await startDevice({ ...localValues('b') });

    await deviceB.uiStorage.import({
      SETTINGS: [legacySettings],
      BREWS: entries('brew', 2),
    });
    const settings = new Settings();
    settings.initializeByObject(
      (deviceB.data.get('SETTINGS') as any[])[0] as Settings,
    );

    expect(settings.user.experience_mode).toBe(EXPERIENCE_MODE_ENUM.ADVANCED);
  });

  it('do not trigger the automatic backup when they are written', async () => {
    const device = createDeviceDatabase({});
    const dispatch = jasmine.createSpy('dispatch');
    configure(device.database, dispatch);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    for (const key of LOCAL_KEYS) {
      await uiStorage.set(key, { written: key });
    }
    expect(dispatch).not.toHaveBeenCalled();
    expect(device.data.get(DEVICE_STORAGE_KEY)).toEqual({
      written: DEVICE_STORAGE_KEY,
    });

    await uiStorage.set('BREWS', []);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.calls.mostRecent().args[0].type).toBe(
      AppEventType.STORAGE_CHANGED,
    );
  });
});

describe('UIStorage reading a value', () => {
  useFakeClock();

  function brokenDatabase() {
    return {
      get: jasmine
        .createSpy('get')
        .and.callFake(() => Promise.reject(new Error('database broken'))),
    };
  }

  async function startWith(database: object): Promise<UIStorage> {
    configure(database);
    const uiStorage = TestBed.inject(UIStorage);
    // The alert itself is not part of these tests.
    spyOn(uiStorage as any, 'displayIOSIndexedDBIssue').and.resolveTo();
    await uiStorage.init();
    return uiStorage;
  }

  it('resolves get() with null but rejects getOrFail() when reading fails', async () => {
    const database = brokenDatabase();
    const uiStorage = await settle(startWith(database));

    let viaGet: unknown = 'pending';
    await settle(
      uiStorage.get(DEVICE_STORAGE_KEY).then((_value: unknown) => {
        viaGet = _value;
      }),
    );
    let viaGetOrFail: unknown = 'pending';
    await settle(
      uiStorage.getOrFail(DEVICE_STORAGE_KEY).then(
        () => (viaGetOrFail = 'resolved'),
        () => (viaGetOrFail = 'rejected'),
      ),
    );

    expect(viaGet).toBeNull();
    expect(viaGetOrFail).toBe('rejected');
    expect(database.get).toHaveBeenCalledTimes(40);
  });

  it('removes a value with one attempt and without triggering a backup', async () => {
    const device = createDeviceDatabase({ ...localValues('a'), BREWS: [] });
    const dispatch = jasmine.createSpy('dispatch');
    configure(device.database, dispatch);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    await uiStorage.remove(PENDING_DELETION_STORAGE_KEY);

    expect(device.data.has(PENDING_DELETION_STORAGE_KEY)).toBeFalse();
    expect(device.data.size).toBe(LOCAL_KEYS.length);
    expect(dispatch).not.toHaveBeenCalled();

    const remove = spyOn(device.database, 'remove').and.rejectWith(
      new Error('database broken'),
    );
    await expectAsync(
      uiStorage.remove(DEVICE_STORAGE_KEY),
    ).toBeRejectedWithError('database broken');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('resolves getOrFail() with null when the value is missing', async () => {
    const device = createDeviceDatabase({});
    const uiStorage = await startWith(device.database);

    expect(await uiStorage.getOrFail(DEVICE_STORAGE_KEY)).toBeNull();
  });
});
