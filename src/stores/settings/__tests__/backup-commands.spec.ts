import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { ImportNotRolledBackError } from '../../../classes/importNotRolledBackError';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { Version } from '../../../classes/version/iVersion';
import { BrewReferencesService } from '../../../services/brewReferences/brew-references.service';
import { ChangeTrackingMigrationService } from '../../../services/changeTracking/change-tracking-migration.service';
import { DuplicateEntriesMigrationService } from '../../../services/changeTracking/duplicate-entries-migration.service';
import { PreImportBackupError } from '../../../services/preImportBackup/pre-import-backup.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIStorage } from '../../../services/uiStorage';
import { UIUpdate } from '../../../services/uiUpdate';
import { UiVersionStorage } from '../../../services/uiVersionStorage';
import { FakeStoreSource } from '../../../stores/core/__tests__/fake-store-source';
import { CollectionStore } from '../../../stores/core/collection-store';
import { StoreHub } from '../../../stores/core/store-hub';
import { createLegacyData } from '../../../test-utils/legacy-data-fixture';
import { BackupCommands, MissingFile } from '../backup-commands';
import { BackupContent } from '../backup-rules';

/** What an import of a prepared backup uses; the commands are not injected. */
function commandsWith(_options: {
  importBackup?: jasmine.Spy;
  reinitializeStorage?: (_path: string) => Promise<void>;
  storeHub?: StoreHub;
  addStandardMill?: boolean;
  repaired?: boolean;
}) {
  const storage = (_path: string) => ({
    getDBPath: () => _path,
    reinitializeStorage: () =>
      _options.reinitializeStorage?.(_path) ?? Promise.resolve(),
    storageReady: () => Promise.resolve(),
    getAllEntries: () => [],
    getRawEntries: () => [],
  });
  const uiExportImportHelper = {
    savesBackupBeforeImport: () => true,
    allCollectionsRead: () => undefined,
    // A rolled back import ends the import without reloading the storages.
    importBackup:
      _options.importBackup ??
      jasmine.createSpy('importBackup').and.resolveTo({ BACKUP: true }),
  };
  const uiLog = jasmine.createSpyObj('UILog', ['log', 'info', 'error']);
  const settingsCommands = {
    repairAfterImport: jasmine
      .createSpy('repairAfterImport')
      .and.resolveTo(_options.repaired ?? true),
  };
  const brewReferences = {
    addStandardMill: jasmine
      .createSpy('addStandardMill')
      .and.resolveTo(_options.addStandardMill ?? true),
  };
  // Reading the data anew ends with it, and it hides the loading spinner.
  const checkUpdate = jasmine.createSpy('checkUpdate').and.resolveTo();
  const commands = Object.create(BackupCommands.prototype) as BackupCommands;
  Object.assign(commands, {
    uiExportImportHelper,
    storeHub: _options.storeHub ?? new StoreHub(),
    uiLog,
    platform: { is: () => false },
    settingsStore: { settings: () => new Settings() },
    settingsCommands,
    brewReferences,
    uiPreparationStorage: storage('PREPARATION'),
    uiBeanStorage: storage('BEANS'),
    uiBrewStorage: storage('BREWS'),
    uiSettingsStorage: storage('SETTINGS'),
    uiRoastingMachineStorage: storage('ROASTING_MACHINES'),
    uiGreenBeanStorage: storage('GREEN_BEANS'),
    uiWaterStorage: storage('WATER'),
    uiVesselStorage: storage('VESSEL'),
    uiAccessoryStorage: storage('ACCESSORY'),
    uiVersionStorage: storage('VERSION'),
    uiGraphStorage: storage('GRAPH'),
    uiMillStorage: storage('MILL'),
    uiBaristamodeBrewStorage: storage('BARISTAMODE_BREWS'),
    sanremoProfileStorage: storage('SANREMO_PROFILES'),
    uiUpdate: { checkUpdate },
  });
  const run = () =>
    commands.importBackup(prepared(), '', 'Beanconqueror 2.zip');
  return {
    commands,
    run,
    checkUpdate,
    uiLog,
    settingsCommands,
    brewReferences,
    importBackup: uiExportImportHelper.importBackup,
  };
}

function prepared() {
  return {
    SETTINGS: [{ brew_view: '0', brew_order: { before: {} } }],
    BREWS: [],
  };
}

