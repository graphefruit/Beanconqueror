import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { resolveForStat } from '../../classes/changeTracking/attachmentRefs';
import { AndroidNativeCalls } from '../../native/android-native-calls-plugin';
import { PickedFolder } from '../../native/picked-folder-plugin';
import {
  AttachmentExportService,
  ExportFolder,
} from '../../services/attachmentManifest/attachment-export.service';
import {
  BackupAttachment,
  backupAttachments,
} from '../../services/attachmentManifest/backup-attachment-rules';
import { UNFINISHED_EXPORT_MARKER } from '../../services/attachmentManifest/folder-export-plan';
import {
  backupFormatProblem,
  NotABackupError,
  splitExportPartProblem,
} from '../../services/backup-format-rules';
import { BrewReferencesService } from '../../services/brewReferences/brew-references.service';
import { PreImportBackupError } from '../../services/preImportBackup/pre-import-backup.service';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import {
  importFailureCause,
  ImportNotRolledBackError,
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
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { StoreHub } from '../core/store-hub';
import {
  BackupContent,
  backupToImport,
  BrewByWeightMachine,
  brewsStoppedByWeight,
} from './backup-rules';
import { SettingsCommands } from './settings-commands';
import { SettingsStore } from './settings.store';

/** A chosen file read for an import, or why it is not imported. */
export type BackupReading =
  | { readonly kind: 'backup'; readonly content: BackupContent }
  | {
      readonly kind: 'refused';
      readonly messageKey:
        | 'IMPORT_NOT_A_BACKUP'
        | 'IMPORT_ONLY_PART_OF_BACKUP'
        | 'INVALID_FILE_DATA';
      readonly problem: string | Error;
    };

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
    }
  | {
      readonly kind: 'failed';
      readonly messageKey: string;
      readonly cause: unknown;
    };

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
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiUpdate = inject(UIUpdate);
  private readonly uiLog = inject(UILog);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly brewReferences = inject(BrewReferencesService);
  private readonly storeHub = inject(StoreHub);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);

  /** Whether an import saves the current data first; not in the browser. */
  public savesBackupBeforeImport(): boolean {
    return this.uiExportImportHelper.savesBackupBeforeImport();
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
      if (error instanceof NotABackupError) {
        return refused('IMPORT_NOT_A_BACKUP', error.message);
      }
      throw error;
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
          [
            this.uiPreparationStorage,
            this.uiBeanStorage,
            this.uiBrewStorage,
            this.uiSettingsStorage,
            this.uiRoastingMachineStorage,
            this.uiGreenBeanStorage,
            this.uiWaterStorage,
            this.uiVersionStorage,
            this.uiGraphStorage,
          ].map((storage) => storage.getDBPath()),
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
   * which the note about the import keeps. `afterReload` runs once the data
   * was read anew, before the files are copied: reading the data hides the
   * loading spinner (`UIUpdate.checkUpdate`), which must block the app until
   * the import is finished. Never rejects.
   */
  public async importBackup(
    content: BackupContent,
    folder: string,
    fileName: string,
    afterReload: () => Promise<void>,
  ): Promise<ImportOutcome> {
    // A failure after the data was stored must not say that no data was
    // changed, or the file may be imported again.
    let stored = false;
    try {
      const imported = await this.storeHub.reload(async () => {
        const result = await this.uiExportImportHelper.importBackup(
          content,
          'import',
          fileName,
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
      await afterReload();
      const missingFiles = await this.importFiles(folder);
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

  /**
   * Copies the picked folder into the cache and runs `importFrom` with the
   * zip of the copy, which is removed afterwards. False, without copying,
   * when the folder holds no FOLDER_IMPORT_FILE.
   */
  public async importFromFolder(
    safTreeUri: string,
    importFrom: (
      fileUri: string,
      folder: string,
      fileName: string,
    ) => Promise<void>,
  ): Promise<boolean> {
    const fileName = BackupCommands.FOLDER_IMPORT_FILE;
    const { exists } = await this.androidNativeCalls.fileExistsSaf({
      safTreeUri,
      pathComponents: [fileName],
    });
    if (!exists) {
      return false;
    }
    // The import common to Android and iOS reads from a file folder.
    await this.inCacheFolder('safImport', async (cacheDir) => {
      await this.androidNativeCalls.copySafDirectoryToFileDirectory({
        fromSafTreeUri: safTreeUri,
        toDirectoryUri: cacheDir.uri,
      });
      await importFrom(`${cacheDir.uri}/${fileName}`, cacheDir.uri, fileName);
    });
    return true;
  }

  /**
   * The folder import of iOS: copies the folder of the Files app the bookmark
   * names into the cache, files on iCloud Drive downloaded first, and runs
   * `importFrom` as importFromFolder() does. False when the folder holds no
   * FOLDER_IMPORT_FILE. Rejects when the folder cannot be opened or read.
   */
  public async importFromPickedFolder(
    bookmark: string,
    importFrom: (
      fileUri: string,
      folder: string,
      fileName: string,
    ) => Promise<void>,
  ): Promise<boolean> {
    const fileName = BackupCommands.FOLDER_IMPORT_FILE;
    return this.inCacheFolder('import', async (cacheDir) => {
      await this.pickedFolder.startAccess({ bookmark });
      let found: boolean;
      try {
        ({ found } = await this.pickedFolder.copyFolder({
          to: cacheDir.uri,
          required: fileName,
        }));
      } finally {
        await this.stopFolderAccess();
      }
      if (found) {
        await importFrom(`${cacheDir.uri}/${fileName}`, cacheDir.uri, fileName);
      }
      return found;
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
    return (await this.uiExportImportHelper.writeFullExport(folder)).missing;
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
  public async exportToFolder(safTreeUri: string): Promise<FolderExport> {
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
        filesNotCopied = await this.writeExport({
          path: cacheDir.path,
          directory: cacheDir.directory,
        });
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
  public async exportToPickedFolder(bookmark: string): Promise<FolderExport> {
    const { path: folder } = await this.pickedFolder.startAccess({ bookmark });
    try {
      return await this.inCacheFolder('export', async (cacheDir) => {
        const filesNotCopied = await this.writeExport(
          { path: cacheDir.path, directory: cacheDir.directory },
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
        const flow = (await this.uiFileHelper.readInternalJSONFile(
          `brews/${brew.config.uuid}_flow_profile.json`,
        )) as BrewFlow;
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
   * folder of the backup into the app, each to where its entry names it. On
   * iOS the photos are in the folder of the app, which the user can fill in
   * the Files app. Resolves every file that is neither in the backup nor in
   * the app, with the entry it belongs to; nothing in the browser.
   */
  private async importFiles(folder: string): Promise<MissingFile[]> {
    if (!this.platform.is('capacitor')) {
      return [];
    }
    const missing: MissingFile[] = [];
    for (const storage of [
      this.uiBeanStorage,
      this.uiBrewStorage,
      this.uiPreparationStorage,
      this.uiMillStorage,
      this.uiGreenBeanStorage,
      this.uiRoastingMachineStorage,
      this.uiWaterStorage,
      this.uiGraphStorage,
      this.uiBaristamodeBrewStorage,
    ]) {
      const collection = storage.getDBPath();
      const entries: { name?: unknown; config: { unix_timestamp: number } }[] =
        storage.getAllEntries();
      for (const entry of entries) {
        for (const file of backupAttachments(collection, entry)) {
          if (!(await this.importFile(file, folder))) {
            missing.push({
              collection,
              name:
                typeof entry.name === 'string' && entry.name !== ''
                  ? entry.name
                  : undefined,
              unixTimestamp: entry.config.unix_timestamp,
              path: file.path,
            });
          }
        }
      }
    }
    return missing;
  }

  /**
   * True when the file is in the app afterwards: copied from the first place
   * of the backup that holds it, or, as after an automatic backup, which is
   * only the zip, still there from before. Never rejects, so the other files
   * are still copied.
   */
  private async importFile(
    file: BackupAttachment,
    folder: string,
  ): Promise<boolean> {
    const dataDirectory = this.uiFileHelper.getDataDirectory();
    try {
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
    const storages = [
      this.uiBeanStorage,
      this.uiPreparationStorage,
      this.uiSettingsStorage,
      this.uiBrewStorage,
      this.uiMillStorage,
      this.uiVersionStorage,
      this.uiGreenBeanStorage,
      this.uiRoastingMachineStorage,
      this.uiWaterStorage,
      this.uiGraphStorage,
      this.uiBaristamodeBrewStorage,
    ];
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

function refused(
  messageKey: Extract<BackupReading, { kind: 'refused' }>['messageKey'],
  problem: string | Error,
): BackupReading {
  return { kind: 'refused', messageKey, problem };
}

function failed(messageKey: string, cause: unknown): ImportOutcome {
  return { kind: 'failed', messageKey, cause };
}
