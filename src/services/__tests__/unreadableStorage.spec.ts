import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { ImportNotRolledBackError } from '../../classes/importNotRolledBackError';
import { StorageClass } from '../../classes/storageClass';
import { SettingsChooseAutomaticBackupToImportComponent } from '../../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import { StartPage } from '../../popover/start-data/start-page';
import { FakeStartPage } from '../../test-utils/fake-start-page';
import { createLegacyData } from '../../test-utils/legacy-data-fixture';
import { withoutRetryDelay } from '../../test-utils/without-retry-delay';
import { DatabaseRenewal } from '../database-renewal';
import { EventQueueService } from '../queueService/queue-service.service';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';
import { UiVersionStorage } from '../uiVersionStorage';
import { ViewReload } from '../view-reload';

/**
 * A database as the app sees it. `readable: false` is a database that
 * cannot be read: every read rejects, as when IndexedDB lost its connection.
 */
function createDeviceDatabase(
  _initial: Record<string, unknown>,
  _state: { readable: boolean; unreadableKeys?: string[] },
) {
  const data = new Map<string, unknown>(
    Object.entries(structuredClone(_initial)),
  );
  const unreadable = () => Promise.reject(new Error('database not readable'));
  return {
    data,
    set: (key: string, value: unknown) => {
      data.set(key, structuredClone(value));
      return Promise.resolve();
    },
    get: (key: string) =>
      _state.readable && !_state.unreadableKeys?.includes(key)
        ? Promise.resolve(data.has(key) ? structuredClone(data.get(key)) : null)
        : unreadable(),
    forEach: (cb: (value: unknown, key: string, i: number) => void) => {
      if (!_state.readable) {
        return unreadable();
      }
      let i = 0;
      for (const [key, value] of data) {
        if (_state.unreadableKeys?.includes(key)) {
          return unreadable();
        }
        cb(structuredClone(value), key, i++);
      }
      return Promise.resolve();
    },
  };
}

/** Waits until `_condition` holds, as the start runs on by itself. */
async function waitUntil(_condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !_condition(); i++) {
    await new Promise((_resolve) => setTimeout(_resolve, 5));
  }
  expect(_condition()).withContext('condition reached').toBeTrue();
}

function createLog() {
  const lines: string[] = [];
  const add = (_message: string) => lines.push(_message);
  return { lines, log: add, info: add, error: add, debug: add };
}