describe('BackupCommands before the first order of the brew fields as one list', () => {
  /** Commands over stored orders, which only back up through the helper. */
  function commandsOver(
    settingsOrder: object,
    preparationOrders: object[],
  ): { commands: BackupCommands; writeBackupBeforeChange: jasmine.Spy } {
    const writeBackupBeforeChange = jasmine
      .createSpy('writeBackupBeforeChange')
      .and.resolveTo(true);
    const commands = Object.assign(
      Object.create(BackupCommands.prototype) as BackupCommands,
      {
        uiExportImportHelper: { writeBackupBeforeChange },
        uiSettingsStorage: {
          getSettings: () => ({ brew_order: settingsOrder }),
        },
        uiPreparationStorage: {
          getAllEntries: () =>
            preparationOrders.map((brew_order) => ({ brew_order })),
        },
      },
    );
    return { commands, writeBackupBeforeChange };
  }

  it('backs up all data while neither the settings nor a method hold the list', async () => {
    const { commands, writeBackupBeforeChange } = commandsOver({}, [{}, {}]);

    expect(await commands.backupBeforeFirstFlatBrewOrder()).toBeTrue();

    expect(writeBackupBeforeChange).toHaveBeenCalledTimes(1);
  });

  it('lets the caller show the writing, and nothing where there is none', async () => {
    const during = jasmine
      .createSpy('during')
      .and.callFake((write: () => Promise<boolean>) => write());
    const stored = commandsOver({ fields: [] }, [{}]);

    expect(
      await stored.commands.backupBeforeFirstFlatBrewOrder(during),
    ).toBeTrue();
    expect(during).not.toHaveBeenCalled();

    const { commands, writeBackupBeforeChange } = commandsOver({}, [{}]);
    writeBackupBeforeChange.and.resolveTo(false);
    expect(await commands.backupBeforeFirstFlatBrewOrder(during)).toBeFalse();
    expect(during).toHaveBeenCalledTimes(1);
  });

  it('tells when that backup failed', async () => {
    const { commands, writeBackupBeforeChange } = commandsOver({}, [{}]);
    writeBackupBeforeChange.and.resolveTo(false);

    expect(await commands.backupBeforeFirstFlatBrewOrder()).toBeFalse();
  });

  it('backs up only once per installation: not for a second method, nor in a fresh tab', async () => {
    for (const [settingsOrder, preparationOrders] of [
      [{ fields: [] }, [{}, {}]],
      [{}, [{}, { fields: ['note'] }]],
    ] as const) {
      const { commands, writeBackupBeforeChange } = commandsOver(
        settingsOrder,
        [...preparationOrders],
      );

      expect(await commands.backupBeforeFirstFlatBrewOrder()).toBeTrue();

      expect(writeBackupBeforeChange).not.toHaveBeenCalled();
    }
  });
});

describe('BackupCommands.importBeansFromExcel', () => {
  it('hands the bytes of a roasted or green bean file to the Excel import', async () => {
    const commands = Object.create(BackupCommands.prototype) as BackupCommands;
    const uiExcel = {
      importBeansByExcel: jasmine.createSpy('roasted').and.resolveTo([]),
      importGreenBeansByExcel: jasmine.createSpy('green').and.resolveTo([]),
    };
    Object.assign(commands, { uiExcel });
    const bytes = new ArrayBuffer(3);

    await commands.importBeansFromExcel(bytes, 'roasted');
    await commands.importBeansFromExcel(bytes, 'green');

    expect(uiExcel.importBeansByExcel).toHaveBeenCalledOnceWith(bytes);
    expect(uiExcel.importGreenBeansByExcel).toHaveBeenCalledOnceWith(bytes);
  });
});

