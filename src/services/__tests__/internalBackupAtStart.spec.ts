import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { StartPage } from '../../popover/start-data/start-page';
import { createMockUILog } from '../../test-utils';
import { FakeStartPage } from '../../test-utils/fake-start-page';
import { PreImportBackupService } from '../preImportBackup/pre-import-backup.service';
import { EventQueueService } from '../queueService/queue-service.service';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

type Stored = Record<string, unknown>;

/** No zip, but maybe with parts of one. */
const DAMAGED = new Uint8Array([80, 75, 0, 0]);
const WRITTEN_AT = 1_000;

/**
 * What the start does with Beanconqueror.zip while the database is empty, as
 * after iOS removed it.
 */
describe('The internal backup at a start with an empty database', () => {
  /** What the database holds, by default nothing. */
  let stored: Map<string, unknown>;
  /** Beanconqueror.zip: its values, `unreadable`, `damaged` or not there. */
  let zip: Stored | 'unreadable' | 'damaged' | undefined;
  /** Beanconqueror.json, which versions before the zip wrote. */
  let oldJson: Stored | undefined;
  /** The keys in the order they were stored. */
  let written: string[];
  let helper: UIExportImportHelper;
  let importBackup: jasmine.Spy;
  /** Copies Beanconqueror.zip to a backup file the app never deletes. */
  let copyDeclined: jasmine.Spy;
  /** Whether an earlier start did so already. */
  let keptBefore: boolean;
  /** The summary beside Beanconqueror.zip, when there is one. */
  let summary: unknown;
  let replaceInternalFile: jasmine.Spy;
  let say: jasmine.Spy;

  beforeEach(async () => {
    zip = undefined;
    oldJson = undefined;
    written = [];
    stored = new Map();
    keptBefore = false;
    summary = undefined;
    copyDeclined = jasmine.createSpy('copyDeclined').and.resolveTo('kept');
    replaceInternalFile = jasmine.createSpy('replaceInternalFile');
    replaceInternalFile.and.resolveTo();
    say = jasmine.createSpy('say').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Storage,
          useValue: {
            create: () =>
              Promise.resolve({
                get: (_key: string) =>
                  Promise.resolve(stored.get(_key) ?? null),
                forEach: (_each: (value: unknown, key: string) => void) => {
                  stored.forEach(_each);
                  return Promise.resolve();
                },
                remove: () => Promise.resolve(),
                set: (_key: string) => {
                  written.push(_key);
                  return Promise.resolve();
                },
              }),
          },
        },
        {
          provide: Platform,
          useValue: { is: (_name: string) => _name === 'capacitor' },
        },
        { provide: UILog, useValue: createMockUILog() },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(_value: T): T => structuredClone(_value) },
        },
        { provide: EventQueueService, useValue: { dispatch: () => undefined } },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: UIBrewStorage, useValue: { getRawEntries: () => [] } },
        { provide: ModalController, useValue: {} },
        { provide: StartPage, useValue: new FakeStartPage(() => 'next') },
        {
          provide: PreImportBackupService,
          useValue: {
            isAvailable: () => true,
            hasDeclinedBackupSince: () => Promise.resolve(keptBefore),
            copyDeclined,
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessageWithDetails: say,
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            statInternalFile: () =>
              Promise.resolve(zip && { mtime: WRITTEN_AT, size: 4 }),
            readInternalFileAsText: () =>
              summary
                ? Promise.resolve(JSON.stringify(summary))
                : Promise.reject(new Error('no file')),
            replaceInternalFileFromBlob: replaceInternalFile,
            replaceInternalFileFromText: () => Promise.resolve(),
            replaceFileFromBlob: () => Promise.resolve(),
            readInternalFileAsUint8Array: async () => {
              if (zip === undefined || zip === 'unreadable') {
                throw new Error('not read');
              }
              if (zip === 'damaged') {
                return DAMAGED;
              }
              const blob = await helper.buildExportZIP(zip);
              return new Uint8Array(await blob.arrayBuffer());
            },
            readInternalJSONFile: () =>
              oldJson
                ? Promise.resolve(oldJson)
                : Promise.reject(new Error('no file')),
          },
        },
      ],
    });
    await TestBed.inject(UIStorage).init();
    helper = TestBed.inject(UIExportImportHelper);
    importBackup = spyOn(helper, 'importBackup').and.resolveTo({
      BACKUP: false,
    });
  });

  function restored(): Stored | undefined {
    return importBackup.calls.mostRecent()?.args[0] as Stored | undefined;
  }

  it('is restored also when nobody has saved a brew yet, as such a file holds no brews at all', async () => {
    zip = {
      BEANS: [{ name: 'Alpha', config: { uuid: 'a' } }],
      SETTINGS: [{ language: 'de' }],
    };

    await helper.checkBackup();

    expect(restored()?.['BEANS']).toEqual(zip['BEANS']);
  });

  it('is not restored when it holds no entries', async () => {
    zip = { SETTINGS: [{ language: 'de' }] };

    await helper.checkBackup();

    expect(importBackup).not.toHaveBeenCalled();
  });

  it('gives no way to the file of an old version when it is there but cannot be read', async () => {
    zip = 'unreadable';
    oldJson = { BREWS: [{ config: { uuid: 'years ago' } }] };

    await helper.checkBackup();

    expect(importBackup).not.toHaveBeenCalled();
  });

  for (const state of ['damaged', 'unreadable'] as const) {
    it(`is kept as it is when it is ${state}, before the automatic backups replace it, and the user is told`, async () => {
      zip = state;

      await helper.checkBackup();

      expect(copyDeclined).toHaveBeenCalledOnceWith('Beanconqueror.zip');
      expect(say.calls.allArgs()).toEqual([
        ['START_DATA.BACKUP_NOT_READ_KEPT', undefined],
      ]);
      expect(importBackup).not.toHaveBeenCalled();
    });
  }

  it('is said to be unreadable only once, and not at every start until the next backup', async () => {
    zip = 'damaged';
    keptBefore = true;

    await helper.checkBackup();

    expect(copyDeclined).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
  });

  it('is left alone by the automatic backups when it could not be copied, and nobody says it is kept', async () => {
    zip = 'damaged';
    copyDeclined.and.rejectWith(new Error('disk full'));

    await helper.checkBackup();
    helper.allCollectionsRead();
    stored.set('VERSION', [{ updatedDataVersions: ['UPDATE_1'] }]);
    await helper.saveAutomaticBackups();

    expect(say.calls.allArgs()).toEqual([
      ['START_DATA.BACKUP_NOT_READ', undefined],
    ]);
    expect(replaceInternalFile).not.toHaveBeenCalled();
  });

  it('is kept also at the next start, when settings are stored but its summary counts more entries', async () => {
    zip = 'damaged';
    stored.set('VERSION', [{ updatedDataVersions: ['UPDATE_1'] }]);
    summary = {
      version: 1,
      mtime: WRITTEN_AT,
      size: 4,
      counts: { BEANS: 1, BREWS: 2, PREPARATION: 1, MILL: 1 },
    };

    await helper.checkBackup();

    expect(copyDeclined).toHaveBeenCalledTimes(1);
  });

  it('is replaced without a word when the device holds data and nothing tells that it held more', async () => {
    zip = 'damaged';
    stored.set('VERSION', [{ updatedDataVersions: ['UPDATE_1'] }]);

    await helper.checkBackup();

    expect(copyDeclined).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
  });

  it('says nothing on a new device, which has none', async () => {
    await helper.checkBackup();

    expect(copyDeclined).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
  });

  it('is the file of an old version as long as there is no other', async () => {
    oldJson = { BREWS: [{ config: { uuid: 'old' } }] };

    await helper.checkBackup();

    expect(restored()).toEqual(oldJson);
  });

  it('is stored with the entries last that the next start counts, so it notices one that was cut off', async () => {
    importBackup.and.callThrough();
    const keys = ['BEANS', 'BREWS', 'MILL', 'PREPARATION', 'SETTINGS', 'WATER'];
    zip = Object.fromEntries(
      keys.map((_key) => [_key, [{ config: { uuid: _key } }]]),
    );

    await helper.checkBackup();

    expect(written.slice(0, 2).sort()).toEqual(['SETTINGS', 'WATER']);
    expect(written.slice(2, 6).sort()).toEqual([
      'BEANS',
      'BREWS',
      'MILL',
      'PREPARATION',
    ]);
  });
});