describe('Checking the internal backup at start-up with a database that cannot be read', () => {
  const INTERNAL_BACKUP_URI = 'file:///data/Beanconqueror.zip';

  let noteStart: jasmine.Spy;

  beforeEach(() => {
    withoutRetryDelay();
    noteStart = jasmine.createSpy('noteStart');
  });

  /**
   * The app on a device storing `_stored`, with `_backupFile` as its
   * internal backup file. `_chosenFiles` are the files the user chooses,
   * one each time the database dialog is answered with "Choose backup" (''
   * closes the list without one). Once none is left, the user closes and
   * starts the app again, so the dialog stays open.
   */
  async function startApp(
    _stored: Record<string, unknown>,
    _state: { readable: boolean; unreadableKeys?: string[] },
    _backupFile?: Uint8Array,
    _chosenFiles: string[] = [],
  ) {
    const log = createLog();
    const chosenFiles = [..._chosenFiles];
    const replaceInternalFileFromBlob = jasmine
      .createSpy('replaceInternalFileFromBlob')
      .and.resolveTo(undefined);
    const replaceFileFromBlob = jasmine
      .createSpy('replaceFileFromBlob')
      .and.resolveTo(undefined);
    const readFileAsUint8Array = jasmine
      .createSpy('readFileAsUint8Array')
      .and.callFake(() => Promise.resolve(_backupFile));
    // Once no file is left to choose, the user closes the app instead.
    const startPage = new FakeStartPage((_view) =>
      _view.kind === 'unreadable'
        ? chosenFiles.length > 0
          ? 'choose'
          : undefined
        : 'next',
    );
    const showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    const createModal = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () =>
          Promise.resolve({ data: { choosenURI: chosenFiles.shift() } }),
      }),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        UIStorage,
        {
          provide: Storage,
          useValue: {
            create: () =>
              Promise.resolve(createDeviceDatabase(_stored, _state)),
          },
        },
        { provide: EventQueueService, useValue: { dispatch: () => undefined } },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(v: T): T => structuredClone(v) },
        },
        // The internal backup is only checked in the app.
        {
          provide: Platform,
          useValue: { is: (_platform: string) => _platform === 'capacitor' },
        },
        { provide: UILog, useValue: log },
        {
          provide: UIFileHelper,
          useValue: {
            statInternalFile: () =>
              Promise.resolve(
                _backupFile ? { name: 'Beanconqueror.zip' } : undefined,
              ),
            readInternalFileAsUint8Array: () => Promise.resolve(_backupFile),
            readFileAsUint8Array,
            replaceInternalFileFromBlob,
            replaceFileFromBlob,
          },
        },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => ({
              welcome_page_showed: true,
              show_backup_issues: true,
            }),
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessage: () => Promise.resolve(),
            showMessageWithDetails,
          },
        },
        { provide: StartPage, useValue: startPage },
        {
          provide: UIBrewStorage,
          useValue: { getRawEntries: () => [{}] },
        },
        { provide: ModalController, useValue: { create: createModal } },
        // The page was loaded again before, and that did not help.
        { provide: ViewReload, useValue: { isFirstLoad: () => false } },
        // It opens, so a backup can be imported over what cannot be read.
        {
          provide: DatabaseRenewal,
          useValue: {
            noteStart,
            way: () => Promise.resolve('choose'),
          },
        },
      ],
    });
    await TestBed.inject(UIStorage).init();
    const helper = TestBed.inject(UIExportImportHelper);
    const popover = spyOn(helper, 'askAboutDataLoss').and.resolveTo();
    const importBackup = spyOn(helper, 'importBackup').and.resolveTo({
      BACKUP: false,
    });
    return {
      helper,
      popover,
      importBackup,
      log,
      replaceInternalFileFromBlob,
      replaceFileFromBlob,
      readFileAsUint8Array,
      startPage,
      showMessageWithDetails,
      createModal,
    };
  }

  /** The backup file a device storing `_data` writes. */
  async function writeBackupFile(
    _data: Record<string, unknown>,
  ): Promise<Uint8Array> {
    const { helper } = await startApp(_data, { readable: true });
    return new Uint8Array(await (await helper.buildExportZIP()).arrayBuffer());
  }

  /** How often the page offered the backups; it is open before that already. */
  function timesAsked(_startPage: FakeStartPage): number {
    return _startPage
      .views('unreadable')
      .filter((_view) => _view.way === 'choose').length;
  }

  /** Writes the automatic backups as the app does after a change. */
  async function saveAutomaticBackups(
    _helper: UIExportImportHelper,
  ): Promise<void> {
    await _helper.saveAutomaticBackups();
  }

  it('does not go on with the start, but asks to start the app again or to choose a backup', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, popover, startPage } = await startApp(
      data,
      { readable: false },
      backupFile,
    );

    let started = false;
    void helper.checkBackup().then(() => (started = true));
    await waitUntil(() => startPage.shown.length > 0);
    await new Promise((_resolve) => setTimeout(_resolve, 20));

    expect(startPage.shown).toEqual([
      { kind: 'unreadable', way: 'restart' },
      { kind: 'unreadable', way: 'choose' },
    ]);
    expect(started).toBeFalse();
    // Nothing is imported by itself.
    expect(importBackup).not.toHaveBeenCalled();
    expect(popover).not.toHaveBeenCalled();
  });

  it('offers the backups right after the database was opened, before anything else reads it', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, startPage } = await startApp(
      data,
      { readable: false },
      backupFile,
      [INTERNAL_BACKUP_URI],
    );

    await helper.checkDatabaseReadable();

    expect(timesAsked(startPage)).toBe(1);
    expect(importBackup).toHaveBeenCalledTimes(1);
    // The app can be used again: this start does not count as a failed one.
    expect(noteStart.calls.allArgs()).toEqual([[false], [true]]);
    // Nothing is saved first, as the data cannot be read.
    expect(startPage.views('running')).toEqual([
      { kind: 'running', steps: ['replace'], current: 'replace' },
    ]);
    expect(startPage.views('done')).toEqual([
      jasmine.objectContaining({
        titleKey: 'DATA_BACKUP.DONE_TITLE',
        backedUp: false,
      }),
    ]);
    expect(startPage.closed).toBe(1);
  });

  it('does not check the internal backup again once a backup was chosen at start-up', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(
      createLegacyData({ brews: 30, beans: 4 }),
    );
    const state = { readable: false };
    const { helper, importBackup, popover } = await startApp(
      data,
      state,
      backupFile,
      [INTERNAL_BACKUP_URI],
    );
    await helper.checkDatabaseReadable();
    state.readable = true;

    await helper.checkBackup();

    expect(importBackup).toHaveBeenCalledTimes(1);
    expect(popover).not.toHaveBeenCalled();
  });

  it('reads the current data again with all attempts before it imports without a backup of it', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const state = { readable: false };
    const { helper, importBackup, startPage } = await startApp(
      data,
      state,
      backupFile,
      [INTERNAL_BACKUP_URI],
    );
    // Only connecting anew after the page helps.
    const storage = TestBed.inject(Storage);
    const connect: () => Promise<Storage> = storage.create.bind(storage);
    spyOn(storage, 'create').and.callFake(() => {
      state.readable = startPage.shown.length > 0;
      return connect();
    });

    await helper.checkDatabaseReadable();

    expect(importBackup).toHaveBeenCalledTimes(1);
    // Readable again: the import saves the current data first.
    expect(importBackup.calls.mostRecent().args[3]).toBeFalse();
  });

  it('logs that the internal backup was not imported by itself', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, log } = await startApp(
      data,
      { readable: false },
      backupFile,
      [INTERNAL_BACKUP_URI],
    );

    await helper.checkBackup();

    expect(
      log.lines.some((_line) =>
        _line.includes('could not be read, the internal backup is not'),
      ),
    ).toBeTrue();
  });

  it('imports the backup chosen in the list of backups, without a backup of the data that cannot be read', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, readFileAsUint8Array, createModal } =
      await startApp(data, { readable: false }, backupFile, [
        INTERNAL_BACKUP_URI,
      ]);

    await helper.checkBackup();

    expect(createModal).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsChooseAutomaticBackupToImportComponent,
      }),
    );
    expect(readFileAsUint8Array).toHaveBeenCalledOnceWith(INTERNAL_BACKUP_URI);
    expect(importBackup).toHaveBeenCalledTimes(1);
    const [imported, source, fileName, currentDataUnreadable] =
      importBackup.calls.mostRecent().args;
    expect((imported as any).BREWS).toEqual(data.BREWS);
    expect(source).toBe('import');
    expect(fileName).toBe('Beanconqueror.zip');
    expect(currentDataUnreadable).toBeTrue();
  });

  it('asks as well when only the brews cannot be read, and does not take them for lost', async () => {
    const data = {
      ...createLegacyData({ brews: 20, beans: 4 }),
      VERSION: [{ updatedDataVersions: ['UPDATE_1'] }],
    };
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, popover, startPage } = await startApp(
      data,
      { readable: true, unreadableKeys: ['BREWS'] },
      backupFile,
      [INTERNAL_BACKUP_URI],
    );

    await helper.checkBackup();

    expect(popover).not.toHaveBeenCalled();
    expect(startPage.shown[0].kind).toBe('unreadable');
    expect(importBackup).toHaveBeenCalledTimes(1);
    // A backup of the current data would fail and stop the import.
    expect(importBackup.calls.mostRecent().args[3]).toBeTrue();
  });

  it('asks again when the list of backups was closed without one', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, startPage } = await startApp(
      data,
      { readable: false },
      backupFile,
      ['', INTERNAL_BACKUP_URI],
    );

    await helper.checkBackup();

    expect(timesAsked(startPage)).toBe(2);
    expect(importBackup).toHaveBeenCalledTimes(1);
  });

  it('says that nothing changed and asks again when the import was rolled back', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, startPage, showMessageWithDetails } =
      await startApp(data, { readable: false }, backupFile, [
        INTERNAL_BACKUP_URI,
        INTERNAL_BACKUP_URI,
      ]);
    const cause = new Error('file not readable');
    importBackup.and.returnValues(
      Promise.resolve({ BACKUP: true, cause }),
      Promise.resolve({ BACKUP: false }),
    );

    await helper.checkBackup();

    expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
      'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
      cause,
      'DATA_BACKUP.NOTHING_CHANGED_TITLE',
    );
    expect(timesAsked(startPage)).toBe(2);
    expect(importBackup).toHaveBeenCalledTimes(2);
  });

  for (const [failure, message] of [
    ['failed for another reason', 'IMPORT_UNSUCCESSFULLY'],
    [
      'failed and could not be rolled back',
      'START_DATA.NOT_ROLLED_BACK_NO_BACKUP',
    ],
  ]) {
    it(`says so on the page and leads back to it when the import ${failure}`, async () => {
      const data = createLegacyData({ brews: 20, beans: 4 });
      const backupFile = await writeBackupFile(data);
      const { helper, importBackup, startPage, showMessageWithDetails } =
        await startApp(data, { readable: false }, backupFile, [
          INTERNAL_BACKUP_URI,
          INTERNAL_BACKUP_URI,
        ]);
      const cause = new Error('file not readable');
      const failed =
        message === 'IMPORT_UNSUCCESSFULLY'
          ? Promise.reject(cause)
          : Promise.reject(new ImportNotRolledBackError(false, cause));
      failed.catch(() => undefined);
      importBackup.and.returnValues(failed, Promise.resolve({ BACKUP: false }));

      await helper.checkBackup();

      expect(showMessageWithDetails).not.toHaveBeenCalled();
      // Without a backup written before, there is no data to go back to.
      expect(startPage.views('failed')).toEqual([
        { kind: 'failed', messageKey: message, previous: false },
      ]);
      expect(timesAsked(startPage)).toBe(2);
      expect(importBackup).toHaveBeenCalledTimes(2);
    });
  }

  it('says why a chosen backup that cannot be read is not imported, and asks again', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const {
      helper,
      importBackup,
      startPage,
      showMessageWithDetails,
      readFileAsUint8Array,
    } = await startApp(data, { readable: false }, backupFile, [
      'file:///data/broken.zip',
      INTERNAL_BACKUP_URI,
    ]);
    readFileAsUint8Array.and.returnValues(
      Promise.resolve(new Uint8Array([1, 2, 3])),
      Promise.resolve(backupFile),
    );

    await helper.checkBackup();

    expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
      'ERROR_ON_FILE_READING',
      jasmine.any(Error),
    );
    expect(timesAsked(startPage)).toBe(2);
    expect(importBackup).toHaveBeenCalledTimes(1);
  });

  it('keeps the internal backup file until every collection was read', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const state = { readable: false };
    const { helper, replaceInternalFileFromBlob, replaceFileFromBlob } =
      await startApp(data, state, backupFile, [INTERNAL_BACKUP_URI]);
    await helper.checkBackup();

    // The database can be read again, and a change triggers the backups.
    state.readable = true;
    await saveAutomaticBackups(helper);

    expect(replaceInternalFileFromBlob).not.toHaveBeenCalled();
    // The backup of the day is still written.
    expect(replaceFileFromBlob).toHaveBeenCalledTimes(1);

    helper.allCollectionsRead();
    await saveAutomaticBackups(helper);

    expect(replaceInternalFileFromBlob).toHaveBeenCalledTimes(1);
  });

  it('still imports the internal backup without asking when the database is empty', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, popover, startPage } = await startApp(
      {},
      { readable: true },
      backupFile,
    );

    await helper.checkBackup();

    expect(importBackup).toHaveBeenCalledTimes(1);
    expect(importBackup.calls.mostRecent().args[1]).toBe('internal_backup');
    expect(importBackup.calls.mostRecent().args[3]).toBeUndefined();
    expect(popover).not.toHaveBeenCalled();
    expect(startPage.views('unreadable')).toEqual([]);
  });

  it('still starts with the stored data without asking when it can be read', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const backupFile = await writeBackupFile(data);
    const { helper, importBackup, popover, startPage } = await startApp(
      data,
      { readable: true },
      backupFile,
    );

    await helper.checkBackup();

    expect(importBackup).not.toHaveBeenCalled();
    expect(popover).not.toHaveBeenCalled();
    expect(startPage.shown).toEqual([]);
  });

  it('writes no automatic backup while the database cannot be read', async () => {
    const data = createLegacyData({ brews: 20, beans: 4 });
    const state = { readable: true };
    const { helper, replaceInternalFileFromBlob, replaceFileFromBlob } =
      await startApp(data, state);
    spyOn(helper, 'buildExportZIP').and.resolveTo(new Blob(['zip']));
    state.readable = false;

    await saveAutomaticBackups(helper);

    expect(replaceInternalFileFromBlob).not.toHaveBeenCalled();
    expect(replaceFileFromBlob).not.toHaveBeenCalled();
  });
});