describe('BackupCommands importing a backup', () => {
  it('imports the content under the name of the file', async () => {
    const { run, importBackup } = commandsWith({});

    await run();

    expect(importBackup).toHaveBeenCalledOnceWith(
      prepared(),
      'import',
      'Beanconqueror 2.zip',
      false,
      jasmine.any(Function),
    );
  });

  it('tells that it saves the current data, and that it replaces the data only once the helper says so', async () => {
    const phases: string[] = [];
    let replacing: () => void = () => undefined;
    const { commands } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.callFake(
          (
            _data: unknown,
            _source: string,
            _fileName: string,
            _unreadable: boolean,
            _replacing: () => void,
          ) => {
            replacing = _replacing;
            phases.push('helper');
            return Promise.resolve({ BACKUP: true });
          },
        ),
    });

    await commands.importBackup(prepared(), '', 'a.zip', {
      onProgress: ({ phase }) => phases.push(phase),
    });
    expect(phases).toEqual(['backup', 'helper']);

    replacing();
    expect(phases).toEqual(['backup', 'helper', 'save']);
  });

  it('points imported brews at the standard mill and repairs the settings', async () => {
    const { run, uiLog, settingsCommands, brewReferences } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: false }),
    });

    expect(await run()).toEqual({
      kind: 'imported',
      missingFiles: [],
      finished: true,
      skipped: 0,
    });
    expect(brewReferences.addStandardMill).toHaveBeenCalledTimes(1);
    expect(settingsCommands.repairAfterImport).toHaveBeenCalledTimes(1);
    expect(uiLog.error).not.toHaveBeenCalled();
  });

  it('copies the files and repairs the settings once the data was read anew', async () => {
    const { commands, run, checkUpdate, brewReferences } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: false }),
    });
    const importFiles = spyOn(
      commands as unknown as {
        importFiles(_folder: string): Promise<unknown[]>;
      },
      'importFiles',
    ).and.resolveTo([]);

    await run();

    expect(checkUpdate).toHaveBeenCalledBefore(importFiles);
    expect(checkUpdate).toHaveBeenCalledBefore(brewReferences.addStandardMill);
  });

  it('copies no files when the import was rolled back', async () => {
    const { commands, run } = commandsWith({});
    const importFiles = spyOn(
      commands as unknown as {
        importFiles(_folder: string): Promise<unknown[]>;
      },
      'importFiles',
    ).and.resolveTo([]);

    await run();

    expect(importFiles).not.toHaveBeenCalled();
  });

  it('logs when the brews or the mill were not stored, or the settings not repaired', async () => {
    const { run, uiLog } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: false }),
      addStandardMill: false,
      repaired: false,
    });

    expect(await run()).toEqual({
      kind: 'imported',
      missingFiles: [],
      finished: false,
      skipped: 0,
    });
    expect(uiLog.error.calls.allArgs()).toEqual([
      ['Import - brews not pointed at the standard mill'],
      ['Import - imported settings not repaired'],
    ]);
  });

  for (const [step, failure] of [
    [
      'the brews were not pointed at the standard mill',
      { addStandardMill: false },
    ],
    ['the settings were not repaired', { repaired: false }],
  ] as const) {
    it(`does not call the import finished when ${step}`, async () => {
      const { run } = commandsWith({
        importBackup: jasmine
          .createSpy('importBackup')
          .and.resolveTo({ BACKUP: false }),
        ...failure,
      });

      expect(await run()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: false }),
      );
    });
  }

  it('says in English and German that the unfinished import is stored', () => {
    expect(en.IMPORT_STORED_NOT_FINISHED).toContain('Your data is stored');
    expect(de.IMPORT_STORED_NOT_FINISHED).toContain(
      'Deine Daten sind gespeichert',
    );
  });

  it('says that nothing was imported when the current data could not be saved, with the reason', async () => {
    const reason = new Error('disk full');
    const { run } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.rejectWith(new PreImportBackupError(reason)),
    });

    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'PRE_IMPORT_BACKUP_FAILED',
      cause: reason,
    });
  });

  it('says that no data was changed when the import was rolled back, with the error of the import', async () => {
    const cause = new TypeError('x is null');
    const { run, settingsCommands } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: true, cause }),
    });

    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
      cause,
    });
    expect(settingsCommands.repairAfterImport).not.toHaveBeenCalled();
  });

  for (const [backup, written, message] of [
    ['names the backup from before', true, 'IMPORT_NOT_ROLLED_BACK'],
    [
      'names no backup when none was written',
      false,
      'IMPORT_NOT_ROLLED_BACK_NO_BACKUP',
    ],
  ] as const) {
    it(`says that the data can be incomplete and ${backup} when the import could not be rolled back, with the error of the import`, async () => {
      const cause = new Error('quota exceeded');
      const { run } = commandsWith({
        importBackup: jasmine
          .createSpy('importBackup')
          .and.rejectWith(new ImportNotRolledBackError(written, cause)),
      });

      expect(await run()).toEqual({
        kind: 'failed',
        messageKey: message,
        cause,
      });
    });
  }

  it('says in English and German where the backup from before the import is found', () => {
    for (const texts of [en, de]) {
      expect(texts.IMPORT_NOT_ROLLED_BACK).toContain('pre-import');
      expect(texts.IMPORT_NOT_ROLLED_BACK).toContain(
        texts.FIND_AUTOMATIC_BACKUP_FILES,
      );
      expect(texts.IMPORT_NOT_ROLLED_BACK_NO_BACKUP).not.toContain(
        'pre-import',
      );
    }
  });

  it('says that the import was stored when loading the data again fails, with the error', async () => {
    const error = new Error('BEANS could not be read');
    const { commands, run } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: false }),
    });
    spyOn(
      commands as unknown as { reinitializeStorages(): Promise<void> },
      'reinitializeStorages',
    ).and.rejectWith(error);

    // Not "no data changed": the user would import the file again.
    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'IMPORT_STORED_RELOAD_FAILED',
      cause: error,
    });
  });

  it('says that the import was stored when a step after loading the data fails', async () => {
    const error = new Error('mill not read');
    const { run, brewReferences } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.resolveTo({ BACKUP: false }),
    });
    brewReferences.addStandardMill.and.rejectWith(error);

    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'IMPORT_STORED_RELOAD_FAILED',
      cause: error,
    });
  });

  it('says in English and German that the import was stored and to start the app again', () => {
    expect(en.IMPORT_STORED_RELOAD_FAILED).toContain('Import saved');
    expect(en.IMPORT_STORED_RELOAD_FAILED).toContain('start it again');
    expect(de.IMPORT_STORED_RELOAD_FAILED).toContain('Import gespeichert');
    expect(de.IMPORT_STORED_RELOAD_FAILED).toContain('starte sie neu');
  });

  it('keeps the message for other failures of the import, with their error', async () => {
    const error = new Error('current data not readable');
    const { run } = commandsWith({
      importBackup: jasmine.createSpy('importBackup').and.rejectWith(error),
    });

    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
      cause: error,
    });
  });
});

describe('BackupCommands collections', () => {
  it('reads a backup into and reloads every collection, in one order', async () => {
    const { commands } = commandsWith({});
    const storages = Object.values(commands).filter(
      (field): field is { getDBPath: () => string } =>
        typeof (field as { getDBPath?: unknown })?.getDBPath === 'function',
    );
    const prepared: string[] = [];
    for (const storage of storages) {
      const path = storage.getDBPath();
      storage.getDBPath = () => {
        prepared.push(path);
        return path;
      };
    }
    const reloaded: string[] = [];
    for (const storage of storages as unknown as {
      getDBPath: () => string;
      reinitializeStorage: () => Promise<void>;
    }[]) {
      const path = storage.getDBPath();
      storage.reinitializeStorage = () => {
        reloaded.push(path);
        return Promise.resolve();
      };
    }
    prepared.length = 0;

    commands.prepare({ SETTINGS: [{}] });
    await (
      commands as unknown as { reinitializeStorages(): Promise<void> }
    ).reinitializeStorages();

    // A collection missing in one of them would keep the data from before
    // the import, or be stored over the imported one.
    expect([...reloaded].sort()).toEqual(
      storages.map((storage) => storage.getDBPath()).sort(),
    );
    expect(reloaded).toContain('VESSEL');
    expect(reloaded).toContain('ACCESSORY');
    expect(prepared.slice(0, reloaded.length)).toEqual(reloaded);
  });
});

