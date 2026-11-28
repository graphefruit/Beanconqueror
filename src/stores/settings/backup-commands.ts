import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Graph } from '../../classes/graph/graph';
import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { AndroidNativeCalls } from '../../native/android-native-calls-plugin';
import {
  AttachmentExportService,
  ExportFolder,
} from '../../services/attachmentManifest/attachment-export.service';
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
 * How an import ended. `filesNotCopied` counts the photos and graphs of the
 * backup that are missing in the app; `finished` is false when the data is
 * stored but the brews were not pointed at the standard mill or the settings
 * not repaired. `messageKey` says what became of the data, `cause` is the
 * error.
 */
export type ImportOutcome =
  | {
      readonly kind: 'imported';
      readonly filesNotCopied: number;
      readonly finished: boolean;
    }
  | {
      readonly kind: 'failed';
      readonly messageKey: string;
      readonly cause: unknown;
    };

/** How an export into a folder picked on Android ended, when not by an error. */
export type FolderExport =
  | { readonly kind: 'exported'; readonly filesNotCopied: number }
  | { readonly kind: 'fileExists'; readonly fileName: string }
  | {
      readonly kind: 'markerLeft';
      readonly fileName: string;
      readonly filesNotCopied: number;
    };

interface WithAttachments {
  attachments: string[];
}

/**
 * The file and storage work of the data section of the settings: reading a
 * backup, replacing all data with it, writing an export. Before the data is
 * replaced, `UIExportImportHelper.importBackup` saves the current data.
 * Asking, the spinner, messages and tracking stay with the caller.
 */
@Service()
export class BackupCommands {
  /** The zip a folder import on Android reads, beside its photos and graphs. */
  public static readonly FOLDER_IMPORT_FILE = 'Beanconqueror.zip';

  /**
   * The list of files an export into a picked folder writes there until it
   * is complete; the name is SafExportPlan.MARKER_NAME of the Android app.
   */
  private static readonly UNFINISHED_FOLDER_EXPORT =
    'Beanconqueror_unfinished_export.txt';

  private readonly platform = inject(Platform);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly androidNativeCalls = AndroidNativeCalls;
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
      const filesNotCopied = await this.importFiles(folder);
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
        filesNotCopied,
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
   * Writes the export into `folder`: on Android the zip with every photo
   * and graph beside it, elsewhere only the zip, as the files of the app
   * are in the documents folder on iOS. Resolves how many photos and
   * graphs could not be copied.
   */
  public async writeExport(folder: ExportFolder): Promise<number> {
    if (!this.isAndroid()) {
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
      [fileName, BackupCommands.UNFINISHED_FOLDER_EXPORT].map((name) =>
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
  private async inCacheFolder(
    name: string,
    work: (cacheDir: CreateTempCacheDirectoryResult) => Promise<void>,
  ): Promise<void> {
    const cacheDir = await this.uiFileHelper.createTempCacheDirectory(name);
    try {
      await work(cacheDir);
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
   * Copies the photos and graphs the imported entries name from `folder`
   * into the app; on iOS and in the browser they are where the app keeps
   * them. Resolves how many are missing.
   */
  private async importFiles(folder: string): Promise<number> {
    if (this.platform.is('ios') || !this.platform.is('capacitor')) {
      return 0;
    }
    const brews = this.uiBrewStorage.getAllEntries();
    let missing = 0;
    for (const collection of [
      brews,
      this.uiBeanStorage.getAllEntries(),
      this.uiPreparationStorage.getAllEntries(),
      this.uiMillStorage.getAllEntries(),
      this.uiGreenBeanStorage.getAllEntries(),
      this.uiRoastingMachineStorage.getAllEntries(),
      this.uiWaterStorage.getAllEntries(),
    ]) {
      missing += await this.importAttachments(collection, folder);
    }
    missing += await this.importBrewGraphs(brews, folder);
    missing += await this.importGraphs(
      this.uiGraphStorage.getAllEntries(),
      folder,
    );
    missing += await this.importBaristaGraphs(
      this.uiBaristamodeBrewStorage.getAllEntries(),
      folder,
    );
    return missing;
  }

  private async importAttachments(
    entries: readonly WithAttachments[],
    folder: string,
  ): Promise<number> {
    let missing = 0;
    for (const entry of entries) {
      for (const attachment of entry.attachments) {
        missing += await this.importFile(attachment, folder);
      }
    }
    return missing;
  }

  private async importBrewGraphs(
    brews: readonly Brew[],
    folder: string,
  ): Promise<number> {
    let missing = 0;
    for (const brew of brews) {
      if (brew.flow_profile?.length) {
        missing += await this.importFile(brew.getGraphPath(), folder);
      }
      // An imported graph is stored in a folder of its own, under the uuid
      // of the brew.
      if (
        brew.reference_flow_profile?.type ===
        REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH
      ) {
        missing += await this.importFile(
          brew.getGraphPath(BREW_GRAPH_TYPE.IMPORTED_GRAPH),
          folder,
        );
      }
    }
    return missing;
  }

  private async importGraphs(
    graphs: readonly Graph[],
    folder: string,
  ): Promise<number> {
    let missing = 0;
    for (const graph of graphs) {
      if (graph.flow_profile) {
        missing += await this.importFile(graph.flow_profile, folder);
      }
    }
    return missing;
  }

  private async importBaristaGraphs(
    brews: readonly BaristamodeBrew[],
    folder: string,
  ): Promise<number> {
    let missing = 0;
    for (const brew of brews) {
      if (brew.flow_profile?.length) {
        missing += await this.importFile(brew.getGraphPath(), folder);
      }
    }
    return missing;
  }

  /**
   * Copies one file of the backup into the app. Resolves 1 when it is
   * missing, and never rejects, so the other files are still copied.
   */
  private async importFile(
    internalPath: string,
    folder: string,
  ): Promise<number> {
    try {
      internalPath = this.uiFileHelper.normalizeFileName(internalPath);
      const fileToImport = `${folder}/${internalPath}`;
      if (!(await this.uiFileHelper.fileExists({ path: fileToImport }))) {
        // An automatic backup holds only the ZIP: the photos it names are
        // still in the app, and only a file missing there too is lost.
        if (
          await this.uiFileHelper.fileExists({
            path: internalPath,
            directory: this.uiFileHelper.getDataDirectory(),
          })
        ) {
          this.uiLog.info(
            'File to import with internal path',
            internalPath,
            'is not in the backup, the app still has it',
          );
          return 0;
        }
        this.uiLog.error(
          'File to import with internal path',
          internalPath,
          'does not exist at',
          fileToImport,
          '; Skipping import.',
        );
        return 1;
      }
      this.uiLog.info(
        'Importing to internal path',
        internalPath,
        'from',
        fileToImport,
      );
      await this.uiFileHelper.makeParentDirsInternal(internalPath);
      await Filesystem.copy({
        from: fileToImport,
        to: internalPath,
        toDirectory: this.uiFileHelper.getDataDirectory(),
      });
      return 0;
    } catch (error) {
      this.uiLog.error(
        'Import file error for file',
        internalPath,
        'in path',
        folder,
        '; Error:',
        error,
      );
      return 1;
    }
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