describe('A collection that could not be read', () => {
  class TestStorage extends StorageClass {
    public constructor() {
      super('BEANS');
    }
  }

  const stored = () => [
    { config: { uuid: 'stored-1', unix_timestamp: 1 }, name: 'Stored 1' },
    { config: { uuid: 'stored-2', unix_timestamp: 2 }, name: 'Stored 2' },
  ];

  let database: Record<string, unknown>;
  let readable: boolean;
  let uiStorage: { getOrFail: jasmine.Spy; set: jasmine.Spy };
  let log: ReturnType<typeof createLog>;
  let showMessage: jasmine.Spy;
  let storage: TestStorage;

  beforeEach(() => {
    database = { BEANS: stored() };
    readable = false;
    log = createLog();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    uiStorage = {
      getOrFail: jasmine.createSpy('getOrFail'),
      set: jasmine.createSpy('set'),
    };
    // What UIStorage does once its attempts to read are used up.
    uiStorage.getOrFail.and.callFake((_key: string) =>
      readable
        ? Promise.resolve(structuredClone(database[_key] ?? null))
        : Promise.reject(
            new Error(`UIStorage - Get Key - ${_key} could not be read`),
          ),
    );
    uiStorage.set.and.callFake((_key: string, _value: unknown) => {
      database[_key] = structuredClone(_value);
      return Promise.resolve(true);
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: uiStorage },
        { provide: UILog, useValue: log },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue({ showMessage } as any);
    (StorageClass as any).refusedWriteReported = false;
    storage = TestBed.runInInjectionContext(() => new TestStorage());
  });

  it('is reported as not initialized', async () => {
    await expectAsync(storage.initializeStorage()).toBeRejected();
    await expectAsync(storage.storageReady()).toBeRejected();
  });

  it('does not replace the stored entries when an entry is added', async () => {
    await storage.initializeStorage().catch(() => undefined);

    const result = await storage.addAndConfirm({ config: {}, name: 'New' });

    expect(result.saved).toBeFalse();
    expect(uiStorage.set).not.toHaveBeenCalled();
    expect(database.BEANS).toEqual(stored());
    expect(storage.getAllEntries()).toEqual([]);
  });

  it('does not replace the stored entries when an entry is updated, removed or filled in', async () => {
    await storage.initializeStorage().catch(() => undefined);

    expect(await storage.update(stored()[0])).toBeFalse();
    expect(await storage.removeByUUID('stored-1')).toBeFalse();
    expect(await storage.removeByObject(stored()[1])).toBeFalse();
    expect(await storage.backfillWithoutTouch(() => 1)).toBeFalse();

    expect(uiStorage.set).not.toHaveBeenCalled();
    expect(database.BEANS).toEqual(stored());
  });

  it('logs and reports a write it did not make', async () => {
    await storage.initializeStorage().catch(() => undefined);

    await storage.add({ config: {}, name: 'New' });

    expect(
      log.lines.some((_line) =>
        _line.includes('Storage - Add - Unsuccessfully - BEANS'),
      ),
    ).toBeTrue();
    // In words of the user, translated; the details are only logged.
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_NOT_READ_NOTHING_SAVED',
      undefined,
      undefined,
      true,
    );
  });

  it('names each write it did not make, tells the user once and does not look for the entry', async () => {
    await storage.initializeStorage().catch(() => undefined);
    const reason = 'BEANS - not initialized (0)';

    await storage.update(stored()[0]);
    await storage.removeByUUID('stored-1');
    await storage.backfillWithoutTouch(() => 1);

    for (const action of ['Update', 'Delete', 'Backfill']) {
      expect(log.lines)
        .withContext(action)
        .toContain(
          `Storage - ${action} - Unsuccessfully - ${reason}, nothing was saved`,
        );
    }
    expect(log.lines.some((_line) => _line.includes('not found'))).toBeFalse();
    expect(log.lines).not.toContain('Storage - Delete - Unsuccessfully');
    expect(showMessage).toHaveBeenCalledTimes(1);
  });

  it('does not replace the stored entries when it was never read', async () => {
    readable = true;

    const result = await storage.addAndConfirm({ config: {}, name: 'New' });
    expect(await storage.update(stored()[0])).toBeFalse();
    expect(await storage.removeByUUID('stored-1')).toBeFalse();
    expect(await storage.backfillWithoutTouch(() => 1)).toBeFalse();

    expect(result.saved).toBeFalse();
    expect(uiStorage.set).not.toHaveBeenCalled();
    expect(database.BEANS).toEqual(stored());
    expect(log.lines).toContain(
      'Storage - Add - Unsuccessfully - BEANS - not initialized (-1), nothing was saved',
    );
  });

  it('sends no event for a write it did not make', async () => {
    await storage.initializeStorage().catch(() => undefined);
    const events: unknown[] = [];
    storage.attachOnEvent().subscribe((_event) => events.push(_event));
    storage.attachOnRemove().subscribe((_event) => events.push(_event));

    await storage.add({ config: {}, name: 'New' });
    await storage.removeByUUID('stored-1');

    expect(events).toEqual([]);
  });

  it('can be written again once it was read', async () => {
    await storage.initializeStorage().catch(() => undefined);
    readable = true;

    await storage.reinitializeStorage();
    const result = await storage.addAndConfirm({ config: {}, name: 'New' });

    expect(result.saved).toBeTrue();
    expect((database.BEANS as unknown[]).length).toBe(3);
  });

  it('stays unwritten when reading it again fails after an import', async () => {
    readable = true;
    await storage.initializeStorage();
    readable = false;
    const events: any[] = [];
    storage.attachOnEvent().subscribe((_event) => events.push(_event));

    await expectAsync(storage.reinitializeStorage()).toBeRejected();
    const result = await storage.addAndConfirm({ config: {}, name: 'New' });

    expect(result.saved).toBeFalse();
    expect(database.BEANS).toEqual(stored());
    // Lets the typed storages drop the objects of the entries read before.
    expect(events).toEqual([{ type: 'REINITIALIZE', uuids: [] }]);
  });

  it('is not written while it is being read', async () => {
    let finishRead: (value: unknown) => void;
    uiStorage.getOrFail.and.returnValue(
      new Promise((_resolve) => {
        finishRead = _resolve;
      }),
    );
    const initialized = storage.initializeStorage();

    const result = await storage.addAndConfirm({ config: {}, name: 'New' });
    finishRead(stored());
    await initialized;

    expect(result.saved).toBeFalse();
    expect(uiStorage.set).not.toHaveBeenCalled();
    expect(storage.getAllEntries()).toEqual(stored());
  });
});

