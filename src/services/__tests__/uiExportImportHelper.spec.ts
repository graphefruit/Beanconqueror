import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { BlobReader, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { of } from 'rxjs';

import {
  DELETION_JOURNAL_STORAGE_KEY,
  DEVICE_STORAGE_KEY,
} from '../../classes/changeTracking/localStorageKeys';
import { ImportNotRolledBackError } from '../../classes/importNotRolledBackError';
import { StartPage } from '../../popover/start-data/start-page';
import { answering, FakeStartPage } from '../../test-utils/fake-start-page';
import { appLanguageOfSystem } from '../i18n/start-language-rules';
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
  let startPage: FakeStartPage;

  /** The private steps of the start-up check these tests call. */
  interface StartUpSteps {
    __restoreSilently(_backup: unknown): Promise<unknown>;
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
    startPage = new FakeStartPage(() => 'next');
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
        { provide: StartPage, useValue: startPage },
        {
          provide: TranslateService,
          useValue: { getCurrentLang: () => 'en', use: () => of({}) },
        },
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

    const result = await settled(steps().__restoreSilently({ BREWS: [] }));

    expect(result).toBe('settled');
    expect(importBackup).toHaveBeenCalled();
    expect(uiAlert.hideLoadingSpinner.calls.count()).toBeGreaterThan(0);
  });

  it('finds no backup to check when the internal backup holds no brews', async () => {
    spyOn(steps(), '__readInternalBackupSummary').and.resolveTo(null);
    spyOn(steps(), 'readBackupZIPFile').and.resolveTo({ SETTINGS: [] });
    const restore = spyOn(steps(), '__restoreSilently');

    await steps().checkBackupAndSeeIfDataAreCorrupted();

    const logged = uiLog.log.calls.allArgs().map(([message]) => message);
    expect(restore).not.toHaveBeenCalled();
    expect(logged).toContain(
      jasmine.stringMatching(/didn't find any json backup data/),
    );
    expect(logged).not.toContain(jasmine.stringMatching(/Result exception/));
  });

  it('shows what came back after restoring it without asking, until "Next"', async () => {
    spyOn(helper, 'importBackup').and.resolveTo({ BACKUP: false });

    await steps().__restoreSilently({
      BEANS: [{}, {}],
      BREWS: [{ config: { unix_timestamp: 100, updated_at: 900_000 } }],
      MILL: [{}],
    });

    expect(startPage.shown).toEqual([
      {
        kind: 'done',
        titleKey: 'START_DATA.BACK_TITLE',
        asOf: 900_000,
        counts: { BREWS: 1, BEANS: 2, PREPARATION: 0, MILL: 1 },
        backedUp: false,
      },
    ]);
    expect(uiAlert.showLoadingSpinner.calls.allArgs()).toEqual([
      ['DATA_BACKUP.RUNNING_TITLE'],
    ]);
    expect(startPage.closed).toBe(1);
    expect(uiAlert.showMessageWithDetails.calls.count()).toBe(0);
  });

  it('speaks the language of the system before it says that it restores', async () => {
    const translate = TestBed.inject(TranslateService);
    const order: string[] = [];
    spyOn(translate, 'getCurrentLang').and.returnValue('none');
    spyOn(translate, 'use').and.callFake((language) => {
      order.push(language);
      return of({});
    });
    uiAlert.showLoadingSpinner.and.callFake((message) => {
      order.push(message);
      return Promise.resolve();
    });
    spyOn(helper, 'importBackup').and.resolveTo({ BACKUP: true });

    await steps().__restoreSilently({ BREWS: [{}] });

    expect(order).toEqual([
      appLanguageOfSystem(navigator.language.toLowerCase()),
      'DATA_BACKUP.RUNNING_TITLE',
    ]);
  });

  it('tells no time of the data that came back when no entry tells one', async () => {
    spyOn(helper, 'importBackup').and.resolveTo({ BACKUP: false });

    await steps().__restoreSilently({ BREWS: [{}], SETTINGS: [{}] });

    expect(startPage.views('done')[0].asOf).toBeUndefined();
  });

  it('says that the restore failed and shows no result when it was rolled back', async () => {
    const cause = new Error('full');
    spyOn(helper, 'importBackup').and.resolveTo({ BACKUP: true, cause });

    await steps().__restoreSilently({ BREWS: [{}] });

    expect(startPage.shown).toEqual([]);
    expect(uiAlert.showMessageWithDetails.calls.allArgs()).toEqual([
      ['IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED', cause],
    ]);
    expect(helper.restoreAtStartFailed()).toBeTrue();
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

describe('UIExportImportHelper backup with more entries at start-up', () => {
  function setUp(_answer: 'import' | 'keep') {
    /** What the card over the page said, and when the backup was read. */
    const card: string[] = [];
    const used: string[] = [];
    const translate = {
      getCurrentLang: () => 'en',
      use: (language: string) => {
        used.push(language);
        return of({});
      },
    };
    const startPage = new FakeStartPage(answering(_answer));
    // The list of backups, where the user takes the one chosen already.
    const create = jasmine
      .createSpy('create')
      .and.callFake((_options: { componentProps: { chosen?: string } }) =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () =>
            Promise.resolve({
              data: {
                choosenURI: `file:///data/pre-import/${_options.componentProps.chosen}`,
              },
            }),
        }),
      );
    const show = startPage.show.bind(startPage);
    spyOn(startPage, 'show').and.callFake((_view) => {
      expect(used).toEqual(['de']);
      return show(_view);
    });
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: {
            getDataState: () => Promise.resolve('data'),
            get: (key: string) =>
              Promise.resolve(
                key === 'SETTINGS'
                  ? [{ language: 'de' }]
                  : key === 'BREWS'
                    ? [{ config: { updated_at: 5_000 } }]
                    : null,
              ),
          },
        },
        { provide: TranslateService, useValue: translate },
        { provide: UIHelper, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            info: () => undefined,
            error: () => undefined,
          },
        },
        { provide: UISettingsStorage, useValue: {} },
        {
          provide: UIFileHelper,
          useValue: {
            statInternalFile: () => Promise.resolve({ mtime: 9_000 }),
            readFileAsUint8Array: () => {
              card.push('read');
              return Promise.resolve(new Uint8Array());
            },
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: (key: string) => {
              card.push(key);
              return Promise.resolve();
            },
            hideLoadingSpinner: () => {
              card.push('gone');
              return Promise.resolve();
            },
          },
        },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: { create } },
        { provide: StartPage, useValue: startPage },
      ],
    });
    return {
      helper: TestBed.inject(UIExportImportHelper),
      startPage,
      create,
      card,
    };
  }

  it('is asked in the stored language, which is not in use yet at the start, with the date of the backup', async () => {
    const { helper, startPage } = setUp('keep');

    await helper.askAboutDataLoss(
      { BEANS: 1, BREWS: 1, PREPARATION: 1, MILL: 1 },
      { BEANS: [{}, {}], BREWS: [{ config: { updated_at: 1_000 } }, {}] },
    );

    expect(startPage.shown).toEqual([
      {
        kind: 'loss',
        rows: [
          { labelKey: 'NAV_BEANS', device: 1, backup: 2, more: true },
          { labelKey: 'NAV_BREWS', device: 1, backup: 2, more: true },
          { labelKey: 'NAV_PREPARATION', device: 1, backup: 0, more: false },
          { labelKey: 'NAV_MILL', device: 1, backup: 0, more: false },
        ],
        // Its newest brew is older than the one on the device.
        date: { kind: 'known', time: 9_000, older: true },
      },
    ]);
    expect(startPage.closed).toBe(1);
  });

  it('imports it once chosen and shows what the device holds then', async () => {
    const { helper, startPage } = setUp('import');
    const importBackup = spyOn(helper, 'importBackup').and.callFake(
      (_data, _source, _file, _unreadable, _replacing) => {
        _replacing?.('pre-import/Beanconqueror_pre_import_x.zip');
        return Promise.resolve({ BACKUP: false });
      },
    );

    await helper.askAboutDataLoss(undefined, { BREWS: [{}, {}, {}] });

    expect(importBackup.calls.mostRecent().args.slice(0, 4)).toEqual([
      { BREWS: [{}, {}, {}] },
      'internal_backup',
      undefined,
      false,
    ]);
    expect(startPage.shown.slice(1)).toEqual([
      { kind: 'running', steps: ['replace'], current: 'replace' },
      { kind: 'running', steps: ['replace'], current: 'replace' },
      {
        kind: 'done',
        titleKey: 'DATA_BACKUP.DONE_TITLE',
        asOf: undefined,
        counts: { BREWS: 3, BEANS: 0, PREPARATION: 0, MILL: 0 },
        backedUp: true,
      },
    ]);
    expect(helper.restoreAtStartFailed()).toBeFalse();
  });

  it('offers the data from before an import that could not be rolled back, with its backup chosen already', async () => {
    const { helper, startPage, create, card } = setUp('import');
    const written = 'pre-import/Beanconqueror_pre_import_x.zip';
    const before = { BREWS: [{}], BEANS: [{}], PREPARATION: [{}], MILL: [{}] };
    spyOn(helper, 'getJSONFromZIPArrayBufferContent').and.resolveTo(before);
    const importBackup = spyOn(helper, 'importBackup').and.callFake(
      (_data, _source, _file, _unreadable, _replacing) => {
        if (_source === 'internal_backup') {
          _replacing?.(written);
          return Promise.reject(new ImportNotRolledBackError(true));
        }
        return Promise.resolve({ BACKUP: false });
      },
    );
    startPage.answers = (_view) =>
      _view.kind === 'loss'
        ? 'import'
        : _view.kind === 'failed'
          ? 'previous'
          : 'next';

    await helper.askAboutDataLoss(undefined, { BREWS: [{}, {}, {}] });

    expect(startPage.views('failed')).toEqual([
      {
        kind: 'failed',
        messageKey: 'START_DATA.NOT_ROLLED_BACK',
        previous: true,
      },
    ]);
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        componentProps: {
          chosen: 'Beanconqueror_pre_import_x.zip',
          hintKey: 'START_DATA.IMPORT_HINT',
        },
      }),
    );
    expect(card).toEqual(['FULL_IMPORT_READING', 'read', 'gone']);
    expect(importBackup.calls.mostRecent().args.slice(0, 4)).toEqual([
      before,
      'import',
      'Beanconqueror_pre_import_x.zip',
      false,
    ]);
    expect(startPage.views('done')).toEqual([
      jasmine.objectContaining({
        counts: { BREWS: 1, BEANS: 1, PREPARATION: 1, MILL: 1 },
        backedUp: false,
      }),
    ]);
    // Beanconqueror.zip still holds the entries the device lacks.
    expect(helper.restoreAtStartFailed()).toBeTrue();
  });

  it('goes on with the start after a failed import when the user does not go back', async () => {
    const { helper, startPage, create } = setUp('import');
    spyOn(helper, 'importBackup').and.rejectWith(new Error('broken'));

    await helper.askAboutDataLoss(undefined, { BREWS: [{}] });

    expect(startPage.views('failed')).toEqual([
      { kind: 'failed', messageKey: 'IMPORT_UNSUCCESSFULLY', previous: false },
    ]);
    expect(create).not.toHaveBeenCalled();
    expect(startPage.closed).toBe(1);
    expect(helper.restoreAtStartFailed()).toBeTrue();
  });
});
