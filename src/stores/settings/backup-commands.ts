import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { resolveForStat } from '../../classes/changeTracking/attachmentRefs';
import { ImportNotRolledBackError } from '../../classes/importNotRolledBackError';
import { StorageClass } from '../../classes/storageClass';
import { AndroidNativeCalls } from '../../native/android-native-calls-plugin';
import {
  CopyFolderFilesOptions,
  FolderCopier,
  FolderFileResult,
} from '../../native/folder-import';
import { PickedFolder } from '../../native/picked-folder-plugin';
import {
  AttachmentExportService,
  ExportFolder,
  ExportProgress,
} from '../../services/attachmentManifest/attachment-export.service';
import {
  BackupAttachment,
  backupAttachments,
} from '../../services/attachmentManifest/backup-attachment-rules';
import { UNFINISHED_EXPORT_MARKER } from '../../services/attachmentManifest/folder-export-plan';
import {
  backupFormatProblem,
  splitExportPartProblem,
} from '../../services/backup-format-rules';
import { BrewReferencesService } from '../../services/brewReferences/brew-references.service';
import { ExcelImportIssue } from '../../services/excel-import-rules';
import {
  PreImportBackupError,
  PreImportBackupService,
} from '../../services/preImportBackup/pre-import-backup.service';
import { UIAccessoryStorage } from '../../services/uiAccessoryStorage';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIExcel } from '../../services/uiExcel';
import {
  importFailureCause,
  UIExportImportHelper,
} from '../../services/uiExportImportHelper';
import {
  CreateTempCacheDirectoryResult,
  UIFileHelper,
} from '../../services/uiFileHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../services/uiGreenBeanStorage';
import { UILog } from '../../services/uiLog';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIUpdate } from '../../services/uiUpdate';
import { UiVersionStorage } from '../../services/uiVersionStorage';
import { UIVesselStorage } from '../../services/uiVesselStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { flatBrewOrderStored } from '../brews/brew-field-order-rules';
import { FlowFiles } from '../brews/flow-files';
import { StoreHub } from '../core/store-hub';
import { SanremoProfileStorage } from '../sanremo/sanremo-profile-storage';
import {
  BackupContent,
  BackupReading,
  backupToImport,
  BrewByWeightMachine,
  brewsStoppedByWeight,
  refused,
  zipRefusal,
} from './backup-rules';
import {
  folderImportItems,
  ImportProgress,
  StagedFiles,
  stageFolderFiles,
  zipItem,
} from './folder-import-rules';
import { DataSummary, summarize } from './import-sheet-rules';
import { SettingsCommands } from './settings-commands';
import { SettingsStore } from './settings.store';

/** The backup the app writes after every change (UIExportImportHelper). */
const INTERNAL_BACKUP_FILE = 'Beanconqueror.zip';

/**
 * A photo or flow profile of an imported entry that is neither in the
 * backup nor in the app. `name` is the name of the entry, when it has one.
 */
export interface MissingFile {
  readonly collection: string;
  readonly name: string | undefined;
  readonly unixTimestamp: number;
  readonly path: string;
}

/** A stored entry as read raw: old data may lack its config. */
interface StoredAttachmentOwner {
  readonly name?: unknown;
  readonly config?: { readonly unix_timestamp?: number };
}

/**
 * How an import ended. `missingFiles` are the photos and graphs of the
 * backup that are missing in the app; `finished` is false when the data is
 * stored but the brews were not pointed at the standard mill or the settings
 * not repaired. `messageKey` says what became of the data, `cause` is the
 * error.
 */
export type ImportOutcome =
  | {
      readonly kind: 'imported';
      readonly missingFiles: readonly MissingFile[];
      readonly finished: boolean;
      /** Photos and graphs of a folder the app had unchanged. */
      readonly skipped: number;
    }
  | {
      readonly kind: 'failed';
      readonly messageKey: string;
      readonly cause: unknown;
    };

/**
 * Imports the zip of a folder like a chosen file; `copier` copies the
 * photos and graphs out of the folder.
 */
export type FolderImportFrom = (
  fileUri: string,
  folder: string,
  fileName: string,
  copier: FolderCopier,
) => Promise<void>;