describe('BackupCommands reading a backup', () => {
  it('fills in the lists the file lacks and takes the filters for the current ratings', () => {
    const { commands } = commandsWith({});

    const reading = commands.prepare({ SETTINGS: [{ brew_view: 2 }] });

    expect(reading.kind).toBe('backup');
    const content = (reading as { content: Record<string, unknown> }).content;
    for (const list of [
      'PREPARATION',
      'BEANS',
      'BREWS',
      'ROASTING_MACHINES',
      'GREEN_BEANS',
      'WATER',
      'ACCESSORY',
      'VERSION',
      'GRAPH',
    ]) {
      expect(content[list]).withContext(list).toEqual([]);
    }
    expect((content.SETTINGS as { brew_view: string }[])[0].brew_view).toBe(
      '2',
    );
  });

  it('refuses a zip that is cut off or empty, as nothing in it can be imported', async () => {
    const { commands } = commandsWith({});
    // Reads the zip as the app does; nothing else of the helper is needed.
    Object.assign(commands, {
      uiExportImportHelper: Object.create(UIExportImportHelper.prototype),
    });
    const zipWriter = new ZipWriter(new BlobWriter());
    await zipWriter.add('Beanconqueror.json', new TextReader('{"BREWS":[]}'));
    const complete = new Uint8Array(
      await (await zipWriter.close()).arrayBuffer(),
    );

    for (const bytes of [
      complete.slice(0, complete.length / 2),
      new Uint8Array(0),
    ]) {
      expect(await commands.readZip(bytes)).toEqual({
        kind: 'refused',
        messageKey: 'IMPORT_NOT_A_BACKUP',
        problem: jasmine.stringMatching(/^The zip file cannot be read: /),
      });
    }
  });

  it('refuses a file that is no backup, and one without settings', () => {
    const { commands } = commandsWith({});

    expect(commands.prepare([])).toEqual({
      kind: 'refused',
      messageKey: 'IMPORT_NOT_A_BACKUP',
      problem: 'The file holds no JSON object',
    });
    expect(commands.prepare({ SETTINGS: [] })).toEqual({
      kind: 'refused',
      messageKey: 'INVALID_FILE_DATA',
      problem: jasmine.any(TypeError),
    });
  });

  it('replaces also the grinders and barista brews of the device when the backup holds none', () => {
    const { commands } = commandsWith({});

    const reading = commands.prepare({ SETTINGS: [{}], BREWS: [] });

    const content = (reading as { content: Record<string, unknown> }).content;
    expect(content.MILL).withContext('MILL').toEqual([]);
    expect(content.BARISTAMODE_BREWS)
      .withContext('BARISTAMODE_BREWS')
      .toEqual([]);
    expect(content.SANREMO_PROFILES)
      .withContext('SANREMO_PROFILES')
      .toEqual([]);
  });

  it('keeps the grinders and barista brews the backup holds', () => {
    const { commands } = commandsWith({});
    const mill = { config: { uuid: 'mill' } };
    const barista = { config: { uuid: 'barista' } };

    const reading = commands.prepare({
      SETTINGS: [{}],
      MILL: [mill],
      BARISTAMODE_BREWS: [barista],
    });

    const content = (reading as { content: Record<string, unknown> }).content;
    expect(content.MILL).toEqual([mill]);
    expect(content.BARISTAMODE_BREWS).toEqual([barista]);
  });
});