describe('Settings and version that could not be read', () => {
  // Both create their entry when none is stored. That must not happen when
  // the stored one was only not read.
  const database = () => ({
    SETTINGS: [{ config: { uuid: 'settings', unix_timestamp: 1 } }],
    VERSION: [
      {
        config: { uuid: 'version', unix_timestamp: 1 },
        alreadyDisplayedVersions: [],
        updatedDataVersions: ['UPDATE_1'],
      },
    ],
  });

  function createUnreadableStorage() {
    const stored: Record<string, unknown> = database();
    const set = jasmine
      .createSpy('set')
      .and.callFake((_key: string, _value: unknown) => {
        stored[_key] = structuredClone(_value);
        return Promise.resolve(true);
      });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIStorage,
          useValue: {
            getOrFail: () => Promise.reject(new Error('read failed')),
            set,
          },
        },
        { provide: UILog, useValue: createLog() },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue({
      showMessage: () => Promise.resolve(),
    } as any);
    return { stored, set };
  }

  it('creates no new settings over the stored ones', async () => {
    const { stored, set } = createUnreadableStorage();
    const settingsStorage = TestBed.inject(UISettingsStorage);

    await settingsStorage.initializeStorage().catch(() => undefined);

    await expectAsync(settingsStorage.storageReady()).toBeRejected();
    expect(set).not.toHaveBeenCalled();
    expect(stored).toEqual(database());
  });

  it('creates no new version entry over the stored one and saves none', async () => {
    const { stored, set } = createUnreadableStorage();
    const versionStorage = TestBed.inject(UiVersionStorage);

    await versionStorage.initializeStorage().catch(() => undefined);

    await expectAsync(versionStorage.storageReady()).toBeRejected();
    const version = versionStorage.getVersion();
    version.pushUpdatedDataVersion('UPDATE_17');
    await versionStorage.saveVersion(version);
    expect(set).not.toHaveBeenCalled();
    expect(stored).toEqual(database());
  });
});

