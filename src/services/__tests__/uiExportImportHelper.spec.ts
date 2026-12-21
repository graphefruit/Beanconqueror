import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { BlobReader, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { of } from 'rxjs';

import {
  DELETION_JOURNAL_STORAGE_KEY,
  DEVICE_STORAGE_KEY,
} from '../../classes/changeTracking/localStorageKeys';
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

describe('UIExportImportHelper backup round trip', () => {
  let helper: UIExportImportHelper;
  let storedData: Record<string, unknown>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: { export: () => Promise.resolve(storedData) },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(v: T): T => structuredClone(v) },
        },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UILog,
          useValue: { log: () => undefined, error: () => undefined },
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIExportImportHelper);
  });

  async function exportAndImport() {
    const zipBlob = await helper.buildExportZIP();
    const restored = await helper.getJSONFromZIPArrayBufferContent(
      await zipBlob.arrayBuffer(),
    );
    const reader = new ZipReader(new BlobReader(zipBlob));
    const fileNames = (await reader.getEntries()).map((e) => e.filename);
    await reader.close();
    return { restored, fileNames };
  }

  it('restores every brew, bean and barista brew of a large backup in the original order', async () => {
    storedData = {
      BREWS: entries('brew', 1203),
      BEANS: entries('bean', 501),
      BARISTAMODE_BREWS: entries('barista', 251),
      MILL: entries('mill', 3),
      SETTINGS: [{ language: 'en' }],
    };

    const { restored, fileNames } = await exportAndImport();

    expect(restored).toEqual(storedData);
    // Large collections are split across several files; a backup with only the main file would lose data.
    expect(fileNames.length).toBeGreaterThan(1);
  });

  it('keeps a small backup in a single file', async () => {
    storedData = {
      BREWS: entries('brew', 500),
      BEANS: entries('bean', 20),
      SETTINGS: [{ language: 'en' }],
    };

    const { restored, fileNames } = await exportAndImport();

    expect(restored).toEqual(storedData);
    expect(fileNames).toEqual(['Beanconqueror.json']);
  });

  it('leaves the values it was given as they are and copies none of them', async () => {
    const settings = {
      language: 'en',
      visualizer_password: 'secret',
      brew_by_weight_webhook: { bearerToken: 'token', url: 'https://x' },
    };
    const brews = entries('brew', 1203);
    const given: Record<string, any> = {
      BREWS: brews,
      BEANS: entries('bean', 2),
      SETTINGS: [settings],
      [DEVICE_STORAGE_KEY]: { id: 'device' },
      [DELETION_JOURNAL_STORAGE_KEY]: [{ uuid: 'gone' }],
    };
    const before = structuredClone(given);
    const cloneData = spyOn(TestBed.inject(UIHelper), 'cloneData');

    const zipBlob = await helper.buildExportZIP(given);

    expect(given).toEqual(before);
    expect(given.BREWS).toBe(brews);
    expect(given.SETTINGS[0]).toBe(settings);
    expect(cloneData).not.toHaveBeenCalled();
    const restored = await helper.getJSONFromZIPArrayBufferContent(
      await zipBlob.arrayBuffer(),
    );
    expect(restored).toEqual({
      BREWS: before.BREWS,
      BEANS: before.BEANS,
      SETTINGS: [
        {
          language: 'en',
          visualizer_password: '',
          brew_by_weight_webhook: { bearerToken: '', url: '' },
        },
      ],
    });
  });

  it('yields to the event loop between split backup parts', async () => {
    storedData = {
      BREWS: entries('brew', 1203),
      SETTINGS: [{ language: 'en' }],
    };
    let sawMacrotaskBetweenParts = false;
    let addCalls = 0;
    let scheduled = false;
    spyOn(ZipWriter.prototype, 'add').and.callFake(function (
      this: ZipWriter<Blob>,
    ) {
      addCalls++;
      if (!scheduled) {
        scheduled = true;
        setTimeout(() => {
          sawMacrotaskBetweenParts = true;
        }, 0);
      } else if (sawMacrotaskBetweenParts) {
        // Macrotask ran before a subsequent part was added.
      }
      return Promise.resolve({} as never);
    });
    spyOn(ZipWriter.prototype, 'close').and.resolveTo(new Blob());

    await helper.buildExportZIP();

    expect(addCalls).toBeGreaterThan(2);
    expect(sawMacrotaskBetweenParts).toBeTrue();
  });
});