describe('BackupCommands replacing the data of the device with a backup', () => {
  class TestStorage extends StorageClass {
    public constructor(_path: string) {
      super(_path);
    }
  }

  const FIELDS: Record<string, string> = {
    uiBeanStorage: 'BEANS',
    uiPreparationStorage: 'PREPARATION',
    uiSettingsStorage: 'SETTINGS',
    uiBrewStorage: 'BREWS',
    uiMillStorage: 'MILL',
    uiVersionStorage: 'VERSION',
    uiGreenBeanStorage: 'GREEN_BEANS',
    uiRoastingMachineStorage: 'ROASTING_MACHINES',
    uiWaterStorage: 'WATER',
    uiVesselStorage: 'VESSEL',
    uiAccessoryStorage: 'ACCESSORY',
    uiGraphStorage: 'GRAPH',
    uiBaristamodeBrewStorage: 'BARISTAMODE_BREWS',
    sanremoProfileStorage: 'SANREMO_PROFILES',
  };

  const entry = (_uuid: string, _fields: object = {}) => ({
    ..._fields,
    config: { uuid: _uuid, unix_timestamp: 1 },
  });

  /**
   * Imports `file` over a device that holds `device`, with real collections
   * over one database. Like UIStorage.import(), the import writes only the
   * collections the prepared content holds.
   */
  async function importOver(
    _device: Record<string, unknown[]>,
    _file: Record<string, unknown>,
  ) {
    const database: Record<string, unknown> = structuredClone(_device);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIStorage,
          useValue: {
            getOrFail: (_key: string) =>
              Promise.resolve(structuredClone(database[_key] ?? null)),
            set: (_key: string, _value: unknown) => {
              database[_key] = structuredClone(_value);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', [
            'log',
            'info',
            'debug',
            'error',
          ]),
        },
      ],
    });
    const { commands } = commandsWith({
      importBackup: jasmine
        .createSpy('importBackup')
        .and.callFake((_content: Record<string, unknown>) => {
          Object.assign(database, structuredClone(_content));
          return Promise.resolve({ BACKUP: false });
        }),
    });
    const fields = commands as unknown as Record<string, unknown>;
    for (const [field, path] of Object.entries(FIELDS)) {
      const storage = TestBed.runInInjectionContext(
        () => new TestStorage(path),
      );
      await storage.initializeStorage();
      fields[field] = storage;
    }
    const brewReferences = Object.create(BrewReferencesService.prototype);
    Object.assign(brewReferences, {
      uiBrewStorage: fields.uiBrewStorage,
      uiMillStorage: fields.uiMillStorage,
    });
    fields.brewReferences = brewReferences;

    const reading = commands.prepare(_file);
    expect(reading.kind).toBe('backup');
    const outcome = await commands.importBackup(
      (reading as { content: BackupContent }).content,
      '',
      'Beanconqueror.zip',
    );
    expect(outcome.kind).toBe('imported');
    return { database, fields };
  }

  it('leaves no accessories of the device when the backup holds none', async () => {
    const { database, fields } = await importOver(
      { ACCESSORY: [entry('old-basket')] },
      { SETTINGS: [{}], BREWS: [] },
    );

    expect(database.ACCESSORY).toEqual([]);
    expect((fields.uiAccessoryStorage as StorageClass).getRawEntries()).toEqual(
      [],
    );
  });

  it('leaves only the grinder "Standard", with every imported brew on it, when the backup holds no grinders', async () => {
    const { database } = await importOver(
      {
        MILL: [entry('niche', { name: 'Niche' }), entry('comandante')],
        BREWS: [entry('brew-of-device', { mill: 'niche' })],
      },
      {
        SETTINGS: [{}],
        BREWS: [entry('imported-1', { mill: '' }), entry('imported-2')],
      },
    );

    const mills = database.MILL as { name: string; config: { uuid: string } }[];
    expect(mills.map((_mill) => _mill.name)).toEqual(['Standard']);
    const brews = database.BREWS as {
      mill: string;
      config: { uuid: string };
    }[];
    expect(brews.map((_brew) => _brew.config.uuid)).toEqual([
      'imported-1',
      'imported-2',
    ]);
    for (const brew of brews) {
      expect(brew.mill)
        .withContext(brew.config.uuid)
        .toBe(mills[0].config.uuid);
    }
  });

  it('removes the barista brews of the device when the backup holds none', async () => {
    const { database } = await importOver(
      { BARISTAMODE_BREWS: [entry('shot-1'), entry('shot-2')] },
      { SETTINGS: [{}], BREWS: [] },
    );

    expect(database.BARISTAMODE_BREWS).toEqual([]);
  });

  it('restores the Sanremo profiles and slot journal of the backup and reads them anew', async () => {
    const profile = entry('profile', { kind: 'profile', name: 'Turbo' });
    const slot = entry('slot', { kind: 'slot', machine: 'you', slot: 11 });
    const { database, fields } = await importOver(
      { SANREMO_PROFILES: [entry('of-device', { kind: 'profile' })] },
      { SETTINGS: [{}], BREWS: [], SANREMO_PROFILES: [profile, slot] },
    );

    expect(database.SANREMO_PROFILES).toEqual([profile, slot]);
    // Read anew: a write of the old entries would replace the restored ones.
    expect(
      (fields.sanremoProfileStorage as StorageClass).getRawEntries(),
    ).toEqual([profile, slot]);
  });
});

describe('BackupCommands keeping the stores while it imports', () => {
  interface Entry {
    config: { uuid: string };
  }
  let hub: StoreHub;
  let beans: FakeStoreSource;
  let store: CollectionStore<Entry>;
  /** What the stored beans were read as when the import ran. */
  let seenDuring: string[];

  const stored = (uuid: string): Entry => ({ config: { uuid } });
  const shown = () => store.entries().map((e) => e.config.uuid);

  beforeEach(async () => {
    hub = new StoreHub();
    beans = new FakeStoreSource();
    await beans.load([stored('old')]);
    store = new CollectionStore<Entry>(
      beans,
      (json) => JSON.parse(json) as Entry,
      { error: () => undefined },
      (e) => e,
      hub,
    );
    expect(shown()).toEqual(['old']);
    seenDuring = [];
  });

  function importing(
    _result: { BACKUP: boolean } | Error,
    _reread?: () => void,
  ) {
    const importBackup = jasmine.createSpy('importBackup').and.callFake(() => {
      seenDuring.push(hub.loadState(), ...shown());
      return _result instanceof Error
        ? Promise.reject(_result)
        : Promise.resolve(_result);
    });
    return commandsWith({
      importBackup,
      storeHub: hub,
      reinitializeStorage: (_path) => {
        if (_path === 'BEANS') {
          _reread?.();
          seenDuring.push(...shown());
          return beans.isRead()
            ? Promise.resolve()
            : Promise.reject(new Error('BEANS not read'));
        }
        return Promise.resolve();
      },
    });
  }

  it('shows the beans from before while the import runs, and the imported ones after it', async () => {
    const { run } = importing({ BACKUP: false }, () =>
      beans.reread([stored('imported')]),
    );

    await run();

    expect(seenDuring).toEqual(['reloading', 'old', 'old']);
    expect(hub.loadState()).toBe('ready');
    expect(shown()).toEqual(['imported']);
  });

  it('keeps showing the beans when they cannot be read after the import', async () => {
    const { run } = importing({ BACKUP: false }, () =>
      beans.reread('unreadable'),
    );

    expect(await run()).toEqual({
      kind: 'failed',
      messageKey: 'IMPORT_STORED_RELOAD_FAILED',
      cause: jasmine.any(Error),
    });
    expect(hub.loadState()).toBe('ready');
    expect(shown()).toEqual(['old']);
  });

  it('keeps showing the beans when the import was rolled back', async () => {
    const { run } = importing({ BACKUP: true });

    await run();

    expect(seenDuring).toEqual(['reloading', 'old']);
    expect(hub.loadState()).toBe('ready');
    expect(shown()).toEqual(['old']);
  });

  it('ends the reload when the import fails', async () => {
    const { run } = importing(new Error('current data not readable'));

    await run();

    expect(hub.loadState()).toBe('ready');
    expect(shown()).toEqual(['old']);
  });
});