describe('UIStorage', () => {
  beforeEach(() => withoutRetryDelay());

  async function createStorage(
    _stored: Record<string, unknown>,
    _state: { readable: boolean; unreadableKeys?: string[] } = {
      readable: true,
    },
  ) {
    const log = createLog();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UIStorage,
        {
          provide: Storage,
          useValue: {
            create: () =>
              Promise.resolve(createDeviceDatabase(_stored, _state)),
          },
        },
        { provide: EventQueueService, useValue: { dispatch: () => undefined } },
        { provide: UILog, useValue: log },
      ],
    });
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();
    return { uiStorage, log };
  }

  describe('getDataState', () => {
    it('is "data" when a data update is noted as done', async () => {
      const { uiStorage } = await createStorage({
        VERSION: [{ updatedDataVersions: ['UPDATE_1'] }],
      });

      expect(await uiStorage.getDataState()).toBe('data');
    });

    it('is "empty" when nothing is stored', async () => {
      const { uiStorage } = await createStorage({});

      expect(await uiStorage.getDataState()).toBe('empty');
    });

    it('is "empty" when no data update is noted as done', async () => {
      const noUpdates = await createStorage({
        VERSION: [{ updatedDataVersions: [] }],
        SETTINGS: [{}],
      });
      const noList = await createStorage({ VERSION: [{}] });

      expect(await noUpdates.uiStorage.getDataState()).toBe('empty');
      expect(await noList.uiStorage.getDataState()).toBe('empty');
    });

    it('is "empty" when the collections are stored without entries', async () => {
      const { uiStorage } = await createStorage({
        VERSION: [{ updatedDataVersions: [] }],
        BREWS: [],
        BEANS: [],
        PREPARATION: [],
        MILL: [],
      });

      expect(await uiStorage.getDataState()).toBe('empty');
    });

    // VERSION can be lost by the IndexedDB issue of iOS or be of a very old
    // app: the data updates must not take the entries for an empty database.
    it('is "data" when entries are stored and no data update is noted as done', async () => {
      const brews = await createStorage({
        VERSION: [{ updatedDataVersions: [] }],
        BREWS: [{}],
      });
      const beans = await createStorage({ VERSION: [{}], BEANS: [{}] });

      expect(await brews.uiStorage.getDataState()).toBe('data');
      expect(await beans.uiStorage.getDataState()).toBe('data');
    });

    it('is "data" when entries are stored without VERSION', async () => {
      const preparations = await createStorage({ PREPARATION: [{}] });
      const mills = await createStorage({ MILL: [{}] });

      expect(await preparations.uiStorage.getDataState()).toBe('data');
      expect(await mills.uiStorage.getDataState()).toBe('data');
    });

    it('is "data" when entries are stored beside a broken VERSION', async () => {
      for (const version of ['broken', [null], [{ updatedDataVersions: 7 }]]) {
        const { uiStorage } = await createStorage({
          VERSION: version,
          BREWS: [{}],
        });

        expect(await uiStorage.getDataState())
          .withContext(JSON.stringify(version))
          .toBe('data');
      }
    });

    it('is "unknown" when a collection cannot be read and no data update is noted as done', async () => {
      const { uiStorage } = await createStorage(
        { VERSION: [{ updatedDataVersions: [] }], BREWS: [{}] },
        { readable: true, unreadableKeys: ['BREWS'] },
      );

      expect(await uiStorage.getDataState()).toBe('unknown');
    });

    it('is "unknown" once a collection could not be counted, until all can be read', async () => {
      const state = { readable: true, unreadableKeys: ['BREWS'] };
      const { uiStorage } = await createStorage(
        { VERSION: [{ updatedDataVersions: ['UPDATE_1'] }], BREWS: [{}] },
        state,
      );

      await expectAsync(uiStorage.hasCorruptedData()).toBeRejected();
      expect(await uiStorage.getDataState()).toBe('unknown');

      state.unreadableKeys = [];
      expect(await uiStorage.getDataState()).toBe('data');
    });

    it('is "unknown" and not "empty" when the database cannot be read', async () => {
      const { uiStorage, log } = await createStorage(
        { VERSION: [{ updatedDataVersions: ['UPDATE_1'] }] },
        { readable: false },
      );
      const showIOSIndexedDBIssues = jasmine.createSpy(
        'showIOSIndexedDBIssues',
      );
      spyOn(UIAlert, 'getInstance').and.returnValue({
        showIOSIndexedDBIssues,
      } as any);

      expect(await uiStorage.getDataState()).toBe('unknown');
      expect(log.lines).toContain('UIStorage - Data state - could not be read');
      // The caller decides what to show.
      expect(showIOSIndexedDBIssues).not.toHaveBeenCalled();
    });

    it('reads again and reconnects to the database before it is "unknown"', async () => {
      const state = { readable: false };
      const { uiStorage } = await createStorage(
        { VERSION: [{ updatedDataVersions: ['UPDATE_1'] }] },
        state,
      );
      const storage = TestBed.inject(Storage);
      const connect: () => Promise<Storage> = storage.create.bind(storage);
      const create = spyOn(storage, 'create').and.callFake(() => {
        state.readable = true;
        return connect();
      });

      expect(await uiStorage.getDataState()).toBe('data');
      expect(create).toHaveBeenCalledTimes(1);
    });
  });
});
