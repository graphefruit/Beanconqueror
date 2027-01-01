import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
// The plugin objects are proxies that cannot be spied on; the web
// implementations behind them can.
import { FilesystemWeb } from '@capacitor/filesystem/dist/esm/web';
import { ShareWeb } from '@capacitor/share/dist/esm/web';
import { FilePickerWeb } from '@capawesome/capacitor-file-picker/dist/esm/web';
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { ATTACHMENT_MANIFEST_STORAGE_KEY } from '../../../../classes/changeTracking/localStorageKeys';
import { ImportNotRolledBackError } from '../../../../classes/importNotRolledBackError';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import {
  CopyFolderFilesOptions,
  FolderCopier,
  FolderFileResult,
} from '../../../../native/folder-import';
import { AttachmentManifestService } from '../../../../services/attachmentManifest/attachment-manifest.service';
import { NotABackupError } from '../../../../services/backup-format-rules';
import { UIAccessoryStorage } from '../../../../services/uiAccessoryStorage';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBaristamodeBrewStorage } from '../../../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../../services/uiExportImportHelper';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../../../services/uiGreenBeanStorage';
import { UILog } from '../../../../services/uiLog';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../../../services/uiRoastingMachineStorage';
import { UIVesselStorage } from '../../../../services/uiVesselStorage';
import { UIWaterStorage } from '../../../../services/uiWaterStorage';
import { FlowFiles } from '../../../../stores/brews/flow-files';
import { StoreHub } from '../../../../stores/core/store-hub';
import { SanremoProfileStorage } from '../../../../stores/sanremo/sanremo-profile-storage';
import {
  BackupCommands,
  ImportOutcome,
} from '../../../../stores/settings/backup-commands';
import { ImportProgress } from '../../../../stores/settings/folder-import-rules';
import { DataSummary } from '../../../../stores/settings/import-sheet-rules';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { DataBackupComponent } from '../data-backup.component';
import {
  IMPORT_SHEET_ID,
  ImportRun,
  ImportSheetComponent,
  ImportSheetResult,
} from '../import-sheet.component';

const EXPORT_DIR = 'Download/Beanconqueror_export';
const ZIP = 'the zip with the data';

/** A method of the web implementation, to call it from its replacement. */
function original(
  _name: 'mkdir' | 'writeFile' | 'copy' | 'rename' | 'deleteFile',
) {
  const method = Object.getOwnPropertyDescriptor(FilesystemWeb.prototype, _name)
    .value as (this: FilesystemWeb, _options: unknown) => Promise<never>;
  // Whatever it resolves to is handed on untouched.
  return (_self: FilesystemWeb, _options: unknown) =>
    method.call(_self, _options);
}

/** Empties the files the web implementation keeps in IndexedDB. */
async function clearFiles(): Promise<void> {
  await (Filesystem as unknown as FilesystemWeb).clear();
}