describe('UIExportImportHelper internal backup at start-up', () => {
  let helper: UIExportImportHelper;
  let uiAlert: jasmine.SpyObj<UIAlert>;
  let uiLog: jasmine.SpyObj<UILog>;
  let uiFileHelper: jasmine.SpyObj<UIFileHelper>;

  /** The private steps of the start-up check these tests call. */
  interface StartUpSteps {
    importBackupJSON(_parsedJSON: unknown): Promise<unknown>;
    readBackupZIPFile(): Promise<unknown>;
    checkBackupAndSeeIfDataAreCorrupted(): Promise<void>;
    __readInternalBackupSummary(): Promise<unknown>;
  }

  beforeEach(() => {
    uiAlert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showLoadingSpinner',
      'hideLoadingSpinner',
      'showMessageWithDetails',
    ]);
    uiAlert.hideLoadingSpinner.and.resolveTo();
    uiAlert.showMessageWithDetails.and.resolveTo();
    uiLog = jasmine.createSpyObj<UILog>('UILog', [
      'log',
      'info',
      'error',
      'debug',
    ]);
    uiFileHelper = jasmine.createSpyObj<UIFileHelper>('UIFileHelper', [
      'readInternalFileAsUint8Array',
      'readInternalJSONFile',
    ]);
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: { getDataState: () => Promise.resolve('empty') },
        },
        { provide: UIHelper, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIExportImportHelper);
  });

  function steps(): StartUpSteps {
    return helper as unknown as StartUpSteps;
  }

  /** Settled within a few turns of the event loop, or 'pending'. */
  async function settled(_promise: Promise<unknown>) {
    const pending = new Promise<string>((resolve) =>
      setTimeout(() => resolve('pending'), 50),
    );
    return Promise.race([
      _promise.then(
        () => 'settled',
        () => 'settled',
      ),
      pending,
    ]);
  }

  it('still restores the backup and hides the spinner when the spinner cannot be shown', async () => {
    uiAlert.showLoadingSpinner.and.rejectWith(new Error('no overlay'));
    const importBackup = spyOn(helper, 'importBackup').and.resolveTo({
      BACKUP: false,
    });

    const result = await settled(steps().importBackupJSON({ BREWS: [] }));

    expect(result).toBe('settled');
    expect(importBackup).toHaveBeenCalled();
    expect(uiAlert.hideLoadingSpinner.calls.count()).toBeGreaterThan(0);
  });

  it('finds no backup to check when the internal backup holds no brews', async () => {
    spyOn(steps(), '__readInternalBackupSummary').and.resolveTo(null);
    spyOn(steps(), 'readBackupZIPFile').and.resolveTo({ SETTINGS: [] });
    const importBackupJSON = spyOn(steps(), 'importBackupJSON');

    await steps().checkBackupAndSeeIfDataAreCorrupted();

    const logged = uiLog.log.calls.allArgs().map(([message]) => message);
    expect(importBackupJSON).not.toHaveBeenCalled();
    expect(logged).toContain(
      jasmine.stringMatching(/didn't find any json backup data/),
    );
    expect(logged).not.toContain(jasmine.stringMatching(/Result exception/));
  });

  it('logs why the internal backup ZIP file could not be read', async () => {
    uiFileHelper.readInternalFileAsUint8Array.and.resolveTo(
      new Uint8Array([1, 2, 3]),
    );
    const broken = new Error('not a zip');
    spyOn(helper, 'getJSONFromZIPArrayBufferContent').and.rejectWith(broken);

    const parsed = await steps().readBackupZIPFile();

    expect(parsed).toBeNull();
    expect(uiLog.error.calls.allArgs()).toContain([
      jasmine.any(String),
      broken,
    ]);
  });
});

describe('UIExportImportHelper data corruption dialog', () => {
  it('is shown in the stored language, which is not in use yet at the start', async () => {
    const used: string[] = [];
    const translate = {
      getCurrentLang: () => 'en',
      use: (language: string) => {
        used.push(language);
        return of({});
      },
    };
    const create = jasmine.createSpy('create').and.callFake(() => {
      expect(used).toEqual(['de']);
      return Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ data: { import: false } }),
      });
    });
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: {
            get: (key: string) =>
              Promise.resolve(key === 'SETTINGS' ? [{ language: 'de' }] : null),
          },
        },
        { provide: TranslateService, useValue: translate },
        { provide: UIHelper, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: { log: () => undefined } },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: { create } },
      ],
    });

    const imported = await TestBed.inject(
      UIExportImportHelper,
    ).showDataCorruptionPopover(undefined, {});

    expect(imported).toBeFalse();
    expect(create).toHaveBeenCalled();
  });
});