describe('BackupCommands loading the collections again after an import', () => {
  class TestStorage extends StorageClass {
    public constructor(_path: string) {
      super(_path);
    }
  }

  const entry = (_uuid: string) => ({
    config: { uuid: _uuid, unix_timestamp: 1 },
  });

  const FIELDS: Record<string, string> = {
    uiBeanStorage: 'BEANS',
    uiPreparationStorage: 'PREPARATION',
    uiSettingsStorage: 'SETTINGS',
    uiBrewStorage: 'BREWS',
    uiMillStorage: 'MILL',
    uiVersionStorage: 'VERSION',
    uiGreenBeanStorage: 'GREEN_BEANS',
    uiRoastingMachineStorage: 'ROASTING_MACHINES',
    uiWaterStorage: 'WATER',
    uiVesselStorage: 'VESSEL',
    uiAccessoryStorage: 'ACCESSORY',
    uiGraphStorage: 'GRAPH',
    uiBaristamodeBrewStorage: 'BARISTAMODE_BREWS',
    sanremoProfileStorage: 'SANREMO_PROFILES',
  };

  /**
   * The commands with real collections over one database. Every collection was
   * read with an entry from before the import; `unreadable` lists the keys
   * that cannot be read from then on.
   */
  async function pageAfterStart() {
    const database: Record<string, unknown> = {};
    for (const path of Object.values(FIELDS)) {
      database[path] = [entry(`old-${path}`)];
    }
    const unreadable = new Set<string>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIStorage,
          useValue: {
            getOrFail: (_key: string) =>
              unreadable.has(_key)
                ? Promise.reject(new Error(`${_key} could not be read`))
                : Promise.resolve(structuredClone(database[_key] ?? null)),
            set: (_key: string, _value: unknown) => {
              database[_key] = structuredClone(_value);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            info: () => undefined,
            debug: () => undefined,
            error: () => undefined,
          },
        },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue({
      showMessage: () => Promise.resolve(),
    } as any);
    const checkUpdate = jasmine.createSpy('checkUpdate').and.resolveTo();
    const allCollectionsRead = jasmine.createSpy('allCollectionsRead');
    const page = Object.create(BackupCommands.prototype);
    page.uiUpdate = { checkUpdate };
    page.uiExportImportHelper = { allCollectionsRead };
    page.uiLog = TestBed.inject(UILog);
    const storages: Record<string, TestStorage> = {};
    for (const [field, path] of Object.entries(FIELDS)) {
      const storage = TestBed.runInInjectionContext(
        () => new TestStorage(path),
      );
      await storage.initializeStorage();
      storages[path] = storage;
      page[field] = storage;
    }
    const importData = () => {
      for (const path of Object.values(FIELDS)) {
        database[path] = [entry(`imported-${path}`)];
      }
    };
    return {
      page,
      database,
      unreadable,
      storages,
      importData,
      checkUpdate,
      allCollectionsRead,
    };
  }

  const uuids = (_entries: unknown): string[] =>
    (_entries as { config: { uuid: string } }[]).map(
      (_entry) => _entry.config.uuid,
    );

  it('reads every collection and runs the update check', async () => {
    const { page, storages, importData, checkUpdate, allCollectionsRead } =
      await pageAfterStart();
    importData();

    await page.reinitializeStorages();

    for (const [path, storage] of Object.entries(storages)) {
      expect(uuids(storage.getAllEntries())).toEqual([`imported-${path}`]);
    }
    // As after an import: updates of imported data run also when the
    // backup lists them as done.
    expect(checkUpdate).toHaveBeenCalledOnceWith(true);
    // The internal backup may be written again.
    expect(allCollectionsRead).toHaveBeenCalledTimes(1);
  });

  it('reads the other collections also when one cannot be read', async () => {
    const {
      page,
      database,
      unreadable,
      storages,
      importData,
      checkUpdate,
      allCollectionsRead,
    } = await pageAfterStart();
    importData();
    unreadable.add('BEANS');

    await expectAsync(page.reinitializeStorages()).toBeRejected();
    expect(allCollectionsRead).not.toHaveBeenCalled();

    for (const [path, storage] of Object.entries(storages)) {
      expect(uuids(storage.getAllEntries()))
        .withContext(path)
        .toEqual(path === 'BEANS' ? [] : [`imported-${path}`]);
    }
    // A collection left with the entries from before the import would store
    // them over the imported ones with its next write.
    const result = await storages.BREWS.addAndConfirm({ config: {} });
    expect(result.saved).toBeTrue();
    expect(uuids(database.BREWS)).toEqual([
      'imported-BREWS',
      result.entry.config.uuid,
    ]);
    expect(checkUpdate).not.toHaveBeenCalled();
  });

  it('keeps the collection that cannot be read unwritten and names it', async () => {
    const { page, database, unreadable, storages, importData } =
      await pageAfterStart();
    importData();
    unreadable.add('BEANS');
    unreadable.add('WATER');

    await expectAsync(page.reinitializeStorages()).toBeRejectedWithError(
      /BEANS, WATER/,
    );
    expect((await storages.BEANS.addAndConfirm({ config: {} })).saved).toBe(
      false,
    );
    expect(uuids(database.BEANS)).toEqual(['imported-BEANS']);
  });
});