async function write(
  _path: string,
  _text: string,
  _directory?: Directory,
): Promise<void> {
  await Filesystem.writeFile({
    path: _path,
    directory: _directory,
    data: _text,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

/** The text of the file, or undefined when there is none. */
async function read(
  _path: string,
  _directory?: Directory,
): Promise<string | undefined> {
  try {
    const { data } = await Filesystem.readFile({
      path: _path,
      directory: _directory,
      encoding: Encoding.UTF8,
    });
    return data as string;
  } catch {
    return undefined;
  }
}

/** The export folder and the folders of the graphs in it. */
async function makeFolders(_more: string[] = []): Promise<void> {
  for (const folder of [
    'brews',
    'graphs',
    'importedGraph',
    'baristamode',
    ..._more,
  ]) {
    await Filesystem.mkdir({
      path: `${EXPORT_DIR}/${folder}`,
      directory: Directory.External,
      recursive: true,
    });
  }
}

/** Every file below the folder, with its path from there. */
async function filesIn(_path: string, _directory?: Directory) {
  const found: string[] = [];
  const walk = async (_folder: string) => {
    let entries: { name: string; type: string }[];
    try {
      entries = (
        await Filesystem.readdir({ path: _folder, directory: _directory })
      ).files;
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = `${_folder}/${entry.name}`;
      if (entry.type === 'directory') {
        await walk(path);
      } else {
        found.push(path.substring(_path.length + 1));
      }
    }
  };
  await walk(_path);
  return found.sort();
}

const entry = (_uuid: string, _changes: object = {}) => ({
  config: { uuid: _uuid },
  attachments: [] as string[],
  ..._changes,
});

/**
 * Copies out of a picked folder that holds `_files` (path → text), as the
 * plugins of Android and iOS do: a file the app has with the same length
 * (photo) or text (graph) is unchanged.
 */
function folderCopy(_files: Record<string, string>) {
  return jasmine
    .createSpy('copyFiles')
    .and.callFake(async (_options: CopyFolderFilesOptions) => {
      const results: FolderFileResult[] = [];
      for (const { candidates, target, compare } of _options.items) {
        const source = candidates.find((_path) => _path in _files);
        if (source === undefined) {
          results.push('absent');
          continue;
        }
        const app = await read(
          `${_options.existing.replace(/\/$/, '')}/${target}`,
        );
        const text = _files[source];
        if (
          app !== undefined &&
          ((compare === 'size' && app.length === text.length) ||
            (compare === 'content' && app === text))
        ) {
          results.push('unchanged');
          continue;
        }
        await write(`${_options.to}/${target}`, text);
        results.push('copied');
      }
      return { results };
    });
}

interface PageUnderTest {
  export(): Promise<void>;
  import(): Promise<void>;
  exportToSafDirectoryAndroid(): Promise<void>;
  exportToFolderIos(): Promise<void>;
  importFromDirectoryAndroid(): Promise<void>;
  importFromFolderIos(): Promise<void>;
  importBeansExcel(_kind?: 'roasted' | 'green'): Promise<void>;
  exportBrewByWeight(_machine: string): Promise<void>;
  excelExport(): Promise<void>;
  readAndImport(
    _mode: string,
    _file: string,
    _directory: string,
    _name: string,
  ): Promise<void>;
  importReading(
    _reading: unknown,
    _directory: string,
    _name: string,
    _copier?: FolderCopier,
  ): Promise<void>;
  missingFileLines(_missing: readonly unknown[]): string[];
}

interface CommandsUnderTest {
  prepare(_content: unknown): unknown;
  importFiles(
    _directory: string,
    _staging?: {
      unchanged: Set<string>;
      staged: Set<string>;
      tried: Set<string>;
      copier: FolderCopier;
    },
  ): Promise<unknown[]>;
}

describe('DataBackupComponent files of an export and an import', () => {
  let database: MemoryDatabase;
  let page: PageUnderTest;
  let commands: CommandsUnderTest;
  let log: { error: jasmine.Spy; info: jasmine.Spy; log: jasmine.Spy };
  let showMessage: jasmine.Spy;
  let showMessageWithDetails: jasmine.Spy;
  let showMessageWithList: jasmine.Spy;
  let hideLoadingSpinner: jasmine.Spy;
  let showLoadingSpinner: jasmine.Spy;
  /** What the card over the page said, one after the other, until it was gone. */
  let card: string[];
  let deviceKeepAwake: jasmine.Spy;
  let deviceAllowSleepAgain: jasmine.Spy;
  let share: jasmine.Spy;
  let buildExportZIP: jasmine.Spy;
  let exportBrewByWeightsSmall: jasmine.Spy;
  let manifest: AttachmentManifestService | undefined;
  /** The component and its commands. */
  let components: Record<string, unknown>[];
  let storages: {
    beans: UIBeanStorage;
    brews: UIBrewStorage;
    preparations: UIPreparationStorage;
    mills: UIMillStorage;
    waters: UIWaterStorage;
    vessels: UIVesselStorage;
    accessories: UIAccessoryStorage;
    greenBeans: UIGreenBeanStorage;
    roastingMachines: UIRoastingMachineStorage;
    graphs: UIGraphStorage;
    baristaBrews: UIBaristamodeBrewStorage;
  };

  /** Eight collections with a photo each, graphs of every kind. */
  function seedDatabase(): void {
    database.values.set('BEANS', [
      entry('bean-1', { attachments: ['photo_bean.jpg', 'photo_bean2.png'] }),
    ]);
    database.values.set('BREWS', [
      entry('brew-1', {
        attachments: ['photo_brew.jpg'],
        flow_profile: 'brews/brew-1_flow_profile.json',
      }),
      entry('brew-2', {
        flow_profile: '',
        reference_flow_profile: { type: 'IMPORTED_GRAPH', uuid: 'x' },
      }),
      entry('brew-3', { reference_flow_profile: { type: 'BREW', uuid: 'y' } }),
    ]);
    database.values.set('PREPARATION', [
      entry('prep-1', { attachments: ['photo_prep.jpg'] }),
    ]);
    database.values.set('MILL', [
      entry('mill-1', { attachments: ['photo_mill.jpg'] }),
    ]);
    database.values.set('WATER', [
      entry('water-1', { attachments: ['photo_water.jpg'] }),
    ]);
    database.values.set('ACCESSORY', [
      entry('accessory-1', { attachments: ['photo_accessory.jpg'] }),
    ]);
    database.values.set('GREEN_BEANS', [
      entry('green-1', { attachments: ['photo_green.jpg'] }),
    ]);
    database.values.set('ROASTING_MACHINES', [
      entry('machine-1', { attachments: ['photo_machine.jpg'] }),
    ]);
    database.values.set('GRAPH', [
      entry('graph-1', { flow_profile: 'graphs/graph-1_flow_profile.json' }),
      entry('graph-2', { flow_profile: '' }),
    ]);
    database.values.set('BARISTAMODE_BREWS', [
      entry('barista-1', {
        flow_profile: 'baristamode/barista-1_flow_profile.json',
      }),
      entry('barista-2', { flow_profile: '' }),
    ]);
  }

  /** Every file the seeded entries refer to, with its path as content. */
  const SEEDED_FILES = [
    'baristamode/barista-1_flow_profile.json',
    'brews/brew-1_flow_profile.json',
    'graphs/graph-1_flow_profile.json',
    'importedGraph/brew-2_flow_profile.json',
    'photo_accessory.jpg',
    'photo_bean.jpg',
    'photo_bean2.png',
    'photo_brew.jpg',
    'photo_green.jpg',
    'photo_machine.jpg',
    'photo_mill.jpg',
    'photo_prep.jpg',
    'photo_water.jpg',
  ];

  async function createPage(_platforms: string[]): Promise<void> {
    const platform = {
      is: (_name: string) => _platforms.includes(_name),
      platforms: () => _platforms,
    };
    const alert = {
      showMessage,
      showMessageWithDetails,
      showLoadingSpinner,
      hideLoadingSpinner,
      withLoadingSpinner: async <T>(
        _work: () => Promise<T>,
        _message: string,
      ) => {
        await showLoadingSpinner(_message);
        try {
          return await _work();
        } finally {
          await hideLoadingSpinner();
        }
      },
      setLoadingCount: (_key: string, _done: number, _total: number) => {
        card.push(`${_key} ${_done}/${_total}`);
      },
      setLoadingSpinnerMessage: (_key: string) => {
        card.push(_key);
      },
    };
    const providers = database.providers();
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(alert);
    TestBed.configureTestingModule({
      providers: [
        ...providers,
        UIFileHelper,
        { provide: Platform, useValue: platform },
      ],
    });
    log = TestBed.inject(UILog) as unknown as typeof log;
    storages = {
      beans: TestBed.inject(UIBeanStorage),
      brews: TestBed.inject(UIBrewStorage),
      preparations: TestBed.inject(UIPreparationStorage),
      mills: TestBed.inject(UIMillStorage),
      waters: TestBed.inject(UIWaterStorage),
      vessels: TestBed.inject(UIVesselStorage),
      accessories: TestBed.inject(UIAccessoryStorage),
      greenBeans: TestBed.inject(UIGreenBeanStorage),
      roastingMachines: TestBed.inject(UIRoastingMachineStorage),
      graphs: TestBed.inject(UIGraphStorage),
      baristaBrews: TestBed.inject(UIBaristamodeBrewStorage),
    };
    for (const storage of Object.values(storages)) {
      await storage.initializeStorage();
    }
    // Not created by Angular: only the services that are set here take part
    // in moving files.
    const backup = Object.create(BackupCommands.prototype) as Record<
      string,
      unknown
    >;
    Object.assign(backup, {
      platform,
      uiLog: log,
      uiFileHelper: TestBed.inject(UIFileHelper),
      flowFiles: TestBed.inject(FlowFiles),
      uiExportImportHelper: Object.assign(
        Object.create(UIExportImportHelper.prototype),
        {
          buildExportZIP,
          injector: TestBed.inject(Injector),
        },
      ),
      storeHub: new StoreHub(),
      settingsStore: { settings: () => new Settings() },
      // The standard grinder and the settings after an import have tests of
      // their own.
      brewReferences: { addStandardMill: () => Promise.resolve(true) },
      settingsCommands: { repairAfterImport: () => Promise.resolve(true) },
      uiBeanStorage: storages.beans,
      uiBrewStorage: storages.brews,
      uiPreparationStorage: storages.preparations,
      uiMillStorage: storages.mills,
      uiWaterStorage: storages.waters,
      uiVesselStorage: storages.vessels,
      uiAccessoryStorage: storages.accessories,
      uiGreenBeanStorage: storages.greenBeans,
      uiRoastingMachineStorage: storages.roastingMachines,
      uiGraphStorage: storages.graphs,
      uiBaristamodeBrewStorage: storages.baristaBrews,
      sanremoProfileStorage: TestBed.inject(SanremoProfileStorage),
      uiSettingsStorage: { getDBPath: () => 'SETTINGS' },
      uiVersionStorage: { getDBPath: () => 'VERSION' },
    });
    const created = Object.create(DataBackupComponent.prototype) as Record<
      string,
      unknown
    >;
    Object.assign(created, {
      platform,
      isAndroid: _platforms.includes('android'),
      isIos: _platforms.includes('ios'),
      backup,
      uiLog: log,
      uiAlert: alert,
      uiAnalytics: { trackEvent: () => undefined },
      translate: { instant: (_key: string) => _key },
      uiExcel: { exportBrewByWeightsSmall },
      uiHelper: { deviceKeepAwake, deviceAllowSleepAgain },
      // The date of the automatic backup has tests of its own.
      lastBackup: { reload: () => undefined },
      imported: jasmine.createSpyObj('imported', ['emit']),
    });
    commands = backup as unknown as CommandsUnderTest;
    page = created as unknown as PageUnderTest;
    components = [created, backup];
    manifest = TestBed.inject(AttachmentManifestService);
  }

  /** Gives the component and its commands these fields. */
  function assign(_fields: Record<string, unknown>): void {
    for (const each of components) {
      Object.assign(each, _fields);
    }
  }

  const android = () => createPage(['capacitor', 'android']);
  const ios = () => createPage(['capacitor', 'ios']);

  /** The texts the page asks for, with the values it fills in. */
  function watchTexts(): jasmine.Spy {
    const instant = jasmine
      .createSpy('instant')
      .and.callFake((_key: string) => _key);
    assign({ translate: { instant, use: () => undefined } });
    return instant;
  }

  beforeEach(async () => {
    await clearFiles();
    database = new MemoryDatabase();
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    showMessageWithList = jasmine
      .createSpy('showMessageWithList')
      .and.resolveTo();
    showLoadingSpinner = jasmine
      .createSpy('showLoadingSpinner')
      .and.callFake((_message = 'PLEASE_WAIT') => {
        card.push(_message);
        return Promise.resolve();
      });
    hideLoadingSpinner = jasmine
      .createSpy('hideLoadingSpinner')
      .and.callFake(() => {
        card.push('gone');
        return Promise.resolve();
      });
    card = [];
    deviceKeepAwake = jasmine.createSpy('deviceKeepAwake');
    deviceAllowSleepAgain = jasmine.createSpy('deviceAllowSleepAgain');
    buildExportZIP = jasmine
      .createSpy('buildExportZIP')
      .and.callFake(() => Promise.resolve(new Blob([ZIP])));
    exportBrewByWeightsSmall = jasmine
      .createSpy('exportBrewByWeightsSmall')
      .and.resolveTo();
    share = spyOn(ShareWeb.prototype, 'share').and.resolveTo({});
    // A folder that is there already: the device answers with this code,
    // which the file helper ignores; the browser build has no codes.
    const mkdir = original('mkdir');
    spyOn(FilesystemWeb.prototype, 'mkdir').and.callFake(function (
      this: FilesystemWeb,
      _options,
    ) {
      return mkdir(this, _options).catch((_error: Error) => {
        throw _error.message.includes('already exist')
          ? Object.assign(_error, { code: 'OS-PLUG-FILE-0010' })
          : _error;
      });
    });
  });

  afterEach(async () => {
    manifest?.stop();
    manifest = undefined;
    await clearFiles();
  });

  describe('exporting on Android', () => {
    beforeEach(async () => {
      seedDatabase();
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Data);
      }
      // As on a device that exported before: the folders are there.
      await makeFolders();
      await android();
    });

    it('copies every photo and every graph next to the zip, under the path it has in the app', async () => {
      await page.export();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual(
        [...SEEDED_FILES, 'Beanconqueror.zip'].sort(),
      );
      for (const file of SEEDED_FILES) {
        expect(await read(`${EXPORT_DIR}/${file}`, Directory.External))
          .withContext(file)
          .toBe(`content of ${file}`);
      }
    });

    it('leaves the files of the app where they are', async () => {
      await page.export();

      expect(await filesIn('', Directory.Data)).toEqual(
        SEEDED_FILES.map((_file) => _file),
      );
      // Only the list of files, which stays on the device, is stored.
      for (const [key] of database.set.calls.allArgs()) {
        expect(key).toBe(ATTACHMENT_MANIFEST_STORAGE_KEY);
      }
    });

    it('writes the zip of the data and offers to share it', async () => {
      await page.export();

      expect(
        atob(
          (
            await Filesystem.readFile({
              path: `${EXPORT_DIR}/Beanconqueror.zip`,
              directory: Directory.External,
            })
          ).data as string,
        ),
      ).toBe(ZIP);
      expect(share).toHaveBeenCalledTimes(1);
      expect(share.calls.argsFor(0)[0]).toEqual({
        url: `/EXTERNAL/${EXPORT_DIR}/Beanconqueror.zip`,
      });
    });

    it('goes on with the other files when one is missing, and tells how many are missing', async () => {
      const texts = watchTexts();
      await Filesystem.deleteFile({
        path: 'photo_brew.jpg',
        directory: Directory.Data,
      });
      await Filesystem.deleteFile({
        path: 'brews/brew-1_flow_profile.json',
        directory: Directory.Data,
      });

      await expectAsync(page.export()).toBeResolved();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual(
        [...SEEDED_FILES, 'Beanconqueror.zip']
          .filter(
            (_file) =>
              _file !== 'photo_brew.jpg' &&
              _file !== 'brews/brew-1_flow_profile.json',
          )
          .sort(),
      );
      expect(
        log.error.calls
          .allArgs()
          .map((_args) => `${_args[0]} ${_args[1]} ${_args[3]}`),
      ).toEqual([
        'Error while exporting photo_brew.jpg .The error will be ignored.',
        'Error while exporting brews/brew-1_flow_profile.json .The error will be ignored.',
      ]);
      // After the export, which is complete apart from these two files.
      expect(showMessage.calls.allArgs()).toEqual([['FILES_NOT_COPIED']]);
      expect(texts).toHaveBeenCalledWith('FILES_NOT_COPIED', { count: 2 });
      expect(share).toHaveBeenCalledBefore(showMessage);
    });

    it('tells how many files are missing also when sharing the zip is cancelled', async () => {
      const texts = watchTexts();
      await Filesystem.deleteFile({
        path: 'photo_brew.jpg',
        directory: Directory.Data,
      });
      share.and.rejectWith(new Error('Share canceled'));

      await page.export();

      expect(showMessage.calls.allArgs()).toEqual([['FILES_NOT_COPIED']]);
      expect(texts).toHaveBeenCalledWith('FILES_NOT_COPIED', { count: 1 });
    });

    it('tells nothing more when every file was copied', async () => {
      await page.export();

      expect(showMessage).not.toHaveBeenCalled();
    });

    it('makes the folders of a first export before it copies a file into them', async () => {
      await clearFiles();
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Data);
      }

      await expectAsync(page.export()).toBeResolved();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual(
        [...SEEDED_FILES, 'Beanconqueror.zip'].sort(),
      );
      expect(log.error).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('replaces the files of an earlier export', async () => {
      await write(`${EXPORT_DIR}/photo_bean.jpg`, 'old', Directory.External);
      await write(`${EXPORT_DIR}/Beanconqueror.zip`, 'old', Directory.External);
      await write(`${EXPORT_DIR}/unrelated.txt`, 'kept', Directory.External);

      await page.export();

      expect(
        await read(`${EXPORT_DIR}/photo_bean.jpg`, Directory.External),
      ).toBe('content of photo_bean.jpg');
      expect(
        await read(`${EXPORT_DIR}/unrelated.txt`, Directory.External),
      ).toBe('kept');
    });

    it('fails without copying anything when the zip cannot be built', async () => {
      buildExportZIP.and.rejectWith(new Error('no memory'));

      await page.export();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual([]);
      expect(share).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'EXPORT_FAILED',
        new Error('no memory'),
      );
    });

    it('leaves no photos and graphs without the zip behind, and the earlier export as it was, when the zip cannot be written', async () => {
      await write(`${EXPORT_DIR}/photo_bean.jpg`, 'old', Directory.External);
      const writeFile = original('writeFile');
      spyOn(FilesystemWeb.prototype, 'writeFile').and.callFake(function (
        this: FilesystemWeb,
        _options,
      ) {
        return _options.path.endsWith('.zip')
          ? Promise.reject(new Error('disk full'))
          : writeFile(this, _options);
      });

      await page.export();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'EXPORT_FAILED',
        new Error('disk full'),
      );

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual([
        'photo_bean.jpg',
      ]);
      expect(
        await read(`${EXPORT_DIR}/photo_bean.jpg`, Directory.External),
      ).toBe('old');
      expect(share).not.toHaveBeenCalled();
    });

    it('exports only the zip for a database without entries', async () => {
      for (const key of [...database.values.keys()]) {
        database.values.set(key, []);
      }
      for (const storage of Object.values(storages)) {
        await storage.reinitializeStorage();
      }

      await page.export();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual([
        'Beanconqueror.zip',
      ]);
      expect(log.error).not.toHaveBeenCalled();
    });

    it('counts the files while it copies them, and no more while it writes the zip and shares it', async () => {
      database.values.set('BEANS', [
        entry('bean', {
          attachments: Array.from({ length: 60 }, (_, i) => `many/${i}.jpg`),
        }),
      ]);
      await storages.beans.reinitializeStorage();
      const total = SEEDED_FILES.length - 2 + 60;
      let whenShared: string | undefined;
      share.and.callFake(() => {
        whenShared = card.at(-1);
        return Promise.reject(new Error('Share canceled'));
      });

      await page.export();

      expect(card).toEqual([
        'WAIT.EXPORT',
        `WAIT.EXPORT_OF 25/${total}`,
        `WAIT.EXPORT_OF 50/${total}`,
        `WAIT.EXPORT_OF ${total}/${total}`,
        'WAIT.EXPORT',
        'gone',
      ]);
      expect(whenShared).toBe('WAIT.EXPORT');
    });

    it('exports the photos of 300 beans', async () => {
      const many = Array.from({ length: 300 }, (_, i) =>
        entry(`bean-${i}`, { attachments: [`many/photo_${i}.jpg`] }),
      );
      database.values.set('BEANS', many);
      await storages.beans.reinitializeStorage();
      for (let i = 0; i < 300; i++) {
        await write(`many/photo_${i}.jpg`, `${i}`, Directory.Data);
      }
      await Filesystem.mkdir({
        path: `${EXPORT_DIR}/many`,
        directory: Directory.External,
      });

      await page.export();

      const exported = await filesIn(`${EXPORT_DIR}/many`, Directory.External);
      expect(exported.length).toBe(300);
      expect(
        await read(`${EXPORT_DIR}/many/photo_299.jpg`, Directory.External),
      ).toBe('299');
      expect(log.error).not.toHaveBeenCalled();
    });

    it('takes a photo stored under Cloud/ from the path without Cloud/, and keeps the stored path in the export', async () => {
      database.values.set('BEANS', [
        entry('bean-cloud', { attachments: ['Cloud/x.jpg'] }),
      ]);
      await storages.beans.reinitializeStorage();
      await write('x.jpg', 'the photo', Directory.Data);

      await page.export();

      expect(await read(`${EXPORT_DIR}/Cloud/x.jpg`, Directory.External)).toBe(
        'the photo',
      );
      expect(log.error).not.toHaveBeenCalled();
    });
  });

  describe('exporting on iOS', () => {
    it('writes only the zip: the files of the app are in the documents folder already', async () => {
      seedDatabase();
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Documents);
      }
      await ios();

      await page.export();

      expect(await filesIn(EXPORT_DIR, Directory.External)).toEqual([
        'Beanconqueror.zip',
      ]);
      expect(share).toHaveBeenCalledTimes(1);
    });
  });

  describe('the folder export and import of Android', () => {
    it('is refused on other platforms before anything is asked', async () => {
      await ios();

      await expectAsync(
        page.exportToSafDirectoryAndroid(),
      ).toBeRejectedWithError(
        'exportToDirectoryAndroid is only available on Android',
      );
      await expectAsync(
        page.importFromDirectoryAndroid(),
      ).toBeRejectedWithError(
        'importFromDirectoryAndroid is only available on Android',
      );
      expect(showLoadingSpinner).not.toHaveBeenCalled();
      expect(buildExportZIP).not.toHaveBeenCalled();
    });
  });

  describe('the export into a picked folder on Android', () => {
    const UNFINISHED = 'Beanconqueror_unfinished_export.txt';
    let inFolder: string[];
    let moveToFolder: jasmine.Spy;
    let instant: jasmine.Spy;

    beforeEach(async () => {
      seedDatabase();
      await android();
      inFolder = [];
      moveToFolder = jasmine.createSpy('moveToFolder').and.resolveTo();
      assign({
        androidNativeCalls: {
          pickDirectory: () => Promise.resolve({ safTreeUri: 'content://x' }),
          fileExistsSaf: (_options: { pathComponents: string[] }) =>
            Promise.resolve({
              exists: inFolder.includes(_options.pathComponents.join('/')),
            }),
          moveFileDirectoryToSafDirectory: moveToFolder,
        },
      });
      instant = watchTexts();
    });

    it('counts the files it copies, and no more while it moves them into the folder', async () => {
      let whenMoved: string | undefined;
      moveToFolder.and.callFake(() => {
        whenMoved = card.at(-1);
        return Promise.resolve();
      });

      await page.exportToSafDirectoryAndroid();

      expect(card).toEqual([
        'WAIT.EXPORT',
        `WAIT.EXPORT_OF ${SEEDED_FILES.length}/${SEEDED_FILES.length}`,
        'WAIT.EXPORT',
        'gone',
      ]);
      expect(whenMoved).toBe('WAIT.EXPORT');
    });

    it('does not write into a folder that holds a complete export', async () => {
      inFolder = ['Beanconqueror.zip'];

      await page.exportToSafDirectoryAndroid();

      expect(moveToFolder).not.toHaveBeenCalled();
      expect(instant).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS',
        { fileName: 'Beanconqueror.zip' },
      );
    });

    it('goes on with an export that did not finish, though its zip is there', async () => {
      inFolder = ['Beanconqueror.zip', UNFINISHED];

      await page.exportToSafDirectoryAndroid();

      expect(moveToFolder).toHaveBeenCalledTimes(1);
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('names the file of the folder that stopped the export', async () => {
      moveToFolder.and.rejectWith(
        Object.assign(new Error('File exists already'), {
          code: 'FILE_EXISTS',
          data: { fileName: 'brews/x.jpg' },
        }),
      );

      await page.exportToSafDirectoryAndroid();

      expect(instant).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS',
        { fileName: 'brews/x.jpg' },
      );
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('asks the user to delete the marker the folder kept', async () => {
      moveToFolder.and.rejectWith(
        Object.assign(new Error('Could not delete'), {
          code: 'MARKER_LEFT',
          data: { fileName: UNFINISHED },
        }),
      );

      await page.exportToSafDirectoryAndroid();

      expect(instant).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_MARKER_LEFT',
        { fileName: UNFINISHED },
      );
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('tells also of the files it could not copy when the marker was kept', async () => {
      moveToFolder.and.rejectWith(
        Object.assign(new Error('Could not delete'), {
          code: 'MARKER_LEFT',
          data: { fileName: UNFINISHED },
        }),
      );

      await page.exportToSafDirectoryAndroid();
      await new Promise((_resolve) => setTimeout(_resolve));

      expect(showMessage.calls.allArgs()).toEqual([
        ['FULL_EXPORT_TO_DIRECTORY_MARKER_LEFT'],
        ['FILES_NOT_COPIED'],
      ]);
    });

    it('does nothing when no folder is picked, for the export and the import', async () => {
      assign({
        androidNativeCalls: {
          pickDirectory: () =>
            Promise.reject(new Error('Intent result was not OK, got result 0')),
          fileExistsSaf: jasmine.createSpy('fileExistsSaf'),
          moveFileDirectoryToSafDirectory: moveToFolder,
        },
      });

      await page.exportToSafDirectoryAndroid();
      await page.importFromDirectoryAndroid();

      expect(moveToFolder).not.toHaveBeenCalled();
      expect(showMessageWithDetails).not.toHaveBeenCalled();
      expect(log.error).not.toHaveBeenCalled();
    });

    it('tells when reading the picked folder for the import failed', async () => {
      const error = new Error('safTreeFile created from safTreeUri was null.');
      assign({
        androidNativeCalls: {
          pickDirectory: () => Promise.resolve({ safTreeUri: 'content://x' }),
          copySafFiles: () => Promise.reject(error),
        },
      });

      await page.importFromDirectoryAndroid();

      expect(showMessageWithDetails).toHaveBeenCalledWith(
        'ERROR_ON_FILE_READING',
        error,
      );
    });

    it('tells when the picked folder holds no Beanconqueror.zip, and imports nothing', async () => {
      const copy = folderCopy({ 'photo_bean.jpg': 'photo' });
      const readAndImport = jasmine.createSpy('readAndImport');
      Object.assign(page, { readAndImport });
      assign({
        androidNativeCalls: {
          pickDirectory: () => Promise.resolve({ safTreeUri: 'content://x' }),
          copySafFiles: copy,
        },
      });
      const instant = watchTexts();
      const steps: string[] = [];
      hideLoadingSpinner.and.callFake(async () => {
        steps.push('hide');
      });
      showMessage.and.callFake(async () => {
        steps.push('message');
      });

      await page.importFromDirectoryAndroid();

      expect(copy).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          items: [
            {
              candidates: ['Beanconqueror.zip'],
              target: 'Beanconqueror.zip',
              compare: 'never',
            },
          ],
        }),
      );
      expect(readAndImport).not.toHaveBeenCalled();
      expect(showMessage.calls.allArgs()).toEqual([
        ['FULL_IMPORT_FROM_DIRECTORY_FILE_NOT_FOUND'],
      ]);
      expect(instant).toHaveBeenCalledWith(
        'FULL_IMPORT_FROM_DIRECTORY_FILE_NOT_FOUND',
        { fileName: 'Beanconqueror.zip' },
      );
      // The spinner does not cover the message.
      expect(steps.slice(-3)).toEqual(['hide', 'message', 'hide']);
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('tells when writing into the folder failed', async () => {
      const error = new Error('The storage provider did not open the file');
      moveToFolder.and.rejectWith(error);

      await page.exportToSafDirectoryAndroid();

      expect(showMessageWithDetails).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
      expect(log.error).toHaveBeenCalled();
    });
  });

  describe('the export into a picked folder on iOS', () => {
    const PICKED = '/ICLOUD/picked';
    const UNFINISHED = 'Beanconqueror_unfinished_export.txt';
    let pickDirectory: jasmine.Spy;
    let startAccess: jasmine.Spy;
    let stopAccess: jasmine.Spy;
    let instant: jasmine.Spy;

    /** The zip as the export wrote it, or undefined. */
    async function zipIn(_folder: string): Promise<string | undefined> {
      try {
        const { data } = await Filesystem.readFile({
          path: `${_folder}/Beanconqueror.zip`,
        });
        return atob(data as string);
      } catch {
        return undefined;
      }
    }

    beforeEach(async () => {
      seedDatabase();
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Documents);
      }
      await Filesystem.mkdir({ path: PICKED, recursive: true });
      await ios();
      pickDirectory = spyOn(
        FilePickerWeb.prototype,
        'pickDirectory',
      ).and.resolveTo({ path: 'file:///picked/', bookmark: 'Ym9va21hcms=' });
      startAccess = jasmine
        .createSpy('startAccess')
        .and.resolveTo({ path: PICKED });
      stopAccess = jasmine.createSpy('stopAccess').and.resolveTo();
      assign({ pickedFolder: { startAccess, stopAccess } });
      instant = watchTexts();
    });

    it('writes the zip and every photo and graph into the folder, under the path it has in the app', async () => {
      await page.exportToFolderIos();

      expect(startAccess).toHaveBeenCalledWith({ bookmark: 'Ym9va21hcms=' });
      expect(await filesIn(PICKED)).toEqual(
        [...SEEDED_FILES, 'Beanconqueror.zip'].sort(),
      );
      for (const file of SEEDED_FILES) {
        expect(await read(`${PICKED}/${file}`))
          .withContext(file)
          .toBe(`content of ${file}`);
      }
      expect(await zipIn(PICKED)).toBe(ZIP);
      expect(showMessage.calls.allArgs()).toEqual([['EXPORT_COMPLETED']]);
      expect(showMessageWithDetails).not.toHaveBeenCalled();
      expect(stopAccess).toHaveBeenCalledTimes(1);
    });

    it('counts the files it copies, and no more while it moves them into the folder', async () => {
      await page.exportToFolderIos();

      expect(card).toEqual([
        'WAIT.EXPORT',
        `WAIT.EXPORT_OF ${SEEDED_FILES.length}/${SEEDED_FILES.length}`,
        'WAIT.EXPORT',
        'gone',
      ]);
    });

    it('leaves the files of the app where they are and no copy in the cache', async () => {
      await page.exportToFolderIos();

      expect(await filesIn('', Directory.Documents)).toEqual(SEEDED_FILES);
      expect(await filesIn('', Directory.Cache)).toEqual([]);
    });

    it('tells how many photos and graphs it could not copy', async () => {
      await Filesystem.deleteFile({
        path: 'photo_bean.jpg',
        directory: Directory.Documents,
      });

      await page.exportToFolderIos();

      expect(await zipIn(PICKED)).toBe(ZIP);
      expect(instant).toHaveBeenCalledWith('FILES_NOT_COPIED', { count: 1 });
      expect(showMessage.calls.allArgs()).toEqual([['FILES_NOT_COPIED']]);
    });

    it('writes nothing into a folder that holds a file of the user with the name of one of the export', async () => {
      await write(`${PICKED}/photo_brew.jpg`, 'a photo of the user');
      await write(`${PICKED}/Beanconqueror.zip`, 'an earlier export');

      await page.exportToFolderIos();

      expect(await filesIn(PICKED)).toEqual([
        'Beanconqueror.zip',
        'photo_brew.jpg',
      ]);
      expect(await read(`${PICKED}/photo_brew.jpg`)).toBe(
        'a photo of the user',
      );
      expect(instant).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS',
        { fileName: 'Beanconqueror.zip' },
      );
      expect(stopAccess).toHaveBeenCalledTimes(1);
    });

    it('goes on with an export that did not finish and writes over the files it marked', async () => {
      await write(`${PICKED}/photo_brew.jpg`, 'half a photo');
      await write(
        `${PICKED}/${UNFINISHED}`,
        'Beanconqueror.zip\nphoto_brew.jpg',
      );

      await page.exportToFolderIos();

      expect(await read(`${PICKED}/photo_brew.jpg`)).toBe(
        'content of photo_brew.jpg',
      );
      expect(await zipIn(PICKED)).toBe(ZIP);
      expect(await read(`${PICKED}/${UNFINISHED}`)).toBeUndefined();
      expect(showMessage.calls.allArgs()).toEqual([['EXPORT_COMPLETED']]);
    });

    it('lists every file in the marker before it writes the first one', async () => {
      let markedFirst: string | undefined;
      const rename = original('rename');
      spyOn(FilesystemWeb.prototype, 'rename').and.callFake(async function (
        this: FilesystemWeb,
        _options,
      ) {
        markedFirst ??= await read(`${PICKED}/${UNFINISHED}`);
        return rename(this, _options);
      });

      await page.exportToFolderIos();

      expect(markedFirst?.split('\n')).toEqual(
        [...SEEDED_FILES, 'Beanconqueror.zip'].sort(),
      );
    });

    it('asks the user to delete the marker it could not delete', async () => {
      const deleteFile = original('deleteFile');
      spyOn(FilesystemWeb.prototype, 'deleteFile').and.callFake(function (
        this: FilesystemWeb,
        _options: { path: string },
      ) {
        return _options.path.endsWith(UNFINISHED)
          ? Promise.reject(new Error('The file is locked'))
          : deleteFile(this, _options);
      });

      await page.exportToFolderIos();
      await new Promise((_resolve) => setTimeout(_resolve));

      expect(await zipIn(PICKED)).toBe(ZIP);
      expect(instant).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_MARKER_LEFT',
        { fileName: UNFINISHED },
      );
    });

    it('tells when writing into the folder failed, and gives the access up', async () => {
      const error = new Error('No space left on device');
      spyOn(FilesystemWeb.prototype, 'rename').and.rejectWith(error);

      await page.exportToFolderIos();

      expect(showMessageWithDetails).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
      expect(log.error).toHaveBeenCalled();
      expect(stopAccess).toHaveBeenCalledTimes(1);
      expect(await filesIn('', Directory.Cache)).toEqual([]);
    });

    it('tells when the folder cannot be opened', async () => {
      const error = new Error('No bookmark of the folder');
      startAccess.and.rejectWith(error);

      await page.exportToFolderIos();

      expect(showMessageWithDetails).toHaveBeenCalledWith(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
      expect(stopAccess).not.toHaveBeenCalled();
      expect(buildExportZIP).not.toHaveBeenCalled();
    });

    it('does nothing when no folder is picked', async () => {
      pickDirectory.and.rejectWith(new Error('pickDirectory canceled.'));

      await page.exportToFolderIos();

      expect(startAccess).not.toHaveBeenCalled();
      expect(showLoadingSpinner).not.toHaveBeenCalled();
      expect(showMessageWithDetails).not.toHaveBeenCalled();
      expect(log.error).not.toHaveBeenCalled();
    });

    it('still tells the result when the access cannot be given up', async () => {
      stopAccess.and.rejectWith(new Error('gone'));

      await page.exportToFolderIos();

      expect(showMessage.calls.allArgs()).toEqual([['EXPORT_COMPLETED']]);
      expect(log.error).toHaveBeenCalled();
    });
  });

  for (const platform of ['ios', 'android'] as const) {
    describe(`the import from a picked folder on ${platform}`, () => {
      let pickDirectory: jasmine.Spy;
      let startAccess: jasmine.Spy;
      let copyFiles: jasmine.Spy;
      let stopAccess: jasmine.Spy;
      let readAndImport: jasmine.Spy;
      let steps: string[];
      const GRAPH = {
        candidates: ['brews/brew-1_flow_profile.json'],
        target: 'brews/brew-1_flow_profile.json',
        compare: 'content',
      } as const;

      const importFromFolder = () =>
        platform === 'ios'
          ? page.importFromFolderIos()
          : page.importFromDirectoryAndroid();

      beforeEach(async () => {
        await createPage(['capacitor', platform]);
        steps = [];
        pickDirectory = spyOn(
          FilePickerWeb.prototype,
          'pickDirectory',
        ).and.resolveTo({ path: 'file:///picked/', bookmark: 'Ym9va21hcms=' });
        startAccess = jasmine
          .createSpy('startAccess')
          .and.resolveTo({ path: '/ICLOUD/picked' });
        const copy = folderCopy({
          'Beanconqueror.zip': ZIP,
          'brews/brew-1_flow_profile.json': 'graph',
          'not/of/the/export.txt': 'a file of the user',
        });
        copyFiles = jasmine
          .createSpy('copyFiles')
          .and.callFake(async (_options: CopyFolderFilesOptions) => {
            steps.push(_options.items.map(({ target }) => target).join());
            return copy(_options) as Promise<unknown>;
          });
        stopAccess = jasmine.createSpy('stopAccess').and.callFake(() => {
          steps.push('stop');
          return Promise.resolve();
        });
        assign({
          pickedFolder: { startAccess, copyFiles, stopAccess },
          androidNativeCalls: {
            pickDirectory: () => Promise.resolve({ safTreeUri: 'content://x' }),
            copySafFiles: copyFiles,
          },
        });
        readAndImport = jasmine
          .createSpy('readAndImport')
          .and.callFake(
            async (
              _mode: string,
              _file: string,
              _folder: string,
              _name: string,
              _copier: FolderCopier,
            ) => {
              steps.push('import');
              expect(await read(_file)).toBe(ZIP);
              // Only the zip is copied before the import asks.
              expect(await filesIn(_folder))
                .withContext('before the copier')
                .toEqual(['Beanconqueror.zip']);
              expect(await _copier([GRAPH])).toEqual(['copied']);
              expect(await read(`${_folder}/${GRAPH.target}`)).toBe('graph');
            },
          );
        Object.assign(page, { readAndImport });
      });

      it('copies only the zip of the folder before the import asks, and removes the copy afterwards', async () => {
        await importFromFolder();

        const [{ to }] = copyFiles.calls.first().args as [{ to: string }];
        expect(to).toMatch(/^\/CACHE\/tempDirimport/);
        expect(copyFiles.calls.first().args[0]).toEqual(
          jasmine.objectContaining({
            items: [
              {
                candidates: ['Beanconqueror.zip'],
                target: 'Beanconqueror.zip',
                compare: 'never',
              },
            ],
          }),
        );
        expect(readAndImport).toHaveBeenCalledOnceWith(
          'zip',
          `${to}/Beanconqueror.zip`,
          to,
          'Beanconqueror.zip',
          jasmine.any(Function),
        );
        expect(await filesIn('', Directory.Cache)).toEqual([]);
        expect(showMessageWithDetails).not.toHaveBeenCalled();
        expect(showLoadingSpinner).toHaveBeenCalledWith('FULL_IMPORT_READING');
      });

      it('keeps the screen on until the import is finished', async () => {
        readAndImport.and.callFake(() => {
          expect(deviceKeepAwake).toHaveBeenCalledTimes(1);
          expect(deviceAllowSleepAgain).not.toHaveBeenCalled();
          return Promise.resolve();
        });

        await importFromFolder();

        expect(deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
      });

      it('lets the screen sleep again when the import fails', async () => {
        readAndImport.and.rejectWith(new Error('broken'));

        await importFromFolder();

        expect(deviceKeepAwake).toHaveBeenCalledTimes(1);
        expect(deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
      });

      if (platform === 'ios') {
        it('keeps the folder open until the import is finished', async () => {
          await importFromFolder();

          expect(startAccess).toHaveBeenCalledWith({
            bookmark: 'Ym9va21hcms=',
          });
          expect(steps).toEqual([
            'Beanconqueror.zip',
            'import',
            GRAPH.target,
            'stop',
          ]);
        });

        it('gives the folder up also when the import fails', async () => {
          readAndImport.and.rejectWith(new Error('broken'));

          await importFromFolder();

          expect(stopAccess).toHaveBeenCalledTimes(1);
        });

        it('tells when the folder cannot be opened', async () => {
          const error = new Error('No bookmark of the folder');
          startAccess.and.rejectWith(error);

          await importFromFolder();

          expect(copyFiles).not.toHaveBeenCalled();
          expect(stopAccess).not.toHaveBeenCalled();
          expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
            'ERROR_ON_FILE_READING',
            error,
          );
          expect(await filesIn('', Directory.Cache)).toEqual([]);
        });

        it('does nothing when no folder is picked', async () => {
          pickDirectory.and.rejectWith(new Error('pickDirectory canceled.'));

          await importFromFolder();

          expect(startAccess).not.toHaveBeenCalled();
          expect(showLoadingSpinner).not.toHaveBeenCalled();
          expect(showMessageWithDetails).not.toHaveBeenCalled();
          expect(log.error).not.toHaveBeenCalled();
        });
      }

      it('tells when the folder holds no Beanconqueror.zip, and imports nothing', async () => {
        copyFiles.and.resolveTo({ results: ['absent'] });
        const instant = watchTexts();

        await importFromFolder();

        expect(readAndImport).not.toHaveBeenCalled();
        expect(instant).toHaveBeenCalledWith(
          'FULL_IMPORT_FROM_DIRECTORY_FILE_NOT_FOUND',
          { fileName: 'Beanconqueror.zip' },
        );
        expect(await filesIn('', Directory.Cache)).toEqual([]);
      });

      it('tells that the zip of the folder could not be read, as on iCloud Drive without a connection, and changes nothing', async () => {
        copyFiles.and.resolveTo({ results: ['failed'] });

        await importFromFolder();

        expect(readAndImport).not.toHaveBeenCalled();
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'FULL_IMPORT_FROM_DIRECTORY_NOT_READ',
          jasmine.objectContaining({ code: 'FOLDER_NOT_READ' }),
        );
        expect(await filesIn('', Directory.Cache)).toEqual([]);
        expect(hideLoadingSpinner).toHaveBeenCalled();
      });

      it('removes the copies of imports the app was closed in more than an hour ago', async () => {
        await write(
          'tempDirimport1000/Beanconqueror.zip',
          ZIP,
          Directory.Cache,
        );

        await importFromFolder();

        expect(await filesIn('', Directory.Cache)).toEqual([]);
      });
    });
  }

  it('says in English and German that nothing was changed when a file could not be read', () => {
    expect(en.FULL_IMPORT_FROM_DIRECTORY_NOT_READ).toContain(
      'No data was changed',
    );
    expect(de.FULL_IMPORT_FROM_DIRECTORY_NOT_READ).toContain(
      'keine Daten geändert',
    );
  });

  describe('importing the files of a backup', () => {
    const IMPORT_DIR = '/CACHE/picked/folder';
    const inBackup = (_file: string) => `picked/folder/${_file}`;
    let platforms: string[];

    /** The same data and files on the other platform. */
    function moveTo(_platform: 'android' | 'ios'): void {
      platforms[1] = _platform;
      Object.assign(page, {
        isAndroid: _platform === 'android',
        isIos: _platform === 'ios',
      });
    }

    /** Texts with the values filled in, to tell the lines apart. */
    function fillTexts(): void {
      Object.assign(page, {
        translate: {
          instant: (_key: string, _values?: Record<string, string>) =>
            _values ? `${_key}(${Object.values(_values).join('|')})` : _key,
        },
        uiHelper: { formateDate: (_unix: number) => `date ${_unix}` },
      });
    }

    /** The lines the component lists for the files the import is missing. */
    async function importAttachments(
      _directory: string,
      _staging?: Parameters<CommandsUnderTest['importFiles']>[1],
    ): Promise<string[]> {
      return page.missingFileLines(
        await commands.importFiles(_directory, _staging),
      );
    }

    /** Replaces the entries of a collection after the page was made. */
    async function store(
      _storage: StorageClass,
      _entries: object[],
    ): Promise<void> {
      database.values.set(_storage.getDBPath(), _entries);
      await _storage.reinitializeStorage();
    }

    beforeEach(async () => {
      seedDatabase();
      platforms = ['capacitor', 'android'];
      await createPage(platforms);
      fillTexts();
      for (const file of SEEDED_FILES) {
        await write(inBackup(file), `imported ${file}`, Directory.Cache);
      }
    });

    it('copies the photos and graphs of every collection into the app, and leaves the backup as it was', async () => {
      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect(await filesIn('', Directory.Data)).toEqual(SEEDED_FILES);
      for (const file of SEEDED_FILES) {
        expect(await read(file, Directory.Data))
          .withContext(file)
          .toBe(`imported ${file}`);
      }
      expect(await read(inBackup('photo_bean.jpg'), Directory.Cache)).toBe(
        'imported photo_bean.jpg',
      );
      expect(log.error).not.toHaveBeenCalled();
    });

    it('finds a graph that an export before the attachment list wrote under its uuid, and puts it where its entry says', async () => {
      await store(storages.graphs, [
        entry('graph-1', { flow_profile: 'graphs/another-name.json' }),
      ]);

      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect(await read('graphs/another-name.json', Directory.Data)).toBe(
        'imported graphs/graph-1_flow_profile.json',
      );
      expect(
        await read('graphs/graph-1_flow_profile.json', Directory.Data),
      ).toBeUndefined();
    });

    it('takes a graph by the name its entry says before the one under its uuid', async () => {
      await store(storages.brews, [
        entry('brew-1', { flow_profile: 'brews/renamed.json' }),
      ]);
      await write(inBackup('brews/renamed.json'), 'by name', Directory.Cache);

      await importAttachments(IMPORT_DIR);

      expect(await read('brews/renamed.json', Directory.Data)).toBe('by name');
    });

    it('replaces a file the app already has', async () => {
      await write('photo_bean.jpg', 'from before the import', Directory.Data);

      await importAttachments(IMPORT_DIR);

      expect(await read('photo_bean.jpg', Directory.Data)).toBe(
        'imported photo_bean.jpg',
      );
    });

    it('leaves a file a folder import found unchanged, and moves one it copied into the folder', async () => {
      await write('photo_bean.jpg', 'from before the import', Directory.Data);
      const copier = jasmine.createSpy('copier');

      expect(
        await importAttachments(IMPORT_DIR, {
          unchanged: new Set(['photo_bean.jpg']),
          staged: new Set(['photo_brew.jpg']),
          tried: new Set(SEEDED_FILES),
          copier,
        }),
      ).toEqual([]);

      expect(await read('photo_bean.jpg', Directory.Data)).toBe(
        'from before the import',
      );
      expect(await read('photo_brew.jpg', Directory.Data)).toBe(
        'imported photo_brew.jpg',
      );
      expect(
        await read(inBackup('photo_brew.jpg'), Directory.Cache),
      ).toBeUndefined();
      // The others are copied as before.
      expect(await read('photo_mill.jpg', Directory.Data)).toBe(
        'imported photo_mill.jpg',
      );
      expect(copier).not.toHaveBeenCalled();
    });

    it('names a file the folder import copied as missing when it cannot be moved', async () => {
      spyOn(FilesystemWeb.prototype, 'rename').and.rejectWith(
        new Error('disk full'),
      );

      expect(
        await importAttachments(IMPORT_DIR, {
          unchanged: new Set(),
          staged: new Set(['photo_brew.jpg']),
          tried: new Set(SEEDED_FILES),
          copier: jasmine.createSpy('copier'),
        }),
      ).toEqual([
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.BREWS(date undefined)|photo_brew.jpg)',
      ]);
    });

    it('copies out of the folder the files that only the updates of the data name', async () => {
      await Filesystem.deleteFile({
        path: inBackup('photo_water.jpg'),
        directory: Directory.Cache,
      });
      const copier = jasmine
        .createSpy('copier')
        .and.callFake(async (_items: { target: string }[]) => {
          for (const { target } of _items) {
            await write(
              inBackup(target),
              'only in the folder',
              Directory.Cache,
            );
          }
          return _items.map(() => 'copied');
        });

      expect(
        await importAttachments(IMPORT_DIR, {
          unchanged: new Set(),
          staged: new Set(),
          tried: new Set(
            SEEDED_FILES.filter((_file) => _file !== 'photo_water.jpg'),
          ),
          copier,
        }),
      ).toEqual([]);

      expect(copier).toHaveBeenCalledOnceWith([
        {
          candidates: ['photo_water.jpg'],
          target: 'photo_water.jpg',
          compare: 'size',
        },
      ]);
      expect(await read('photo_water.jpg', Directory.Data)).toBe(
        'only in the folder',
      );
    });

    it('names each file neither the backup nor the app has, with its entry, and goes on', async () => {
      await store(storages.beans, [
        entry('bean-1', {
          name: 'Kenya',
          attachments: ['photo_bean.jpg', 'photo_bean2.png'],
        }),
      ]);
      await store(storages.brews, [
        entry('brew-1', {
          config: { uuid: 'brew-1', unix_timestamp: 1700000000 },
          flow_profile: 'brews/brew-1_flow_profile.json',
        }),
      ]);
      for (const file of ['photo_bean.jpg', 'brews/brew-1_flow_profile.json']) {
        await Filesystem.deleteFile({
          path: inBackup(file),
          directory: Directory.Cache,
        });
      }

      expect(await importAttachments(IMPORT_DIR)).toEqual([
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.BEANS(Kenya)|photo_bean.jpg)',
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.BREWS(date 1700000000)|brews/brew-1_flow_profile.json)',
      ]);
      expect(await read('photo_bean2.png', Directory.Data)).toBe(
        'imported photo_bean2.png',
      );
      expect(log.error.calls.argsFor(0)).toEqual([
        'File to import with internal path',
        'photo_bean.jpg',
        'does not exist at',
        `${IMPORT_DIR}/photo_bean.jpg`,
        '; Skipping import.',
      ]);
    });

    it('has a text for the owner of a missing file in every collection with files', async () => {
      for (const storage of Object.values(storages)) {
        await store(storage, [
          entry('a', {
            name: 'Entry',
            attachments: ['not_there.jpg'],
            flow_profile: 'not_there.json',
          }),
        ]);
      }

      const missing = (await commands.importFiles(IMPORT_DIR)) as {
        collection: string;
      }[];

      const collections = [
        ...new Set(missing.map(({ collection }) => collection)),
      ];
      expect(collections).toContain('ACCESSORY');
      for (const { IMPORT_FILE_OWNER } of [en, de]) {
        const owners: Record<string, string> = IMPORT_FILE_OWNER;
        expect(
          collections.filter((_name) => !owners[_name]?.includes('{{name}}')),
        ).toEqual([]);
      }
    });

    it('names a file that cannot be copied and goes on with the next one', async () => {
      const copy = original('copy');
      spyOn(FilesystemWeb.prototype, 'copy').and.callFake(function (
        this: FilesystemWeb,
        _options,
      ) {
        return _options.to === 'photo_bean.jpg'
          ? Promise.reject(new Error('disk full'))
          : copy(this, _options);
      });

      expect(await importAttachments(IMPORT_DIR)).toEqual([
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.BEANS(date undefined)|photo_bean.jpg)',
      ]);

      expect(await filesIn('', Directory.Data)).toEqual(
        SEEDED_FILES.filter((_file) => _file !== 'photo_bean.jpg'),
      );
      expect(log.error.calls.argsFor(0).slice(0, 5)).toEqual([
        'Import file error for file',
        'photo_bean.jpg',
        'in path',
        IMPORT_DIR,
        '; Error:',
      ]);
    });

    it('finds the photo of an entry that names it with a leading slash', async () => {
      await store(storages.beans, [
        entry('bean-1', { attachments: ['/photo_bean.jpg'] }),
      ]);

      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect(await read('photo_bean.jpg', Directory.Data)).toBe(
        'imported photo_bean.jpg',
      );
    });

    it('names a file:// photo of early iOS versions as missing, without looking in the backup', async () => {
      await store(storages.beans, [
        entry('bean-1', {
          name: 'Old',
          attachments: ['file:///var/mobile/Documents/photo_bean.jpg'],
        }),
      ]);

      expect(await importAttachments(IMPORT_DIR)).toEqual([
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.BEANS(Old)|file:///var/mobile/Documents/photo_bean.jpg)',
      ]);
      expect(await read('photo_bean.jpg', Directory.Data)).toBeUndefined();
    });

    it('copies nothing for entries without photos or graphs', async () => {
      for (const storage of Object.values(storages)) {
        await store(storage, [entry('a'), entry('b', { attachments: [] })]);
      }

      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect(await filesIn('', Directory.Data)).toEqual([]);
      expect(log.error).not.toHaveBeenCalled();
    });

    // A user brought the app folder of an iPhone, which early versions
    // filled with photos named Cloud/…, to Android: half of nearly 500
    // photos were not put back to their beans.
    it('puts every one of 500 photos of an iOS app folder back to its bean, also the half named Cloud/…', async () => {
      await clearFiles();
      const beans = Array.from({ length: 500 }, (_, i) =>
        entry(`bean-${i}`, {
          attachments: [
            i % 2 === 0
              ? `Cloud/beanconqueror_image${i}.jpg`
              : `photo_${i}.jpg`,
          ],
        }),
      );
      await store(storages.beans, beans);
      for (const storage of Object.values(storages)) {
        if (storage !== storages.beans) {
          await store(storage, []);
        }
      }
      // The iOS app keeps a photo named Cloud/… without that part.
      for (let i = 0; i < 500; i++) {
        await write(
          inBackup(
            i % 2 === 0 ? `beanconqueror_image${i}.jpg` : `photo_${i}.jpg`,
          ),
          `${i}`,
          Directory.Cache,
        );
      }

      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect((await filesIn('', Directory.Data)).length).toBe(500);
      // Under the path the bean names, where the app looks first on Android.
      expect(await read('Cloud/beanconqueror_image0.jpg', Directory.Data)).toBe(
        '0',
      );
      expect(await read('photo_499.jpg', Directory.Data)).toBe('499');
      expect(log.error).not.toHaveBeenCalled();
    });

    it('round trip: what an Android export wrote, copied into the app folder of an iPad, belongs to its entries there', async () => {
      await clearFiles();
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Data);
      }
      await page.export();
      moveTo('ios');
      // The user copies the export folder into the app folder in the Files
      // app; the zip is chosen from there, which hands the app a copy.
      for (const file of SEEDED_FILES) {
        await write(
          file,
          (await read(`${EXPORT_DIR}/${file}`, Directory.External)) ?? '',
          Directory.Documents,
        );
      }
      await Filesystem.deleteFile({
        path: 'photo_water.jpg',
        directory: Directory.Documents,
      });

      expect(await importAttachments('/CACHE/copy-of-the-zip')).toEqual([
        'IMPORT_FILE_MISSING(IMPORT_FILE_OWNER.WATER(date undefined)|photo_water.jpg)',
      ]);
      expect(await read('photo_bean.jpg', Directory.Documents)).toBe(
        'content of photo_bean.jpg',
      );
    });

    it('round trip: the app folder of an iPad, picked on Android, belongs to its entries there', async () => {
      await clearFiles();
      moveTo('ios');
      for (const file of SEEDED_FILES) {
        await write(file, `content of ${file}`, Directory.Documents);
      }
      // The folder is copied to the Android device and picked for the import.
      for (const file of SEEDED_FILES) {
        await write(
          inBackup(file),
          (await read(file, Directory.Documents)) ?? '',
          Directory.Cache,
        );
      }
      moveTo('android');

      expect(await importAttachments(IMPORT_DIR)).toEqual([]);

      expect(await filesIn('', Directory.Data)).toEqual(SEEDED_FILES);
      expect(await read('photo_mill.jpg', Directory.Data)).toBe(
        'content of photo_mill.jpg',
      );
    });
  });

  describe('importing the parsed data of a backup', () => {
    const IMPORT_DIR = '/CACHE/picked/folder';
    let importBackup: jasmine.Spy;
    let repairAfterImport: jasmine.Spy;
    let settings: Settings;
    /** Agrees at once and runs the import, as the sheet does. */
    let sheet: jasmine.Spy;
    let progress: ImportProgress[];

    /** What the sheet showed when the import had run. */
    async function outcome(): Promise<ImportOutcome | undefined> {
      const result = (await sheet.calls.mostRecent()
        .returnValue) as ImportSheetResult;
      return result.outcome;
    }

    /** The page after the question was answered with yes. */
    async function open(_platforms: string[]): Promise<void> {
      seedDatabase();
      await createPage(_platforms);
      for (const file of SEEDED_FILES) {
        await write(
          `picked/folder/${file}`,
          `imported ${file}`,
          Directory.Cache,
        );
      }
      settings = new Settings();
      settings.matomo_analytics = false;
      importBackup = jasmine
        .createSpy('importBackup')
        .and.callFake(
          (...args: [unknown, unknown, unknown, unknown, () => void]) => {
            // The current data is saved, the data is replaced.
            args[4]();
            return Promise.resolve({ BACKUP: false });
          },
        );
      progress = [];
      sheet = jasmine
        .createSpy('showImportSheet')
        .and.callFake(
          async (_file: DataSummary, _fromFolder: boolean, run: ImportRun) => ({
            outcome: await run((each) => progress.push(each)),
          }),
        );
      repairAfterImport = jasmine
        .createSpy('repairAfterImport')
        .and.resolveTo(true);
      assign({
        settingsStore: { settings: () => settings },
        settings: () => settings,
        showImportSheet: sheet,
        settingsCommands: { repairAfterImport },
        uiAlert: {
          showMessage,
          showMessageWithDetails,
          showLoadingSpinner,
          hideLoadingSpinner,
          showMessageWithList,
        },
        uiHelper: {
          setMomentLocale: () => undefined,
          formateDate: () => 'a date',
        },
        translate: { instant: (_key: string) => _key, use: () => undefined },
        uiExportImportHelper: {
          savesBackupBeforeImport: () => true,
          importBackup,
        },
        uiAnalytics: {
          disableTracking: () => undefined,
          enableTracking: () => undefined,
        },
        themeService: { adjustTheme: () => Promise.resolve() },
        // Reading the collections again has tests of its own.
        reinitializeStorages: () => Promise.resolve(),
      });
    }

    function parsed(_settings: object = {}) {
      return {
        SETTINGS: [{ brew_view: 0, brew_order: { before: {} }, ..._settings }],
        BREWS: [{}],
      };
    }

    function importedSettings(): Record<string, unknown> {
      const [content] = importBackup.calls.argsFor(0) as [
        { SETTINGS: Record<string, unknown>[] },
      ];
      return content.SETTINGS[0];
    }

    it('copies the photos and graphs of every collection into the app on Android', async () => {
      await open(['capacitor', 'android']);

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual(SEEDED_FILES);
      expect(await read('photo_water.jpg', Directory.Data)).toBe(
        'imported photo_water.jpg',
      );
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(log.error).not.toHaveBeenCalled();
    });

    describe('from a folder', () => {
      let copy: jasmine.Spy;
      let copier: FolderCopier;

      /** The content of the backup, with the beans and brews seeded. */
      function withEntries() {
        return {
          ...parsed(),
          BEANS: database.values.get('BEANS'),
          BREWS: database.values.get('BREWS'),
        };
      }

      beforeEach(async () => {
        await open(['capacitor', 'android']);
        Object.assign(page, {
          translate: {
            instant: (_key: string, _values?: Record<string, number>) =>
              _values ? `${_key}(${Object.values(_values).join('|')})` : _key,
            use: () => undefined,
          },
        });
        const { uri: existing } = await Filesystem.getUri({
          path: '',
          directory: Directory.Data,
        });
        copy = folderCopy(
          Object.fromEntries(
            SEEDED_FILES.map((_file) => [_file, `imported ${_file}`]),
          ),
        );
        copier = async (_items) =>
          (
            (await copy({ to: IMPORT_DIR, existing, items: _items })) as {
              results: FolderFileResult[];
            }
          ).results;
      });

      it('loads the photos and graphs before the data is replaced, tells how far it is, and how many were unchanged', async () => {
        await write(
          'photo_bean.jpg',
          'imported photo_bean.jpg',
          Directory.Data,
        );
        // The data is replaced after the files of the backup were loaded.
        importBackup.and.callFake(
          (...args: [unknown, unknown, unknown, unknown, () => void]) => {
            expect(copy).toHaveBeenCalledTimes(1);
            args[4]();
            return Promise.resolve({ BACKUP: false });
          },
        );

        await page.importReading(
          commands.prepare(withEntries()),
          IMPORT_DIR,
          'Beanconqueror.zip',
          copier,
        );

        expect(copy.calls.first().args[0].items.length).toBe(5);
        expect(sheet.calls.first().args[1]).toBeTrue();
        const total = SEEDED_FILES.length;
        expect(progress).toEqual(
          jasmine.arrayContaining([
            { phase: 'load', done: 0, total: 5, skipped: 0 },
            { phase: 'load', done: 5, total: 5, skipped: 1 },
            { phase: 'backup', done: 0, total: 0, skipped: 1 },
            { phase: 'save', done: 0, total: 0, skipped: 1 },
            { phase: 'apply', done: total, total, skipped: 1 },
          ]),
        );
        expect(showLoadingSpinner).not.toHaveBeenCalled();
        expect(await filesIn('', Directory.Data)).toEqual(SEEDED_FILES);
        expect(await outcome()).toEqual(
          jasmine.objectContaining({ kind: 'imported', skipped: 1 }),
        );
        expect(showMessage).not.toHaveBeenCalled();
        expect(log.error).not.toHaveBeenCalled();
      });

      it('moves a photo two entries name into the app once and misses it for neither', async () => {
        database.values.set('BEANS', [
          entry('bean-1', {
            attachments: ['photo_bean.jpg', 'photo_bean2.png'],
          }),
          entry('bean-2', { attachments: ['photo_bean.jpg'] }),
        ]);
        await TestBed.inject(UIBeanStorage).initializeStorage();

        await page.importReading(
          commands.prepare(withEntries()),
          IMPORT_DIR,
          'Beanconqueror.zip',
          copier,
        );

        expect(await read('photo_bean.jpg', Directory.Data)).toBe(
          'imported photo_bean.jpg',
        );
        expect(showMessageWithList).not.toHaveBeenCalled();
        expect(log.error).not.toHaveBeenCalled();
      });

      it('changes nothing when a photo of the folder cannot be read', async () => {
        copy.and.callFake((_options: CopyFolderFilesOptions) =>
          Promise.resolve({
            results: _options.items.map(({ target }) =>
              target === 'photo_brew.jpg' ? 'failed' : 'copied',
            ),
          }),
        );

        await page.importReading(
          commands.prepare(withEntries()),
          IMPORT_DIR,
          'Beanconqueror.zip',
          copier,
        );

        expect(importBackup).not.toHaveBeenCalled();
        expect(await filesIn('', Directory.Data)).toEqual([]);
        expect(await outcome()).toEqual({
          kind: 'failed',
          messageKey: 'FULL_IMPORT_FROM_DIRECTORY_NOT_READ',
          cause: jasmine.any(Error),
        });
        // Support learns which file it was.
        expect(log.error).toHaveBeenCalledWith(
          jasmine.any(String),
          jasmine.objectContaining({
            message: 'Not read from the folder: photo_brew.jpg',
          }),
        );
        expect(showMessageWithDetails).not.toHaveBeenCalled();
        expect(showMessage).not.toHaveBeenCalled();
      });
    });

    it('hides the spinner of reading the file before the sheet opens, and shows none while the sheet imports', async () => {
      await open(['capacitor', 'android']);
      sheet.and.callFake(
        async (_file: DataSummary, _folder: boolean, run: ImportRun) => {
          expect(hideLoadingSpinner).toHaveBeenCalled();
          return { outcome: await run(() => undefined) };
        },
      );

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(sheet).toHaveBeenCalledTimes(1);
      expect(showLoadingSpinner).not.toHaveBeenCalled();
      expect(repairAfterImport).toHaveBeenCalledTimes(1);
    });

    it('opens the automatic backups after the import when the sheet asks for the data from before', async () => {
      await open(['capacitor', 'android']);
      sheet.and.callFake(
        async (_file: DataSummary, _folder: boolean, run: ImportRun) => ({
          outcome: await run(() => undefined),
          restore: true,
        }),
      );
      const backups = spyOn(
        page as unknown as {
          findAndImportAutomaticBackupFile(): Promise<void>;
        },
        'findAndImportAutomaticBackupFile',
      ).and.resolveTo();

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(backups).toHaveBeenCalledTimes(1);
    });

    it('imports nothing when the sheet is closed without agreeing', async () => {
      await open(['capacitor', 'android']);
      sheet.and.resolveTo({});

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importBackup).not.toHaveBeenCalled();
      expect(showMessageWithList).not.toHaveBeenCalled();
      expect(database.set).not.toHaveBeenCalled();
    });

    it('calls the import a success also when files of the backup are missing, and lists them after it', async () => {
      await open(['capacitor', 'android']);
      await Filesystem.rmdir({
        path: 'picked/folder',
        directory: Directory.Cache,
        recursive: true,
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual([]);
      expect(log.error).toHaveBeenCalledTimes(SEEDED_FILES.length);
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList).toHaveBeenCalledOnceWith(
        'IMPORT_FILES_MISSING',
        'IMPORT_FILES_MISSING_TITLE',
        'IMPORT_FILES_MISSING_LIST',
        jasmine.any(Array),
      );
      expect(showMessageWithList.calls.argsFor(0)[3].length).toBe(
        SEEDED_FILES.length,
      );
      expect(sheet).toHaveBeenCalledBefore(showMessageWithList);
    });

    it('does not list a file the backup lacks while the app still has it, but lists one missing in both with its entry', async () => {
      await open(['capacitor', 'android']);
      const texts = watchTexts();
      // An automatic backup is only the ZIP: no photos or graphs next to it.
      await Filesystem.rmdir({
        path: 'picked/folder',
        directory: Directory.Cache,
        recursive: true,
      });
      for (const file of SEEDED_FILES) {
        if (file !== 'photo_water.jpg') {
          await write(file, `kept ${file}`, Directory.Data);
        }
      }

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await read('photo_bean.jpg', Directory.Data)).toBe(
        'kept photo_bean.jpg',
      );
      expect(log.error.calls.allArgs()).toEqual([
        [
          'File to import with internal path',
          'photo_water.jpg',
          'does not exist at',
          `${IMPORT_DIR}/photo_water.jpg`,
          '; Skipping import.',
        ],
      ]);
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList.calls.argsFor(0)[3]).toEqual([
        'IMPORT_FILE_MISSING',
      ]);
      expect(texts).toHaveBeenCalledWith('IMPORT_FILE_OWNER.WATER', {
        name: 'a date',
      });
      expect(texts).toHaveBeenCalledWith('IMPORT_FILE_MISSING', {
        owner: 'IMPORT_FILE_OWNER.WATER',
        file: 'photo_water.jpg',
      });
    });

    it('says nothing about files when the backup lacks them all but the app has them', async () => {
      await open(['capacitor', 'android']);
      await Filesystem.rmdir({
        path: 'picked/folder',
        directory: Directory.Cache,
        recursive: true,
      });
      for (const file of SEEDED_FILES) {
        await write(file, `kept ${file}`, Directory.Data);
      }

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual(SEEDED_FILES);
      expect(log.error).not.toHaveBeenCalled();
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList).not.toHaveBeenCalled();
    });

    it('lists a file of the backup that cannot be copied', async () => {
      await open(['capacitor', 'android']);
      const copy = original('copy');
      spyOn(FilesystemWeb.prototype, 'copy').and.callFake(function (
        this: FilesystemWeb,
        _options,
      ) {
        return _options.to === 'photo_water.jpg'
          ? Promise.reject(new Error('disk full'))
          : copy(this, _options);
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual(
        SEEDED_FILES.filter((_file) => _file !== 'photo_water.jpg'),
      );
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList.calls.argsFor(0)[3]).toEqual([
        'IMPORT_FILE_MISSING',
      ]);
    });

    it('copies the files of the folder of the backup into the folder of the app on iOS', async () => {
      await open(['capacitor', 'ios']);

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Documents)).toEqual(SEEDED_FILES);
      expect(log.error).not.toHaveBeenCalled();
      expect(showMessageWithList).not.toHaveBeenCalled();
    });

    it('lists on iOS the files that are neither next to the backup nor in the folder of the app', async () => {
      await open(['capacitor', 'ios']);
      // The chosen zip reaches the app as a copy, without the files next to it.
      await Filesystem.rmdir({
        path: 'picked/folder',
        directory: Directory.Cache,
        recursive: true,
      });
      for (const file of SEEDED_FILES) {
        if (file !== 'photo_bean.jpg') {
          await write(file, `copied ${file}`, Directory.Documents);
        }
      }

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList.calls.argsFor(0)[3]).toEqual([
        'IMPORT_FILE_MISSING',
      ]);
    });

    it('copies no files in the browser', async () => {
      await open(['desktop']);

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual([]);
      expect(await filesIn('', Directory.Documents)).toEqual([]);
      // It does not even try.
      expect(log.error).not.toHaveBeenCalled();
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithList).not.toHaveBeenCalled();
    });

    it('copies no files when the data was put back as it was', async () => {
      await open(['capacitor', 'android']);
      const cause = new Error('quota exceeded');
      importBackup.and.resolveTo({ BACKUP: true, cause });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await filesIn('', Directory.Data)).toEqual([]);
      expect(repairAfterImport).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
      expect(await outcome()).toEqual({
        kind: 'failed',
        messageKey: 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
        cause,
      });
    });

    it('hands the settings on with the view as text', async () => {
      await open(['capacitor', 'ios']);

      await page.importReading(
        commands.prepare(parsed({ brew_view: 1 })),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importedSettings().brew_view).toBe('1');
    });

    it('replaces the imported filters with the empty filters of this version', async () => {
      await open(['capacitor', 'ios']);
      const content = parsed({ brew_filter: { OPEN: { mill: ['gone'] } } });

      await page.importReading(
        commands.prepare(content),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importedSettings().brew_filter).toEqual({
        ARCHIVED: new Settings().GET_BREW_FILTER(),
        OPEN: new Settings().GET_BREW_FILTER(),
      });
      expect(importedSettings().bean_filter).toEqual({
        OPEN: new Settings().GET_BEAN_FILTER(),
        ARCHIVED: new Settings().GET_BEAN_FILTER(),
      });
      expect(
        (content.SETTINGS as unknown as { brew_filter?: object }).brew_filter,
      ).toBeUndefined();
    });

    it('gives settings without an order of the brew fields the one of this version', async () => {
      await open(['capacitor', 'ios']);

      await page.importReading(
        commands.prepare(parsed({ brew_order: undefined })),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importedSettings().brew_order).toEqual(
        structuredClone(new Settings().brew_order),
      );
    });

    it('gives settings with an order of the brew fields in the old structure the one of this version', async () => {
      await open(['capacitor', 'ios']);

      await page.importReading(
        commands.prepare(
          parsed({ brew_order: { grind_size: 1, grind_weight: 2 } }),
        ),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importedSettings().brew_order).toEqual(
        structuredClone(new Settings().brew_order),
      );
    });

    it('keeps an order of the brew fields in the current structure', async () => {
      await open(['capacitor', 'ios']);
      const order = { before: { grind_size: 2 }, while: {}, after: {} };

      await page.importReading(
        commands.prepare(parsed({ brew_order: order })),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(importedSettings().brew_order).toEqual(order);
    });

    it('repairs the imported settings, applies their language and theme, and asks about analytics when they do not tell', async () => {
      await open(['capacitor', 'ios']);
      settings.language = 'de';
      settings.matomo_analytics = undefined;
      const use = jasmine.createSpy('use');
      const setMomentLocale = jasmine.createSpy('setMomentLocale');
      const adjustTheme = jasmine.createSpy('adjustTheme').and.resolveTo();
      const disableTracking = jasmine.createSpy('disableTracking');
      assign({
        translate: { instant: (_key: string) => _key, use },
        uiHelper: { setMomentLocale },
        themeService: { adjustTheme },
        uiAnalytics: { disableTracking },
      });
      const question = spyOn(
        page as unknown as { showAnalyticsInformation(): Promise<void> },
        'showAnalyticsInformation',
      ).and.resolveTo();

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(repairAfterImport).toHaveBeenCalledTimes(1);
      expect(disableTracking).toHaveBeenCalledBefore(use);
      expect(use).toHaveBeenCalledOnceWith('de');
      expect(setMomentLocale).toHaveBeenCalledOnceWith('de');
      expect(adjustTheme).toHaveBeenCalledTimes(1);
      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(question).toHaveBeenCalledTimes(1);
    });

    it('does not call the import a success when the settings were not repaired, and says the data is stored', async () => {
      await open(['capacitor', 'ios']);
      repairAfterImport.and.resolveTo(false);
      settings.matomo_analytics = true;
      const enableTracking = jasmine.createSpy('enableTracking');
      assign({
        uiAnalytics: { disableTracking: () => undefined, enableTracking },
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: false }),
      );
      expect(showMessageWithDetails).not.toHaveBeenCalled();
      expect(enableTracking).toHaveBeenCalledTimes(1);
    });

    it('turns tracking on again when the imported settings tell', async () => {
      await open(['capacitor', 'ios']);
      settings.matomo_analytics = true;
      const enableTracking = jasmine.createSpy('enableTracking');
      assign({
        uiAnalytics: { disableTracking: () => undefined, enableTracking },
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(enableTracking).toHaveBeenCalledTimes(1);
    });

    it('reports an import that replaced the data, not one put back', async () => {
      await open(['capacitor', 'ios']);
      const imported = (page as unknown as { imported: { emit: jasmine.Spy } })
        .imported.emit;

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );
      expect(imported).toHaveBeenCalledTimes(1);

      importBackup.and.resolveTo({ BACKUP: true, cause: new Error('full') });
      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );
      expect(imported).toHaveBeenCalledTimes(1);
    });

    it('reports an import that failed and could not be put back, as the data may be in part replaced', async () => {
      await open(['capacitor', 'ios']);
      const imported = (page as unknown as { imported: { emit: jasmine.Spy } })
        .imported.emit;
      importBackup.and.rejectWith(new ImportNotRolledBackError(true));

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(imported).toHaveBeenCalledTimes(1);
    });

    it('leaves tracking off when the settings say no', async () => {
      await open(['capacitor', 'ios']);
      const enableTracking = jasmine.createSpy('enableTracking');
      assign({
        uiAnalytics: { disableTracking: () => undefined, enableTracking },
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(settings.matomo_analytics).toBeFalse();
      expect(enableTracking).not.toHaveBeenCalled();
    });

    it('says that the import was stored when the theme of the import cannot be applied', async () => {
      await open(['capacitor', 'ios']);
      const error = new Error('no theme');
      assign({ themeService: { adjustTheme: () => Promise.reject(error) } });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(showMessage).not.toHaveBeenCalled();
      expect(await outcome()).toEqual({
        kind: 'failed',
        messageKey: 'IMPORT_STORED_RELOAD_FAILED',
        cause: error,
      });
    });

    it('does not report a failure when a step after the success message fails', async () => {
      await open(['capacitor', 'ios']);
      assign({
        uiAnalytics: {
          disableTracking: () => undefined,
          enableTracking: () => Promise.reject(new Error('not tracked')),
        },
      });

      await page.importReading(
        commands.prepare(parsed()),
        IMPORT_DIR,
        'Beanconqueror.zip',
      );

      expect(await outcome()).toEqual(
        jasmine.objectContaining({ kind: 'imported', finished: true }),
      );
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    for (const [name, content, problem] of [
      ['an empty file', {}, 'The file holds no list SETTINGS, BEANS, BREWS'],
      [
        'the file of another app',
        { recipes: [{ name: 'V60' }], version: 3 },
        'The file holds no list SETTINGS, BEANS, BREWS',
      ],
      ['a list', [{ SETTINGS: [{}] }], 'The file holds no JSON object'],
    ] as [string, unknown, string][]) {
      it(`refuses ${name} as no backup before anything is asked or imported`, async () => {
        await open(['capacitor', 'android']);
        await page.importReading(
          commands.prepare(content),
          IMPORT_DIR,
          'Beanconqueror.zip',
        );

        expect(sheet).not.toHaveBeenCalled();
        expect(importBackup).not.toHaveBeenCalled();
        expect(showMessage).not.toHaveBeenCalled();
        expect(hideLoadingSpinner).toHaveBeenCalled();
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'IMPORT_NOT_A_BACKUP',
          problem,
        );
        expect(await filesIn('', Directory.Data)).toEqual([]);
        expect(database.set).not.toHaveBeenCalled();
      });
    }

    // Taken for a backup, but without the settings it cannot be imported.
    for (const [name, content] of [
      ['a file without settings', { BREWS: [{}], BEANS: [{}] }],
      ['a file with an empty list of settings', { SETTINGS: [] }],
    ] as [string, object][]) {
      it(`refuses ${name} before anything is asked or imported`, async () => {
        await open(['capacitor', 'android']);

        await page.importReading(
          commands.prepare(content),
          IMPORT_DIR,
          'Beanconqueror.zip',
        );

        expect(importBackup).not.toHaveBeenCalled();
        expect(showMessage).not.toHaveBeenCalled();
        // The settings of the file are missing: the reason is shown apart.
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'INVALID_FILE_DATA',
          jasmine.any(TypeError),
        );
        expect(await filesIn('', Directory.Data)).toEqual([]);
      });
    }
  });

  describe('reading the chosen file', () => {
    /** A backup read for the import with these lists. */
    const backupWith = (_lists: object) =>
      jasmine.objectContaining({
        kind: 'backup',
        content: jasmine.objectContaining(_lists),
      });

    it('reports a file that cannot be read with the reason', async () => {
      await android();

      await page.readAndImport(
        'zip',
        '/CACHE/picked/gone.zip',
        '/CACHE/picked',
        'gone.zip',
      );

      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'ERROR_ON_FILE_READING',
        jasmine.any(Error),
      );
    });

    it('imports a JSON file of an older export as a backup', async () => {
      await android();
      await write(
        'picked/Beanconqueror.json',
        '{"SETTINGS":[{}],"BREWS":[]}',
        Directory.Cache,
      );
      const importJSON = spyOn(page, 'importReading').and.resolveTo();

      await page.readAndImport(
        'json',
        '/CACHE/picked/Beanconqueror.json',
        '/CACHE/picked',
        'Beanconqueror.json',
      );

      expect(importJSON.calls.allArgs()).toEqual([
        [
          backupWith({ BREWS: [] }),
          '/CACHE/picked',
          'Beanconqueror.json',
          undefined,
        ],
      ]);
    });

    it('refuses a JSON file of another app with the reason, without writing', async () => {
      await android();
      await write(
        'picked/brews.json',
        '{"shots":[{"dose":18}]}',
        Directory.Cache,
      );

      await page.readAndImport(
        'json',
        '/CACHE/picked/brews.json',
        '/CACHE/picked',
        'brews.json',
      );

      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'IMPORT_NOT_A_BACKUP',
        'The file holds no list SETTINGS, BEANS, BREWS',
      );
      expect(log.error).toHaveBeenCalledOnceWith(
        'Import - refused: The file holds no list SETTINGS, BEANS, BREWS',
      );
      expect(database.set).not.toHaveBeenCalled();
    });

    it('refuses a zip without settings, beans and brews with the reason, without writing', async () => {
      await android();
      await write('picked/other.zip', 'zip of another app', Directory.Cache);
      assign({
        uiExportImportHelper: {
          getJSONFromZIPArrayBufferContent: () =>
            Promise.resolve({ PHOTOS: [] }),
        },
      });

      await page.readAndImport(
        'zip',
        '/CACHE/picked/other.zip',
        '/CACHE/picked',
        'other.zip',
      );

      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'IMPORT_NOT_A_BACKUP',
        'The file holds no list SETTINGS, BEANS, BREWS',
      );
      expect(database.set).not.toHaveBeenCalled();
    });

    /** Writes a real zip with these files to the picked folder. */
    async function writeZip(
      _name: string,
      _files: Record<string, string>,
    ): Promise<void> {
      await writeBytes(_name, await zipBytes(_files));
    }

    async function zipBytes(
      _files: Record<string, string>,
    ): Promise<Uint8Array> {
      const writer = new ZipWriter(new Uint8ArrayWriter());
      for (const [name, text] of Object.entries(_files)) {
        await writer.add(name, new TextReader(text));
      }
      return writer.close();
    }

    /** Writes these bytes as a file to the picked folder. */
    async function writeBytes(_name: string, bytes: Uint8Array): Promise<void> {
      await Filesystem.writeFile({
        path: `picked/${_name}`,
        directory: Directory.Cache,
        data: btoa(String.fromCharCode(...bytes)),
        recursive: true,
      });
    }

    /** The page reads zips with the helper of the app, not a stand-in. */
    function readZipsForReal(): void {
      assign({
        uiExportImportHelper: Object.assign(
          Object.create(UIExportImportHelper.prototype) as object,
          { uiLog: log },
        ),
      });
    }

    for (const [name, files, problem] of [
      [
        'a zip of another app',
        { 'recipes.json': '{"recipes":[]}' },
        'The zip file holds no Beanconqueror.json',
      ],
      ['an empty zip', {}, 'The zip file is empty'],
    ] as [string, Record<string, string>, string][]) {
      it(`refuses ${name} as no backup, without writing`, async () => {
        await android();
        readZipsForReal();
        await writeZip('other.zip', files);

        await page.readAndImport(
          'zip',
          '/CACHE/picked/other.zip',
          '/CACHE/picked',
          'other.zip',
        );

        expect(showMessage).not.toHaveBeenCalled();
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'IMPORT_NOT_A_BACKUP',
          problem,
        );
        expect(log.error).toHaveBeenCalledOnceWith(
          `Import - refused: ${problem}`,
        );
        expect(hideLoadingSpinner).toHaveBeenCalled();
        expect(database.set).not.toHaveBeenCalled();
      });
    }

    it('still imports a zip of an export after reading it for real', async () => {
      await android();
      readZipsForReal();
      await writeZip('Beanconqueror.zip', {
        'Beanconqueror.json': '{"SETTINGS":[{}],"BREWS":[{"a":1}]}',
        'Beanconqueror_Brews_1.json': '[{"a":2}]',
      });
      const importJSON = spyOn(page, 'importReading').and.resolveTo();

      await page.readAndImport(
        'zip',
        '/CACHE/picked/Beanconqueror.zip',
        '/CACHE/picked',
        'Beanconqueror.zip',
      );

      expect(importJSON.calls.allArgs()).toEqual([
        [
          backupWith({ BREWS: [{ a: 1 }, { a: 2 }] }),
          '/CACHE/picked',
          'Beanconqueror.zip',
          undefined,
        ],
      ]);
    });

    /**
     * Reads the picked file Beanconqueror.zip as the import of a zip does. A
     * refused reading is shown as the page does; a backup is only recorded.
     */
    async function readPickedZip(): Promise<jasmine.Spy> {
      const importReading: PageUnderTest['importReading'] =
        page.importReading.bind(page);
      const importJSON = spyOn(page, 'importReading').and.callFake(
        (reading: unknown, directory: string, name: string) =>
          (reading as { kind: string }).kind === 'refused'
            ? importReading(reading, directory, name)
            : Promise.resolve(),
      );
      await page.readAndImport(
        'zip',
        '/CACHE/picked/Beanconqueror.zip',
        '/CACHE/picked',
        'Beanconqueror.zip',
      );
      return importJSON;
    }

    /** The backups read from the picked file that went on to be imported. */
    const importedBackups = (importJSON: jasmine.Spy) =>
      importJSON.calls
        .allArgs()
        .filter(
          ([reading]) => (reading as { kind: string }).kind !== 'refused',
        );

    const brewsFrom = (_from: number, _count: number) =>
      JSON.stringify(
        Array.from({ length: _count }, (_, i) => ({ i: _from + i })),
      );

    for (const [name, bytes] of [
      [
        'a file that is no zip',
        () => Promise.resolve(new TextEncoder().encode('Beanconqueror backup')),
      ],
      [
        'a zip cut off while it was copied',
        async () => {
          const whole = await zipBytes({
            'Beanconqueror.json': `{"SETTINGS":[{}],"BREWS":${brewsFrom(0, 50)}}`,
          });
          return whole.slice(0, Math.floor(whole.length / 2));
        },
      ],
    ] as [string, () => Promise<Uint8Array>][]) {
      it(`refuses ${name} as no backup, so the data stays as it is`, async () => {
        await android();
        readZipsForReal();
        await writeBytes('Beanconqueror.zip', await bytes());

        const importJSON = await readPickedZip();

        expect(importedBackups(importJSON)).toEqual([]);
        expect(database.set).not.toHaveBeenCalled();
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'IMPORT_NOT_A_BACKUP',
          jasmine.any(String),
        );
      });
    }

    it('refuses a split export in which a part is missing, so no data is replaced with a part of the backup', async () => {
      await android();
      readZipsForReal();
      await writeZip('Beanconqueror.zip', {
        'Beanconqueror.json': `{"SETTINGS":[{}],"BREWS":${brewsFrom(0, 500)}}`,
        'Beanconqueror_Brews_1.json': brewsFrom(500, 500),
        'Beanconqueror_Brews_3.json': brewsFrom(1500, 10),
      });

      const importJSON = await readPickedZip();

      expect(importedBackups(importJSON)).toEqual([]);
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'IMPORT_ONLY_PART_OF_BACKUP',
        jasmine.any(String),
      );
    });

    it('refuses a split export whose main file lacks the list continued in the other files', async () => {
      await android();
      readZipsForReal();
      await writeZip('Beanconqueror.zip', {
        'Beanconqueror.json': '{"SETTINGS":[{}],"BEANS":[]}',
        'Beanconqueror_Brews_1.json': brewsFrom(500, 3),
      });

      const importJSON = await readPickedZip();

      expect(importedBackups(importJSON)).toEqual([]);
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'IMPORT_ONLY_PART_OF_BACKUP',
        jasmine.any(String),
      );
    });

    it('imports every part of a split export in their order', async () => {
      await android();
      readZipsForReal();
      await writeZip('Beanconqueror.zip', {
        'Beanconqueror.json': `{"SETTINGS":[{}],"BREWS":${brewsFrom(0, 500)}}`,
        'Beanconqueror_Brews_2.json': brewsFrom(1000, 2),
        'Beanconqueror_Brews_1.json': brewsFrom(500, 500),
      });

      const importJSON = await readPickedZip();

      const [[reading]] = importJSON.calls.allArgs() as [
        { content: { BREWS: { i: number }[] } },
      ][];
      expect(reading.content.BREWS.map((b) => b.i)).toEqual(
        Array.from({ length: 1002 }, (_, i) => i),
      );
    });

    for (const [list, size] of [
      ['BREWS', 500],
      ['BEANS', 500],
      ['BARISTAMODE_BREWS', 250],
    ] as [string, number][]) {
      it(`refuses a JSON file with ${size} ${list}, the first part of a split export`, async () => {
        await android();
        const content = {
          SETTINGS: [{}],
          [list]: Array.from({ length: size }, (_, i) => ({ i })),
        };
        await write(
          'picked/Beanconqueror.json',
          JSON.stringify(content),
          Directory.Cache,
        );
        await page.readAndImport(
          'json',
          '/CACHE/picked/Beanconqueror.json',
          '/CACHE/picked',
          'Beanconqueror.json',
        );

        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'IMPORT_ONLY_PART_OF_BACKUP',
          `The list ${list} holds ${size} entries, the size of the first part of an export split into several files`,
        );
        expect(hideLoadingSpinner).toHaveBeenCalled();
        expect(database.set).not.toHaveBeenCalled();
      });
    }

    it('imports a JSON file with more brews than one part of a split export', async () => {
      await android();
      const content = {
        SETTINGS: [{}],
        BREWS: Array.from({ length: 501 }, (_, i) => ({ i })),
      };
      await write(
        'picked/Beanconqueror.json',
        JSON.stringify(content),
        Directory.Cache,
      );
      const importJSON = spyOn(page, 'importReading').and.resolveTo();

      await page.readAndImport(
        'json',
        '/CACHE/picked/Beanconqueror.json',
        '/CACHE/picked',
        'Beanconqueror.json',
      );

      expect(importJSON).toHaveBeenCalledOnceWith(
        backupWith({ BREWS: content.BREWS }),
        '/CACHE/picked',
        'Beanconqueror.json',
        undefined,
      );
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('reports a JSON file that is damaged', async () => {
      await android();
      await write('picked/Beanconqueror.json', '{"BREWS":', Directory.Cache);

      await page.readAndImport(
        'json',
        '/CACHE/picked/Beanconqueror.json',
        '/CACHE/picked',
        'Beanconqueror.json',
      );

      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'ERROR_ON_FILE_READING',
        jasmine.any(SyntaxError),
      );
    });
  });

  describe('importing beans from an Excel file', () => {
    const XLSX =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    let importBeansByExcel: jasmine.Spy;
    let importGreenBeansByExcel: jasmine.Spy;
    let readFileAsUint8Array: jasmine.Spy;
    let picked: { path?: string; mimeType: string; name: string }[];
    let pickFiles: jasmine.Spy;

    async function open(_platforms: string[]): Promise<void> {
      await createPage(_platforms);
      importBeansByExcel = jasmine.createSpy('importBeansByExcel');
      importGreenBeansByExcel = jasmine.createSpy('importGreenBeansByExcel');
      readFileAsUint8Array = jasmine
        .createSpy('readFileAsUint8Array')
        .and.resolveTo(new Uint8Array([1, 2, 3]));
      // The page goes through the backup commands, which hand over to UIExcel.
      assign({
        backup: {
          importBeansFromExcel: (bytes: ArrayBuffer, kind: string): unknown =>
            (kind === 'roasted' ? importBeansByExcel : importGreenBeansByExcel)(
              bytes,
            ),
        },
        uiFileHelper: { readFileAsUint8Array },
      });
      picked = [{ path: 'file:///docs/beans.xlsx', mimeType: XLSX, name: 'b' }];
      pickFiles = spyOn(FilePickerWeb.prototype, 'pickFiles').and.callFake(() =>
        Promise.resolve({ files: picked } as Awaited<
          ReturnType<FilePickerWeb['pickFiles']>
        >),
      );
    }

    /** The bytes the import was given. */
    const bytesOf = (_spy: jasmine.Spy) =>
      Array.from(new Uint8Array(_spy.calls.argsFor(0)[0] as ArrayBuffer));

    for (const [kind, expected] of [
      ['roasted', 'importBeansByExcel'],
      ['green', 'importGreenBeansByExcel'],
    ] as const) {
      it(`imports the ${kind} beans of the chosen file on a device`, async () => {
        await open(['capacitor', 'android']);

        await page.importBeansExcel(kind);

        const spies = { importBeansByExcel, importGreenBeansByExcel };
        const other =
          expected === 'importBeansByExcel'
            ? importGreenBeansByExcel
            : importBeansByExcel;
        expect(readFileAsUint8Array).toHaveBeenCalledOnceWith(
          'file:///docs/beans.xlsx',
        );
        expect(bytesOf(spies[expected])).toEqual([1, 2, 3]);
        expect(other).not.toHaveBeenCalled();
        expect(showMessage).not.toHaveBeenCalled();
      });
    }

    it('imports roasted beans when no kind is given', async () => {
      await open(['capacitor', 'ios']);

      await page.importBeansExcel();

      expect(importBeansByExcel).toHaveBeenCalledTimes(1);
      expect(importGreenBeansByExcel).not.toHaveBeenCalled();
    });

    for (const [kind, expected] of [
      ['roasted', 'importBeansByExcel'],
      ['green', 'importGreenBeansByExcel'],
    ] as const) {
      it(`imports the ${kind} beans of the file chosen in the browser`, async () => {
        await open([]);
        const chosen = new File([new Uint8Array([4, 5])], 'beans.xlsx');
        let accept: string | undefined;
        spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (
          this: HTMLInputElement,
        ) {
          accept = this.accept;
          Object.defineProperty(this, 'files', { value: [chosen] });
          this.dispatchEvent(new Event('change'));
        });

        const spies = { importBeansByExcel, importGreenBeansByExcel };
        const imported = new Promise<void>((_resolve) =>
          spies[expected].and.callFake(() => _resolve()),
        );

        await page.importBeansExcel(kind);
        await imported;

        expect(accept).toBe('');
        expect(bytesOf(spies[expected])).toEqual([4, 5]);
        expect(pickFiles).not.toHaveBeenCalled();
      });
    }

    it('imports nothing when the browser dialog is closed without a file', async () => {
      await open([]);
      spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (
        this: HTMLInputElement,
      ) {
        this.dispatchEvent(new Event('change'));
      });

      await page.importBeansExcel();
      await new Promise((_resolve) => setTimeout(_resolve));

      expect(importBeansByExcel).not.toHaveBeenCalled();
    });

    it('imports nothing when the picker is closed or gives no file', async () => {
      await open(['capacitor', 'ios']);
      picked = [];
      await page.importBeansExcel();
      pickFiles.and.rejectWith(new Error('pickFiles canceled.'));

      await page.importBeansExcel();

      expect(readFileAsUint8Array).not.toHaveBeenCalled();
      expect(importBeansByExcel).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    for (const mimeType of ['application/zip', 'text/csv', '']) {
      it(`refuses a file of the type "${mimeType}"`, async () => {
        await open(['capacitor', 'android']);
        picked = [{ path: 'file:///docs/a', mimeType, name: 'a' }];

        await page.importBeansExcel('green');

        expect(readFileAsUint8Array).not.toHaveBeenCalled();
        expect(importGreenBeansByExcel).not.toHaveBeenCalled();
        expect(showMessage.calls.allArgs()).toEqual([['INVALID_FILE_FORMAT']]);
      });
    }

    it('has its card over the page before it reads the chosen file', async () => {
      await open(['capacitor', 'android']);
      readFileAsUint8Array.and.callFake(() => {
        card.push('read');
        return Promise.resolve(new Uint8Array([1]));
      });
      importBeansByExcel.and.callFake(() => card.push('import'));

      await page.importBeansExcel();

      expect(card).toEqual(['WAIT.EXCEL_IMPORT', 'read', 'import']);
    });

    it('tells when the file chosen in the browser could not be read', async () => {
      await open([]);
      const error = new Error('The file is gone');
      const chosen = new File([], 'beans.xlsx');
      spyOn(chosen, 'arrayBuffer').and.rejectWith(error);
      spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (
        this: HTMLInputElement,
      ) {
        Object.defineProperty(this, 'files', { value: [chosen] });
        this.dispatchEvent(new Event('change'));
      });
      showMessageWithDetails.and.callFake((key: string) => {
        card.push(key);
        return Promise.resolve();
      });

      await page.importBeansExcel();
      await new Promise((_resolve) => setTimeout(_resolve));

      expect(card).toEqual([
        'WAIT.EXCEL_IMPORT',
        'gone',
        'ERROR_ON_FILE_READING',
      ]);
      expect(importBeansByExcel).not.toHaveBeenCalled();
    });

    it('tells when the chosen file could not be read, and imports nothing', async () => {
      await open(['capacitor', 'android']);
      const error = new Error('File does not exist');
      readFileAsUint8Array.and.rejectWith(error);
      showMessageWithDetails.and.callFake((key: string) => {
        card.push(key);
        return Promise.resolve();
      });

      await page.importBeansExcel();

      // The card does not cover the message.
      expect(card).toEqual([
        'WAIT.EXCEL_IMPORT',
        'gone',
        'ERROR_ON_FILE_READING',
      ]);
      expect(importBeansByExcel).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'ERROR_ON_FILE_READING',
        error,
      );
      expect(log.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('choosing a file on a device', () => {
    let doImport: jasmine.Spy;
    let picked: { path?: string; mimeType: string; name: string }[];

    async function open(_platforms: string[]): Promise<void> {
      await createPage(_platforms);
      doImport = spyOn(page, 'readAndImport').and.resolveTo();
      spyOn(FilePickerWeb.prototype, 'pickFiles').and.callFake(() =>
        Promise.resolve({ files: picked } as Awaited<
          ReturnType<FilePickerWeb['pickFiles']>
        >),
      );
    }

    it('imports a zip on iOS together with the files of its folder', async () => {
      picked = [
        {
          path: 'file:///docs/My Export/Beanconqueror 2.zip',
          mimeType: 'application/zip',
          name: 'Beanconqueror 2.zip',
        },
      ];
      await open(['capacitor', 'ios']);

      await page.import();

      expect(doImport.calls.allArgs()).toEqual([
        [
          'zip',
          'file:///docs/My Export/Beanconqueror 2.zip',
          'file:///docs/My Export',
          'Beanconqueror 2.zip',
        ],
      ]);
    });

    it('imports a zip on Android with the files of the export folder, wherever the zip was', async () => {
      picked = [
        {
          path: 'content://downloads/Beanconqueror.zip',
          mimeType: 'application/x-zip-compressed',
          name: 'Beanconqueror.zip',
        },
      ];
      await open(['capacitor', 'android']);

      await page.import();

      expect(doImport.calls.allArgs()).toEqual([
        [
          'zip',
          'content://downloads/Beanconqueror.zip',
          '/EXTERNAL/Download/Beanconqueror_export',
          'Beanconqueror.zip',
        ],
      ]);
    });

    it('hands a JSON file on as such', async () => {
      picked = [
        {
          path: 'file:///docs/Beanconqueror.json',
          mimeType: 'application/json',
          name: 'Beanconqueror.json',
        },
      ];
      await open(['capacitor', 'ios']);

      await page.import();

      expect(doImport.calls.argsFor(0)[0]).toBe('json');
    });

    for (const mimeType of ['image/jpeg', 'application/pdf', '']) {
      it(`refuses a file of the type "${mimeType}"`, async () => {
        picked = [{ path: 'file:///docs/a', mimeType, name: 'a' }];
        await open(['capacitor', 'ios']);

        await page.import();

        expect(doImport).not.toHaveBeenCalled();
        expect(showMessage.calls.allArgs()).toEqual([['INVALID_FILE_FORMAT']]);
      });
    }

    it('does nothing when no file was chosen', async () => {
      await open(['capacitor', 'ios']);
      for (const nothing of [
        [],
        undefined,
        [{ mimeType: 'application/zip', name: 'a.zip' }],
      ]) {
        picked = nothing;

        await page.import();
      }

      expect(doImport).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('does nothing when the picker is closed', async () => {
      await open(['capacitor', 'ios']);
      (FilePickerWeb.prototype.pickFiles as jasmine.Spy).and.rejectWith(
        new Error('pickFiles canceled.'),
      );

      await page.import();

      expect(doImport).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails).not.toHaveBeenCalled();
    });

    it('says that the file is read, before it looks for its folder', async () => {
      picked = [
        {
          path: 'file:///docs/Beanconqueror.zip',
          mimeType: 'application/zip',
          name: 'Beanconqueror.zip',
        },
      ];
      await open(['capacitor', 'ios']);
      doImport.and.callThrough();
      assign({
        backup: {
          importFolderOf: () => {
            card.push('folder');
            return Promise.resolve('file:///docs');
          },
          readFile: () => {
            card.push('read');
            return Promise.reject(new Error('gone'));
          },
        },
      });
      showMessageWithDetails.and.callFake(() => {
        card.push('message');
        return Promise.resolve();
      });

      await page.import();

      expect(card).toEqual([
        'FULL_IMPORT_READING',
        'folder',
        'read',
        'gone',
        'message',
      ]);
    });

    it('tells when the folder of the photos and graphs is not found', async () => {
      picked = [
        {
          path: 'content://downloads/Beanconqueror.zip',
          mimeType: 'application/zip',
          name: 'Beanconqueror.zip',
        },
      ];
      await open(['capacitor', 'android']);
      const error = new Error('no external storage');
      spyOn(FilesystemWeb.prototype, 'getUri').and.rejectWith(error);

      await page.import();

      expect(doImport).not.toHaveBeenCalled();
      expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
        'ERROR_ON_FILE_READING',
        error,
      );
      expect(card).toEqual(['FULL_IMPORT_READING', 'gone']);
    });

    it('imports a file found with the automatic backups under its name', async () => {
      const uri =
        'file:///data/Download/Beanconqueror_export/Beanconqueror_automatic_export_12_11_2026.zip';
      await open(['capacitor', 'ios']);
      assign({
        modalCtrl: {
          create: () =>
            Promise.resolve({
              present: () => Promise.resolve(),
              onWillDismiss: () =>
                Promise.resolve({ data: { choosenURI: uri } }),
            }),
        },
      });

      await (
        page as unknown as { findAndImportAutomaticBackupFile(): Promise<void> }
      ).findAndImportAutomaticBackupFile();

      expect(doImport).toHaveBeenCalledOnceWith(
        'zip',
        uri,
        'file:///data/Download/Beanconqueror_export',
        'Beanconqueror_automatic_export_12_11_2026.zip',
      );
    });

    it('imports nothing when no automatic backup was chosen', async () => {
      await open(['capacitor', 'ios']);
      assign({
        modalCtrl: {
          create: () =>
            Promise.resolve({
              present: () => Promise.resolve(),
              onWillDismiss: () =>
                Promise.resolve({ data: { choosenURI: '' } }),
            }),
        },
      });

      await (
        page as unknown as { findAndImportAutomaticBackupFile(): Promise<void> }
      ).findAndImportAutomaticBackupFile();

      expect(doImport).not.toHaveBeenCalled();
    });
  });

  describe('choosing a file in the browser', () => {
    let importJSON: jasmine.Spy;
    let parse: jasmine.Spy;
    /** Resolves when the page has dealt with the chosen file. */
    let done: Promise<void>;

    /** Opens the import and chooses the file, as the file dialog would. */
    async function choose(_file: File | undefined): Promise<void> {
      await createPage(['desktop']);
      let finished: () => void;
      done = new Promise((_resolve) => (finished = _resolve));
      parse = jasmine
        .createSpy('getJSONFromZIPArrayBufferContent')
        .and.resolveTo({ SETTINGS: [{}], BREWS: [] });
      importJSON = spyOn(page, 'importReading').and.callFake(() => {
        finished();
        return Promise.resolve();
      });
      for (const message of [showMessage, showMessageWithDetails]) {
        message.and.callFake(() => {
          finished();
          return Promise.resolve();
        });
      }
      assign({
        uiExportImportHelper: { getJSONFromZIPArrayBufferContent: parse },
      });
      spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (
        this: HTMLInputElement,
      ) {
        const chosen = new DataTransfer();
        if (_file) {
          chosen.items.add(_file);
        }
        this.files = chosen.files;
        this.dispatchEvent(new Event('change'));
      });

      await page.import();
    }

    it('reads a zip and imports its data under the name of the file, without a folder of files', async () => {
      await choose(new File([new Uint8Array([80, 75, 3, 4])], 'My Backup.ZIP'));
      await done;

      expect(
        Array.from(new Uint8Array(parse.calls.argsFor(0)[0] as ArrayBuffer)),
      ).toEqual([80, 75, 3, 4]);
      expect(importJSON.calls.allArgs()).toEqual([
        [
          jasmine.objectContaining({
            kind: 'backup',
            content: jasmine.objectContaining({ BREWS: [] }),
          }),
          '',
          'My Backup.ZIP',
        ],
      ]);
      expect(showLoadingSpinner.calls.allArgs()).toEqual([
        ['FULL_IMPORT_READING'],
      ]);
      expect(showMessage).not.toHaveBeenCalled();
    });

    for (const name of ['Beanconqueror.json', 'backup.zip.txt', 'zip.']) {
      it(`refuses the file ${name}`, async () => {
        await choose(new File(['{}'], name));
        await done;

        expect(showMessage.calls.allArgs()).toEqual([['INVALID_FILE_FORMAT']]);
        expect(parse).not.toHaveBeenCalled();
        expect(importJSON).not.toHaveBeenCalled();
      });
    }

    it('takes a file without an ending that is called zip for a zip', async () => {
      await choose(new File(['{}'], 'zip'));
      await done;

      expect(importJSON).toHaveBeenCalledTimes(1);
    });

    it('reports a zip that cannot be read, with the reason, and hides the spinner', async () => {
      await choose(new File(['no zip'], 'Beanconqueror.zip'));
      parse.and.rejectWith(new Error('not a zip'));
      await done;

      expect(showMessage).not.toHaveBeenCalled();
      expect(showMessageWithDetails.calls.allArgs()).toEqual([
        ['ERROR_ON_FILE_READING', new Error('not a zip')],
      ]);
      expect(hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(importJSON).not.toHaveBeenCalled();
    });

    it('refuses a zip that is no backup, with the reason, and hides the spinner', async () => {
      await choose(new File(['zip'], 'Other.zip'));
      // The refusal is part of the import of what was read.
      importJSON.and.callThrough();
      parse.and.rejectWith(
        new NotABackupError('The zip file holds no Beanconqueror.json'),
      );
      await done;

      expect(showMessageWithDetails.calls.allArgs()).toEqual([
        ['IMPORT_NOT_A_BACKUP', 'The zip file holds no Beanconqueror.json'],
      ]);
      expect(hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('does nothing when the dialog is closed without a file', async () => {
      await choose(undefined);
      // Longer than reading a file takes.
      await new Promise((_resolve) => setTimeout(_resolve, 100));

      expect(parse).not.toHaveBeenCalled();
      expect(importJSON).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
    });
  });

  describe('exporting the brews by weight', () => {
    const prep = (_uuid: string, _type: string) =>
      entry(_uuid, { connectedPreparationDevice: { type: _type } });
    const brew = (_uuid: string, _prep: string, _params: object | undefined) =>
      entry(_uuid, {
        method_of_preparation: _prep,
        flow_profile: `brews/${_uuid}_flow_profile.json`,
        preparationDeviceBrew: { type: 'NONE', params: _params },
      });

    async function open(_brews: unknown[]): Promise<void> {
      database.values.set('PREPARATION', [
        prep('xenia', 'XENIA'),
        prep('sanremo', 'SANREMO_YOU'),
        prep('plain', 'NONE'),
      ]);
      database.values.set('BREWS', _brews);
      await android();
    }

    function exported(): string[] {
      const rows = exportBrewByWeightsSmall.calls.argsFor(0)[0] as {
        BREW: { config: { uuid: string } };
      }[];
      return rows.map((_row) => _row.BREW.config.uuid);
    }

    it('reads the graph under the uuid of the brew, whatever path the brew names', async () => {
      await open([
        {
          ...brew('s1', 'sanremo', { stopAtWeight: 36 }),
          flow_profile: 'brews/another-name.json',
        },
      ]);
      await write(
        'brews/s1_flow_profile.json',
        JSON.stringify({ weight: ['by uuid'] }),
        Directory.Data,
      );
      await write(
        'brews/another-name.json',
        JSON.stringify({ weight: ['by name'] }),
        Directory.Data,
      );

      await page.exportBrewByWeight('sanremo');

      expect(exportBrewByWeightsSmall.calls.argsFor(0)[0][0].FLOW).toEqual({
        weight: ['by uuid'],
      });
    });

    it('takes the Xenia brews that stopped by weight and have a graph', async () => {
      await open([
        brew('x1', 'xenia', { brew_by_weight_active: true }),
        brew('x2', 'xenia', { brew_by_weight_active: false }),
        brew('x3', 'xenia', undefined),
        brew('x4', 'plain', { brew_by_weight_active: true }),
        brew('x5', 'sanremo', { brew_by_weight_active: true }),
        {
          ...brew('x6', 'xenia', { brew_by_weight_active: true }),
          flow_profile: '',
        },
        brew('x7', 'xenia', { brew_by_weight_active: true }),
      ]);
      for (const uuid of ['x1', 'x2', 'x3', 'x4', 'x5', 'x6']) {
        await write(
          `brews/${uuid}_flow_profile.json`,
          JSON.stringify({ weight: [uuid] }),
          Directory.Data,
        );
      }

      await page.exportBrewByWeight('xenia');

      // x7 has no file for its graph.
      expect(exported()).toEqual(['x1']);
      expect(exportBrewByWeightsSmall.calls.argsFor(0)[0][0].FLOW).toEqual({
        weight: ['x1'],
      });
      expect(showLoadingSpinner.calls.allArgs()).toEqual([['WAIT.EXPORT']]);
    });

    it('tells when the brews cannot be exported and hides the spinner', async () => {
      await open([]);
      exportBrewByWeightsSmall.and.rejectWith(new Error('no workbook'));

      await page.exportBrewByWeight('xenia');

      expect(hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(showMessage.calls.allArgs()).toEqual([
        ['ERROR_OCCURED', 'EXCEL_EXPORT', undefined, true],
      ]);
    });

    it('tells when the Excel export fails', async () => {
      await open([]);
      assign({
        uiExcel: { export: () => Promise.reject(new Error('no workbook')) },
      });

      await page.excelExport();

      expect(showMessage.calls.allArgs()).toEqual([
        ['ERROR_OCCURED', 'EXCEL_EXPORT', undefined, true],
      ]);
    });

    it('takes the Sanremo brews with a weight to stop at', async () => {
      await open([
        brew('s1', 'sanremo', { stopAtWeight: 36 }),
        brew('s2', 'sanremo', { stopAtWeight: 0 }),
        brew('s3', 'sanremo', undefined),
        brew('s4', 'xenia', { stopAtWeight: 36 }),
        brew('s5', 'sanremo', { stopAtWeight: 0.1 }),
      ]);
      for (const uuid of ['s1', 's2', 's3', 's4', 's5']) {
        await write(`brews/${uuid}_flow_profile.json`, '{}', Directory.Data);
      }

      await page.exportBrewByWeight('sanremo');

      expect(exported()).toEqual(['s1', 's5']);
    });

    it('takes the 200 newest of more brews, newest first', async () => {
      const brews = Array.from({ length: 201 }, (_, i) => ({
        ...brew(`b${i}`, 'sanremo', { stopAtWeight: 36 }),
        config: { uuid: `b${i}`, unix_timestamp: 1000 + i },
      }));
      await open(brews);
      for (let i = 0; i < 201; i++) {
        await write(`brews/b${i}_flow_profile.json`, '{}', Directory.Data);
      }

      await page.exportBrewByWeight('sanremo');

      expect(exported().length).toBe(200);
      expect(exported()[0]).toBe('b200');
      expect(exported()[199]).toBe('b1');
    });

    it('keeps the order of 200 brews', async () => {
      const brews = Array.from({ length: 200 }, (_, i) =>
        brew(`b${i}`, 'sanremo', { stopAtWeight: 36 }),
      );
      await open(brews);
      for (let i = 0; i < 200; i++) {
        await write(`brews/b${i}_flow_profile.json`, '{}', Directory.Data);
      }

      await page.exportBrewByWeight('sanremo');

      expect(exported().length).toBe(200);
      expect(exported()[0]).toBe('b0');
    });

    it('exports an empty list without brews of the kind', async () => {
      await open([brew('x1', 'xenia', { brew_by_weight_active: true })]);

      await page.exportBrewByWeight('sanremo');

      expect(exportBrewByWeightsSmall.calls.allArgs()).toEqual([[[]]]);
    });
  });
});

describe('DataBackupComponent opening the import sheet', () => {
  const DEVICE: DataSummary = {
    counts: { BREWS: 6, BEANS: 2, PREPARATION: 1, MILL: 1 },
    newest: 2000,
  };

  function componentWith(_options: {
    savesBackup?: boolean;
    tablet?: boolean;
    result?: ImportSheetResult;
  }) {
    const uiAlert = jasmine.createSpyObj('UIAlert', {
      hideLoadingSpinner: Promise.resolve(),
      showMessage: Promise.resolve(),
      showMessageWithDetails: Promise.resolve(),
    });
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () => Promise.resolve({ data: _options.result }),
    };
    const modalCtrl = {
      create: jasmine.createSpy('create').and.resolveTo(modal),
    };
    const backup = {
      savesBackupBeforeImport: () => _options.savesBackup ?? true,
      deviceSummary: () => DEVICE,
      importBackup: jasmine.createSpy('importBackup'),
    };
    const lastBackup = { reload: jasmine.createSpy('reload') };
    const settings = new Settings();
    settings.date_format = 'YYYY-MM-DD';
    // Only what the import of a read file uses; it is not rendered.
    const component = Object.create(DataBackupComponent.prototype) as {
      importReading(
        _reading: unknown,
        _folder: string,
        _name: string,
      ): Promise<void>;
    };
    Object.assign(component, {
      uiAlert,
      backup,
      modalCtrl,
      settings: () => settings,
      tabletLayout: { tablet: () => _options.tablet ?? false },
      uiLog: { log: () => undefined, error: () => undefined },
      translate: { instant: (_key: string) => _key },
      lastBackup,
      imported: { emit: jasmine.createSpy('emit') },
    });
    const run = (_content: unknown = { SETTINGS: [{}], BREWS: [{}, {}] }) =>
      component.importReading(
        { kind: 'backup', content: _content },
        '',
        'Beanconqueror 2.zip',
      );
    return {
      run,
      uiAlert,
      modalCtrl,
      modal,
      importBackup: backup.importBackup,
      reload: lastBackup.reload,
    };
  }

  it('opens the sheet with the file and the device after hiding the spinner, as a sheet on a phone', async () => {
    const { run, uiAlert, modalCtrl, modal } = componentWith({});

    await run();

    expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledBefore(modalCtrl.create);
    const [options] = modalCtrl.create.calls.first().args as [
      {
        component: unknown;
        id: string;
        cssClass: string;
        breakpoints?: number[];
        componentProps: Record<string, unknown>;
      },
    ];
    expect(options.component).toBe(ImportSheetComponent);
    expect(options.id).toBe(IMPORT_SHEET_ID);
    expect(options.cssClass).toBe('bq-sheet');
    expect(options.breakpoints).toEqual([0, 1]);
    expect(options.componentProps).toEqual({
      file: {
        counts: { BREWS: 2, BEANS: 0, PREPARATION: 0, MILL: 0 },
        newest: undefined,
      },
      device: DEVICE,
      fromFolder: false,
      savesBackup: true,
      run: jasmine.any(Function),
      dateFormat: 'YYYY-MM-DD',
    });
    expect(modal.present).toHaveBeenCalledTimes(1);
  });

  it('opens a dialog without breakpoints on a tablet, and says when no backup is written', async () => {
    const { run, modalCtrl } = componentWith({
      tablet: true,
      savesBackup: false,
    });

    await run();

    const [options] = modalCtrl.create.calls.first().args as [
      { breakpoints?: number[]; componentProps: { savesBackup: boolean } },
    ];
    expect(options.breakpoints).toBeUndefined();
    expect(options.componentProps.savesBackup).toBeFalse();
  });

  it('imports nothing and shows no message when the sheet is closed', async () => {
    const { run, uiAlert, importBackup, reload } = componentWith({
      result: undefined,
    });

    await run();

    expect(importBackup).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(uiAlert.showMessage).not.toHaveBeenCalled();
    expect(uiAlert.showMessageWithDetails).not.toHaveBeenCalled();
  });

  it('reads the date of the automatic backup again after an import, which saved the data before it', async () => {
    const { run, reload } = componentWith({
      result: {
        outcome: {
          kind: 'failed',
          messageKey: 'IMPORT_STORED_RELOAD_FAILED',
          cause: new Error('no theme'),
        },
      },
    });

    await run();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows no message of its own after a failed import: the sheet showed it', async () => {
    const { run, uiAlert } = componentWith({
      result: {
        outcome: {
          kind: 'failed',
          messageKey: 'PRE_IMPORT_BACKUP_FAILED',
          cause: new Error('disk full'),
        },
      },
    });

    await run();

    expect(uiAlert.showMessage).not.toHaveBeenCalled();
    expect(uiAlert.showMessageWithDetails).not.toHaveBeenCalled();
  });

  it('refuses a file whose lists are broken before the sheet opens', async () => {
    const { run, uiAlert, modalCtrl } = componentWith({});

    await run({ SETTINGS: [{}], BREWS: 'not a list' });

    expect(modalCtrl.create).not.toHaveBeenCalled();
    expect(uiAlert.showMessageWithDetails).toHaveBeenCalledOnceWith(
      'INVALID_FILE_DATA',
      'BREWS is no list',
    );
  });
});
