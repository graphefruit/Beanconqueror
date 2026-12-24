import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { createMockUILog } from '../../test-utils';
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

/**
 * What the start does with Beanconqueror.zip while the database is empty, as
 * after iOS removed it.
 */
describe('The internal backup at a start with an empty database', () => {
  /** Beanconqueror.zip: its values, `unreadable` or not there. */
  let zip: Stored | 'unreadable' | undefined;
  /** Beanconqueror.json, which versions before the zip wrote. */
  let oldJson: Stored | undefined;
  /** The keys in the order they were stored. */
  let written: string[];
  let helper: UIExportImportHelper;
  let importBackup: jasmine.Spy;

  beforeEach(async () => {
    zip = undefined;
    oldJson = undefined;
    written = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Storage,
          useValue: {
            create: () =>
              Promise.resolve({
                get: () => Promise.resolve(null),
                forEach: () => Promise.resolve(),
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
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessageWithDetails: () => Promise.resolve(),
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            statInternalFile: () => Promise.resolve(zip && {}),
            readInternalFileAsText: () => Promise.reject(new Error('no file')),
            readInternalFileAsUint8Array: async () => {
              if (zip === undefined || zip === 'unreadable') {
                throw new Error('not read');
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