/** What a folder import copied into the cache before the data was replaced. */
interface FolderStaging extends StagedFiles {
  readonly copier: FolderCopier;
  /** Every target handed to the copier. */
  readonly tried: ReadonlySet<string>;
}

/** How an export into a picked folder ended, when not by an error. */
export type FolderExport =
  | { readonly kind: 'exported'; readonly filesNotCopied: number }
  | { readonly kind: 'fileExists'; readonly fileName: string }
  | {
      readonly kind: 'markerLeft';
      readonly fileName: string;
      readonly filesNotCopied: number;
    };

/**
 * The file and storage work of the data section of the settings: reading a
 * backup, replacing all data with it, writing an export. Before the data is
 * replaced, `UIExportImportHelper.importBackup` saves the current data.
 * Asking, the spinner, messages and tracking stay with the caller.
 */
@Service()
export class BackupCommands {
  /** The zip a folder import reads, beside its photos and graphs. */
  public static readonly FOLDER_IMPORT_FILE = 'Beanconqueror.zip';

  private readonly platform = inject(Platform);
  // Fields, because the plugin proxies cannot be spied on and unit tests
  // replace them here.
  private readonly androidNativeCalls = AndroidNativeCalls;
  private readonly pickedFolder = PickedFolder;
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBaristamodeBrewStorage = inject(UIBaristamodeBrewStorage);
  private readonly sanremoProfileStorage = inject(SanremoProfileStorage);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiVesselStorage = inject(UIVesselStorage);
  private readonly uiAccessoryStorage = inject(UIAccessoryStorage);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiUpdate = inject(UIUpdate);
  private readonly uiLog = inject(UILog);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly preImportBackup = inject(PreImportBackupService);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly uiExcel = inject(UIExcel);
  private readonly brewReferences = inject(BrewReferencesService);
  private readonly storeHub = inject(StoreHub);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);

  /**
   * Adds the roasted or green beans of an Excel file (`UIExcel`, which tells
   * the user what was imported and what not).
   */
  public importBeansFromExcel(
    bytes: ArrayBuffer,
    kind: 'roasted' | 'green',
  ): Promise<ExcelImportIssue[]> {
    return kind === 'roasted'
      ? this.uiExcel.importBeansByExcel(bytes)
      : this.uiExcel.importGreenBeansByExcel(bytes);
  }

  /** Whether an import saves the current data first; not in the browser. */
  public savesBackupBeforeImport(): boolean {
    return this.uiExportImportHelper.savesBackupBeforeImport();
  }

  /**
   * Saves all data into a backup file before the order of the brew fields is
   * stored as one list for the first time on this installation; false when
   * that failed. Later lists need none, so sorting a 30,000-brew installation
   * waits for a full export once. `during` runs only the writing, to show
   * that it takes its time.
   */
  public backupBeforeFirstFlatBrewOrder(
    during: (write: () => Promise<boolean>) => Promise<boolean> = (write) =>
      write(),
  ): Promise<boolean> {
    const stored = [
      this.uiSettingsStorage.getSettings().brew_order,
      ...this.uiPreparationStorage
        .getAllEntries()
        .map((preparation) => preparation.brew_order),
    ];
    return flatBrewOrderStored(stored)
      ? Promise.resolve(true)
      : during(() => this.uiExportImportHelper.writeBackupBeforeChange());
  }

  /** What the device holds, compared with a file before an import. */
  public deviceSummary(): DataSummary {
    return summarize({
      BREWS: this.uiBrewStorage.getRawEntries(),
      BEANS: this.uiBeanStorage.getRawEntries(),
      PREPARATION: this.uiPreparationStorage.getRawEntries(),
      MILL: this.uiMillStorage.getRawEntries(),
    });
  }

  /**
   * When the internal backup, which the app writes after every change, was
   * written last; undefined when there is none, as in the browser.
   */
  public async lastAutomaticBackup(): Promise<number | undefined> {
    return (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_FILE))
      ?.mtime;
  }

  /**
   * Whether a backup to restore lies on this device: the internal one, one
   * written before an import or an automatic one, as the list of "Restore
   * automatic backup" shows them. Automatic backups that cannot be listed
   * count as none there as well (the file helper logs why). Never rejects.
   */
  public async hasBackupToRestore(): Promise<boolean> {
    return (
      (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_FILE)) !==
        undefined ||
      (await this.preImportBackup.list()).length > 0 ||
      (
        await this.uiFileHelper
          .listAutomaticBackupFiles()
          .catch((): unknown[] => [])
      ).length > 0
    );
  }

  /**
   * The folder whose photos and graphs an import of the file copies into
   * the app. On Android always the export folder, wherever the file is,
   * until the zip holds them (a folder import takes the picked one).
   */
  public async importFolderOf(fileUri: string): Promise<string> {
    if (!this.platform.is('android')) {
      return fileUri.substring(0, fileUri.lastIndexOf('/'));
    }
    const { uri } = await Filesystem.getUri({
      path: 'Download/Beanconqueror_export/',
      directory: Directory.External,
    });
    return uri;
  }

  /**
   * A zip of an export, or a Beanconqueror.json as older versions exported
   * it. Rejects when the file cannot be read.
   */
  public async readFile(
    mode: 'zip' | 'json',
    fileUri: string,
  ): Promise<BackupReading> {
    if (mode === 'zip') {
      return this.readZip(
        await this.uiFileHelper.readFileAsUint8Array(fileUri),
      );
    }
    const content: unknown = await this.uiFileHelper.readJSONFile(fileUri);
    const partProblem = splitExportPartProblem(content);
    if (partProblem !== null) {
      return refused('IMPORT_ONLY_PART_OF_BACKUP', partProblem);
    }
    return this.prepare(content);
  }

  /** Rejects when the zip cannot be read. */
  public async readZip(
    bytes: Uint8Array | ArrayBuffer,
  ): Promise<BackupReading> {
    let content: unknown;
    try {
      content =
        await this.uiExportImportHelper.getJSONFromZIPArrayBufferContent(
          bytes as Uint8Array<ArrayBuffer>,
        );
    } catch (error) {
      const refusal = zipRefusal(error);
      if (refusal === undefined) {
        throw error;
      }
      return refusal;
    }
    return this.prepare(content);
  }

  /** The content of a file as it is imported (`backupToImport`). */
  public prepare(content: unknown): BackupReading {
    const formatProblem = backupFormatProblem(content);
    if (formatProblem !== null) {
      return refused('IMPORT_NOT_A_BACKUP', formatProblem);
    }
    try {
      return {
        kind: 'backup',
        content: backupToImport(
          content as BackupContent,
          this.allStorages().map((storage) => storage.getDBPath()),
          this.settingsStore.settings(),
        ),
      };
    } catch (error) {
      return refused(
        'INVALID_FILE_DATA',
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  /**
   * Replaces all data with `content`, after the current data was saved
   * (`UIExportImportHelper.importBackup`), and reads every collection anew.
   * The photos and graphs of the backup are copied from `folder`, imported
   * brews get the standard grinder and the imported settings are repaired
   * (`repairImportedSettings`). `fileName` is the name of the chosen file,
   * which the note about the import keeps. With a `copier` of a folder import, the photos
   * and graphs that changed are copied into `folder` before anything is
   * replaced, and the import ends without a change when one cannot be read.
   * `onProgress` tells how far it is. Never rejects.
   */
  public async importBackup(
    content: BackupContent,
    folder: string,
    fileName: string,
    {
      copier,
      onProgress = () => undefined,
    }: {
      copier?: FolderCopier;
      onProgress?: (_progress: ImportProgress) => void;
    } = {},
  ): Promise<ImportOutcome> {
    // A failure after the data was stored must not say that no data was
    // changed, or the file may be imported again.
    let stored = false;
    try {
      let staging: FolderStaging | undefined;
      if (copier) {
        const items = folderImportItems(
          this.attachmentStorages().flatMap((storage) => {
            const collection = storage.getDBPath();
            const entries = content[collection];
            return Array.isArray(entries)
              ? entries.flatMap((entry) => backupAttachments(collection, entry))
              : [];
          }),
        );
        const staged = await stageFolderFiles(items, copier, (done, skipped) =>
          onProgress({ phase: 'load', done, total: items.length, skipped }),
        );
        if ('failed' in staged) {
          const cause = new Error(`Not read from the folder: ${staged.failed}`);
          this.uiLog.error('Import - file of the folder not read', cause);
          return failed('FULL_IMPORT_FROM_DIRECTORY_NOT_READ', cause);
        }
        staging = {
          ...staged,
          copier,
          tried: new Set(items.map(({ target }) => target)),
        };
      }
      const skipped = staging?.unchanged.size ?? 0;
      onProgress({ phase: 'backup', done: 0, total: 0, skipped });
      const imported = await this.storeHub.reload(async () => {
        const result = await this.uiExportImportHelper.importBackup(
          content,
          'import',
          fileName,
          false,
          () => onProgress({ phase: 'save', done: 0, total: 0, skipped }),
        );
        if (result.BACKUP === false) {
          stored = true;
          await this.reinitializeStorages();
        }
        return result;
      });
      if (imported.BACKUP !== false) {
        return failed('IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED', imported.cause);
      }
      const missingFiles = await this.importFiles(
        folder,
        staging,
        (done, total) => onProgress({ phase: 'apply', done, total, skipped }),
      );
      const millAdded = await this.brewReferences.addStandardMill();
      if (!millAdded) {
        this.uiLog.error('Import - brews not pointed at the standard mill');
      }
      const repaired = await this.settingsCommands.repairAfterImport();
      if (!repaired) {
        this.uiLog.error('Import - imported settings not repaired');
      }
      return {
        kind: 'imported',
        missingFiles,
        finished: millAdded && repaired,
        skipped,
      };
    } catch (error) {
      this.uiLog.error('Error during import', error);
      let messageKey = 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED';
      if (stored) {
        messageKey = 'IMPORT_STORED_RELOAD_FAILED';
      } else if (error instanceof PreImportBackupError) {
        messageKey = 'PRE_IMPORT_BACKUP_FAILED';
      } else if (error instanceof ImportNotRolledBackError) {
        messageKey = error.messageKey;
      }
      return failed(messageKey, importFailureCause(error));
    }
  }

  /** The folder import of Android, as importThrough() runs it. */
  public async importFromFolder(
    safTreeUri: string,
    importFrom: FolderImportFrom,
  ): Promise<boolean> {
    return this.importThrough(
      (options) =>
        this.androidNativeCalls.copySafFiles({ safTreeUri, ...options }),
      importFrom,
    );
  }

  /**
   * The folder import of iOS from the folder of the Files app the bookmark
   * names, iCloud Drive too, as importThrough() runs it. The folder stays
   * open until the import is finished. Rejects when it cannot be opened.
   */
  public async importFromPickedFolder(
    bookmark: string,
    importFrom: FolderImportFrom,
  ): Promise<boolean> {
    await this.pickedFolder.startAccess({ bookmark });
    try {
      return await this.importThrough(
        (options) => this.pickedFolder.copyFiles(options),
        importFrom,
      );
    } finally {
      await this.stopFolderAccess();
    }
  }

  /**
   * Copies only the zip of the picked folder into a cache folder, so that
   * the import asks after seconds, and runs `importFrom` with it and a
   * copier for the photos and graphs. The cache folder is removed
   * afterwards. False when the folder holds no FOLDER_IMPORT_FILE; rejects
   * with the code FOLDER_NOT_READ when it cannot be read.
   */
  private async importThrough(
    copy: (
      _options: CopyFolderFilesOptions,
    ) => Promise<{ results: FolderFileResult[] }>,
    importFrom: FolderImportFrom,
  ): Promise<boolean> {
    const fileName = BackupCommands.FOLDER_IMPORT_FILE;
    const { uri: existing } = await Filesystem.getUri({
      path: '',
      directory: this.uiFileHelper.getDataDirectory(),
    });
    return this.inCacheFolder('import', async (cacheDir) => {
      const copier: FolderCopier = async (items) =>
        (await copy({ to: cacheDir.uri, existing, items })).results;
      const [zip] = await copier([zipItem(fileName)]);
      if (zip === 'absent') {
        return false;
      }
      if (zip !== 'copied') {
        throw Object.assign(new Error(`${fileName} could not be read`), {
          code: 'FOLDER_NOT_READ',
        });
      }
      await importFrom(
        `${cacheDir.uri}/${fileName}`,
        cacheDir.uri,
        fileName,
        copier,
      );
      return true;
    });
  }

  /**
   * Writes the export into `folder`: the zip with every photo and graph
   * beside it, or only the zip when `withFiles` is false, as for the export
   * iOS shares: there the files of the app are in the documents folder.
   * Resolves how many photos and graphs could not be copied.
   */
  public async writeExport(
    folder: ExportFolder,
    onProgress?: ExportProgress,
    withFiles = this.isAndroid(),
  ): Promise<number> {
    if (!withFiles) {
      await this.uiFileHelper.exportFile(
        { fileName: AttachmentExportService.ZIP_NAME, ...folder },
        await this.uiExportImportHelper.buildExportZIP(),
        false,
      );
      return 0;
    }
    return (await this.uiExportImportHelper.writeFullExport(folder, onProgress))
      .missing;
  }

  /** Offers the zip of an export to share; rejects when that is cancelled. */
  public async shareExport(folder: ExportFolder): Promise<void> {
    if (!this.platform.is('capacitor')) {
      // The browser has downloaded it.
      return;
    }
    const { uri } = await Filesystem.getUri({
      path: `${folder.path}/${AttachmentExportService.ZIP_NAME}`,
      directory: folder.directory,
    });
    await Share.share({ url: uri });
  }

  /**
   * Exports into the picked folder on Android, but not over a complete
   * export there. Rejects when writing failed.
   */
  public async exportToFolder(
    safTreeUri: string,
    onProgress?: ExportProgress,
  ): Promise<FolderExport> {
    const fileName = AttachmentExportService.ZIP_NAME;
    const [{ exists }, { exists: unfinished }] = await Promise.all(
      [fileName, UNFINISHED_EXPORT_MARKER].map((name) =>
        this.androidNativeCalls.fileExistsSaf({
          safTreeUri,
          pathComponents: [name],
        }),
      ),
    );
    if (exists && !unfinished) {
      return { kind: 'fileExists', fileName };
    }
    let filesNotCopied = 0;
    try {
      // The export common to Android and iOS writes into a file folder,
      // which the app moves into the picked one.
      await this.inCacheFolder('safExport', async (cacheDir) => {
        filesNotCopied = await this.writeExport(
          { path: cacheDir.path, directory: cacheDir.directory },
          onProgress,
        );
        await this.androidNativeCalls.moveFileDirectoryToSafDirectory({
          fromDirectoryUri: cacheDir.uri,
          toSafTreeUri: safTreeUri,
        });
      });
    } catch (error) {
      const { code, data } = (error ?? {}) as {
        code?: string;
        data?: { fileName?: string };
      };
      if (code === 'FILE_EXISTS' && data?.fileName) {
        return { kind: 'fileExists', fileName: data.fileName };
      }
      if (code === 'MARKER_LEFT' && data?.fileName) {
        return { kind: 'markerLeft', fileName: data.fileName, filesNotCopied };
      }
      throw error;
    }
    return { kind: 'exported', filesNotCopied };
  }

  /**
   * The full export into the folder of the Files app the bookmark names,
   * iCloud Drive too, but not over a file of the user there. Rejects when
   * the folder cannot be opened or writing failed.
   */
  public async exportToPickedFolder(
    bookmark: string,
    onProgress?: ExportProgress,
  ): Promise<FolderExport> {
    const { path: folder } = await this.pickedFolder.startAccess({ bookmark });
    try {
      return await this.inCacheFolder('export', async (cacheDir) => {
        const filesNotCopied = await this.writeExport(
          { path: cacheDir.path, directory: cacheDir.directory },
          onProgress,
          true,
        );
        const { conflict, markerLeft } =
          await this.uiExportImportHelper.moveToPickedFolder(
            cacheDir.uri,
            folder,
          );
        if (conflict) {
          return { kind: 'fileExists', fileName: conflict };
        }
        if (markerLeft) {
          return {
            kind: 'markerLeft',
            fileName: UNFINISHED_EXPORT_MARKER,
            filesNotCopied,
          };
        }
        return { kind: 'exported', filesNotCopied };
      });
    } finally {
      await this.stopFolderAccess();
    }
  }

  private async stopFolderAccess(): Promise<void> {
    await this.pickedFolder.stopAccess().catch((error: unknown) => {
      this.uiLog.error('Could not stop the access to the folder', error);
    });
  }

  /**
   * The brews of the machine that stopped by weight
   * (`brewsStoppedByWeight`), with their graphs; one whose graph cannot be
   * read is left out.
   */
  public async brewsByWeight(
    machine: BrewByWeightMachine,
  ): Promise<{ BREW: Brew; FLOW: BrewFlow }[]> {
    const rows: { BREW: Brew; FLOW: BrewFlow }[] = [];
    for (const brew of brewsStoppedByWeight(
      machine,
      this.uiPreparationStorage.getAllEntries(),
      this.uiBrewStorage.getAllEntries(),
    )) {
      try {
        const flow = await this.flowFiles.read(
          `brews/${brew.config.uuid}_flow_profile.json`,
        );
        if (flow) {
          rows.push({ BREW: brew, FLOW: flow });
        }
      } catch {
        // Without its graph the brew has nothing to export.
      }
    }
    return rows;
  }

  private isAndroid(): boolean {
    return this.platform.is('capacitor') && this.platform.is('android');
  }

  /** Runs `work` in a new cache folder, which is removed afterwards. */
  private async inCacheFolder<T>(
    name: string,
    work: (cacheDir: CreateTempCacheDirectoryResult) => Promise<T>,
  ): Promise<T> {
    await this.uiFileHelper.removeStaleTempDirs();
    const cacheDir = await this.uiFileHelper.createTempCacheDirectory(name);
    try {
      return await work(cacheDir);
    } finally {
      try {
        await Filesystem.rmdir({
          path: cacheDir.path,
          directory: cacheDir.directory,
          recursive: true,
        });
      } catch (error) {
        this.uiLog.error('Could not delete cache dir', cacheDir.path, error);
      }
    }
  }

  /**
   * Copies the photos and flow profiles of the imported entries from the
   * folder of the backup into the app, each to where its entry names it, or
   * moves those a folder import copied into `folder` already. On iOS the
   * photos are in the folder of the app, which the user can fill in the
   * Files app. Resolves every file that is neither in the backup nor in the
   * app, with the entry it belongs to; nothing in the browser.
   */
  private async importFiles(
    folder: string,
    staging?: FolderStaging,
    onProgress: (_done: number, _total: number) => void = () => undefined,
  ): Promise<MissingFile[]> {
    if (!this.platform.is('capacitor')) {
      return [];
    }
    const files: {
      collection: string;
      entry: StoredAttachmentOwner;
      file: BackupAttachment;
    }[] = [];
    for (const storage of this.attachmentStorages()) {
      const collection = storage.getDBPath();
      // Raw entries avoid hydrating every legacy class instance into memory
      // right after a large import.
      const entries =
        storage.getRawEntries() as readonly StoredAttachmentOwner[];
      for (const entry of entries) {
        for (const file of backupAttachments(collection, entry)) {
          files.push({ collection, entry, file });
        }
      }
    }
    if (staging) {
      // The updates of the data can name files the backup did not, as for
      // a photo of a bean of the first versions.
      const rest = folderImportItems(
        files
          .map(({ file }) => file)
          .filter(({ target }) => !staging.tried.has(target)),
      );
      if (rest.length > 0) {
        await stageFolderFiles(rest, staging.copier, () => undefined);
      }
    }
    const missing: MissingFile[] = [];
    onProgress(0, files.length);
    for (const [index, { collection, entry, file }] of files.entries()) {
      if (!(await this.importFile(file, folder, staging))) {
        missing.push({
          collection,
          name:
            typeof entry.name === 'string' && entry.name !== ''
              ? entry.name
              : undefined,
          unixTimestamp: entry.config?.unix_timestamp,
          path: file.path,
        });
      }
      onProgress(index + 1, files.length);
    }
    return missing;
  }

  /**
   * Every collection a backup holds, in the order they are read again after
   * an import. One missing here would keep its data from before an import.
   */
  private allStorages(): StorageClass[] {
    return [
      this.uiBeanStorage,
      this.uiPreparationStorage,
      this.uiSettingsStorage,
      this.uiBrewStorage,
      this.uiMillStorage,
      this.uiVersionStorage,
      this.uiGreenBeanStorage,
      this.uiRoastingMachineStorage,
      this.uiWaterStorage,
      this.uiVesselStorage,
      this.uiAccessoryStorage,
      this.uiGraphStorage,
      this.uiBaristamodeBrewStorage,
      this.sanremoProfileStorage,
    ];
  }

  /** The storages whose entries have photos or graphs. */
  private attachmentStorages() {
    return [
      this.uiBeanStorage,
      this.uiBrewStorage,
      this.uiPreparationStorage,
      this.uiMillStorage,
      this.uiGreenBeanStorage,
      this.uiRoastingMachineStorage,
      this.uiWaterStorage,
      this.uiAccessoryStorage,
      this.uiGraphStorage,
      this.uiBaristamodeBrewStorage,
    ];
  }

  /**
   * True when the file is in the app afterwards: copied from the first place
   * of the backup that holds it, or, as after an automatic backup, which is
   * only the zip, still there from before. A file a folder import found
   * unchanged stays, one it copied into `folder` is moved: the app never
   * keeps a file written in part. Never rejects, so the other files are
   * still copied.
   */
  private async importFile(
    file: BackupAttachment,
    folder: string,
    staging?: FolderStaging,
  ): Promise<boolean> {
    const dataDirectory = this.uiFileHelper.getDataDirectory();
    try {
      if (staging?.unchanged.has(file.target)) {
        return true;
      }
      if (staging?.staged.has(file.target)) {
        await this.uiFileHelper.makeParentDirsInternal(file.target);
        await Filesystem.rename({
          from: `${folder}/${file.target}`,
          to: file.target,
          toDirectory: dataDirectory,
        });
        // Another entry may name the same file, which is in the app now.
        staging.staged.delete(file.target);
        staging.unchanged.add(file.target);
        return true;
      }
      for (const candidate of file.candidates) {
        const fileToImport = `${folder}/${candidate}`;
        if (!(await this.uiFileHelper.fileExists({ path: fileToImport }))) {
          continue;
        }
        this.uiLog.info(
          'Importing to internal path',
          file.target,
          'from',
          fileToImport,
        );
        await this.uiFileHelper.makeParentDirsInternal(file.target);
        await Filesystem.copy({
          from: fileToImport,
          to: file.target,
          toDirectory: dataDirectory,
        });
        return true;
      }
      const { paths, absolute } = resolveForStat(
        file.path,
        this.platform.is('capacitor') && this.platform.is('ios'),
      );
      for (const path of paths) {
        if (
          await this.uiFileHelper.fileExists({
            path,
            directory: absolute ? undefined : dataDirectory,
          })
        ) {
          this.uiLog.info(
            'File to import with internal path',
            file.target,
            'is not in the backup, the app still has it',
          );
          return true;
        }
      }
      this.uiLog.error(
        'File to import with internal path',
        file.target,
        'does not exist at',
        `${folder}/${file.candidates[0] ?? file.target}`,
        '; Skipping import.',
      );
    } catch (error) {
      this.uiLog.error(
        'Import file error for file',
        file.target,
        'in path',
        folder,
        '; Error:',
        error,
      );
    }
    return false;
  }

  /**
   * Reads every collection again after the stored data was replaced, also
   * after one that could not be read: one left with the entries from before
   * would store them over the new ones with its next write. Rejects when one
   * could not be read.
   */
  private async reinitializeStorages(): Promise<void> {
    const storages = this.allStorages();
    const notRead: string[] = [];
    for (const storage of storages) {
      await storage
        .reinitializeStorage()
        .catch(() => notRead.push(storage.getDBPath()));
    }
    if (notRead.length > 0) {
      throw new Error(
        `Settings - Import - not read again: ${notRead.join(', ')}`,
      );
    }
    this.uiExportImportHelper.allCollectionsRead();
    // Settings and version create a new object at start, so every
    // collection has to be ready before the updates of the data run.
    await Promise.all(storages.map((storage) => storage.storageReady()));
    await this.uiUpdate.checkUpdate(true);
  }
}

function failed(messageKey: string, cause: unknown): ImportOutcome {
  return { kind: 'failed', messageKey, cause };
}