describe('BackupCommands importing a backup of an older version', () => {
  class TestStorage extends StorageClass {
    public constructor(_path: string) {
      super(_path);
    }
  }

  const COLLECTIONS: Record<string, string> = {
    uiBeanStorage: 'BEANS',
    uiPreparationStorage: 'PREPARATION',
    uiBrewStorage: 'BREWS',
    uiMillStorage: 'MILL',
    uiGreenBeanStorage: 'GREEN_BEANS',
    uiRoastingMachineStorage: 'ROASTING_MACHINES',
    uiWaterStorage: 'WATER',
    uiVesselStorage: 'VESSEL',
    uiAccessoryStorage: 'ACCESSORY',
    uiGraphStorage: 'GRAPH',
    uiBaristamodeBrewStorage: 'BARISTAMODE_BREWS',
    sanremoProfileStorage: 'SANREMO_PROFILES',
  };

  let database: Record<string, unknown>;
  let instanceBefore: UISettingsStorage;

  beforeEach(() => {
    instanceBefore = UISettingsStorage.instance;
  });

  afterEach(() => {
    UISettingsStorage.instance = instanceBefore;
  });

  /**
   * The commands after a start with current data, with real collections, real
   * settings, version and data updates over one database. The migrations
   * of UPDATE_16 to UPDATE_20 have their own tests and only report done.
   */
  async function pageAfterStart() {
    database = createLegacyData({ brews: 2, beans: 1, dataUpdatesDone: 22 });
    const storages: Record<string, StorageClass> = {};
    const uiExportImportHelper = {
      allCollectionsRead: () => undefined,
      writeBackupBeforeMigration: () => Promise.resolve(true),
    };
    const done = { run: () => Promise.resolve(true) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UIUpdate,
        UISettingsStorage,
        UiVersionStorage,
        {
          provide: UIStorage,
          useValue: {
            getDataState: () => Promise.resolve('data'),
            getOrFail: (_key: string) =>
              Promise.resolve(structuredClone(database[_key] ?? null)),
            set: (_key: string, _value: unknown) => {
              database[_key] = structuredClone(_value);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', [
            'log',
            'info',
            'debug',
            'error',
          ]),
        },
        ...[
          [UIBeanStorage, 'BEANS'],
          [UIPreparationStorage, 'PREPARATION'],
          [UIBrewStorage, 'BREWS'],
          [UIMillStorage, 'MILL'],
        ].map(([token, path]) => ({
          provide: token,
          useFactory: () => storages[path as string],
        })),
        { provide: ChangeTrackingMigrationService, useValue: done },
        { provide: DuplicateEntriesMigrationService, useValue: done },
        {
          provide: BrewReferencesService,
          useValue: {
            removeForeignTools: () => Promise.resolve(true),
            repairStandardMill: () => Promise.resolve(true),
            moveVesselsIntoList: () => Promise.resolve(true),
          },
        },
        { provide: UIExportImportHelper, useValue: uiExportImportHelper },
        {
          provide: UIAlert,
          useValue: { isLoadingSpinnerShown: () => false },
        },
        { provide: Platform, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIHelper, useValue: {} },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue({
      showMessage: () => Promise.resolve(),
    } as any);
    const page = Object.create(BackupCommands.prototype);
    for (const [field, path] of Object.entries(COLLECTIONS)) {
      const storage = TestBed.runInInjectionContext(
        () => new TestStorage(path),
      );
      await storage.initializeStorage();
      storages[path] = storage;
      page[field] = storage;
    }
    page.uiSettingsStorage = TestBed.inject(UISettingsStorage);
    page.uiVersionStorage = TestBed.inject(UiVersionStorage);
    await page.uiSettingsStorage.initializeStorage();
    await page.uiVersionStorage.initializeStorage();
    page.uiUpdate = TestBed.inject(UIUpdate);
    page.uiExportImportHelper = uiExportImportHelper;
    page.uiLog = TestBed.inject(UILog);
    return page as { reinitializeStorages(): Promise<void> };
  }

  it('runs the data updates the backup has not done', async () => {
    const page = await pageAfterStart();
    // A backup from before UPDATE_12, with the filters of the scale on.
    const backup = createLegacyData({
      brews: 2,
      beans: 1,
      dataUpdatesDone: 11,
    });
    const [settings] = backup.SETTINGS;
    settings.bluetooth_ignore_anomaly_values = true;
    settings.bluetooth_ignore_negative_values = true;
    Object.assign(database, structuredClone(backup));

    await page.reinitializeStorages();

    const [storedSettings] = database.SETTINGS as Settings[];
    expect(storedSettings.bluetooth_ignore_anomaly_values).toBeFalse();
    expect(storedSettings.bluetooth_ignore_negative_values).toBeFalse();
    const [version] = database.VERSION as Version[];
    for (let i = 1; i <= 20; i++) {
      expect(version.updatedDataVersions)
        .withContext(`UPDATE_${i}`)
        .toContain(`UPDATE_${i}`);
    }
  });
});

describe('BackupCommands avoiding legacy class-instance caches during import', () => {
  it('reads raw entries instead of getAllEntries in deviceSummary and importFiles', async () => {
    const makeStorage = (path: string, entries: unknown[]) => ({
      getDBPath: () => path,
      getRawEntries: jasmine
        .createSpy(`${path}.getRawEntries`)
        .and.returnValue(entries),
      getAllEntries: jasmine
        .createSpy(`${path}.getAllEntries`)
        .and.returnValue(entries),
    });
    const brewStorage = makeStorage('BREWS', [
      { config: { uuid: 'b1', unix_timestamp: 100 } },
    ]);
    const beanStorage = makeStorage('BEANS', [
      { name: 'Ethiopia', config: { uuid: 'bean1', unix_timestamp: 100 } },
    ]);
    const empty = (path: string) => makeStorage(path, []);
    const commands = Object.assign(
      Object.create(BackupCommands.prototype) as Record<string, unknown>,
      {
        platform: { is: (name: string) => name === 'capacitor' },
        uiBrewStorage: brewStorage,
        uiBeanStorage: beanStorage,
        uiPreparationStorage: empty('PREPARATION'),
        uiMillStorage: empty('MILL'),
        uiGreenBeanStorage: empty('GREEN_BEANS'),
        uiRoastingMachineStorage: empty('ROASTING_MACHINES'),
        uiWaterStorage: empty('WATER'),
        uiVesselStorage: empty('VESSEL'),
        uiAccessoryStorage: empty('ACCESSORY'),
        uiGraphStorage: empty('GRAPH'),
        uiBaristamodeBrewStorage: empty('BARISTAMODE_BREWS'),
      },
    ) as unknown as BackupCommands;

    const summary = commands.deviceSummary();
    expect(summary.counts.BREWS).toBe(1);
    expect(summary.counts.BEANS).toBe(1);

    const missing = await (
      commands as unknown as {
        importFiles(folder: string): Promise<unknown[]>;
      }
    ).importFiles('backup-dir');
    expect(missing).toEqual([]);
    expect(brewStorage.getAllEntries).not.toHaveBeenCalled();
    expect(beanStorage.getAllEntries).not.toHaveBeenCalled();
    expect(brewStorage.getRawEntries).toHaveBeenCalled();
    expect(beanStorage.getRawEntries).toHaveBeenCalled();
  });

  it('reports a missing photo of a stored entry without config instead of failing', async () => {
    const storage = (path: string, entries: unknown[]) => ({
      getDBPath: () => path,
      getRawEntries: () => entries,
    });
    const empty = (path: string) => storage(path, []);
    const commands = Object.assign(
      Object.create(BackupCommands.prototype) as Record<string, unknown>,
      {
        platform: { is: (name: string) => name === 'capacitor' },
        importFile: () => Promise.resolve(false),
        uiBrewStorage: empty('BREWS'),
        uiBeanStorage: storage('BEANS', [{ attachments: ['beans/photo.jpg'] }]),
        uiPreparationStorage: empty('PREPARATION'),
        uiMillStorage: empty('MILL'),
        uiGreenBeanStorage: empty('GREEN_BEANS'),
        uiRoastingMachineStorage: empty('ROASTING_MACHINES'),
        uiWaterStorage: empty('WATER'),
        uiVesselStorage: empty('VESSEL'),
        uiAccessoryStorage: empty('ACCESSORY'),
        uiGraphStorage: empty('GRAPH'),
        uiBaristamodeBrewStorage: empty('BARISTAMODE_BREWS'),
      },
    ) as unknown as {
      importFiles(folder: string): Promise<MissingFile[]>;
    };

    const missing = await commands.importFiles('backup-dir');

    expect(missing).toEqual([
      {
        collection: 'BEANS',
        name: undefined,
        unixTimestamp: undefined,
        path: 'beans/photo.jpg',
      },
    ]);
  });
});

describe('BackupCommands finding backups to restore', () => {
  function commandsOver(_files: {
    internal?: boolean;
    beforeImport?: number;
    automatic?: number;
    failing?: boolean;
  }) {
    const commands = Object.create(BackupCommands.prototype) as BackupCommands;
    Object.assign(commands, {
      uiFileHelper: {
        statInternalFile: () =>
          Promise.resolve(
            _files.internal ? { name: 'Beanconqueror.zip' } : undefined,
          ),
        listAutomaticBackupFiles: () =>
          _files.failing
            ? Promise.reject(new Error('not listed'))
            : Promise.resolve(new Array(_files.automatic ?? 0).fill({})),
      },
      preImportBackup: {
        list: () =>
          Promise.resolve(new Array(_files.beforeImport ?? 0).fill({})),
      },
    });
    return { commands };
  }

  it('finds the internal backup, one before an import or an automatic one', async () => {
    for (const files of [
      { internal: true },
      { beforeImport: 1 },
      { automatic: 2 },
    ]) {
      expect(await commandsOver(files).commands.hasBackupToRestore())
        .withContext(JSON.stringify(files))
        .toBeTrue();
    }
  });

  it('finds none on a new installation', async () => {
    expect(await commandsOver({}).commands.hasBackupToRestore()).toBeFalse();
  });

  it('counts automatic backups that cannot be listed as none, as the list does', async () => {
    expect(
      await commandsOver({ failing: true }).commands.hasBackupToRestore(),
    ).toBeFalse();
    expect(
      await commandsOver({
        failing: true,
        beforeImport: 1,
      }).commands.hasBackupToRestore(),
    ).toBeTrue();
  });
});
