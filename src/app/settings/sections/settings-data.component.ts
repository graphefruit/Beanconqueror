import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import {
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonIcon,
  IonItem,
  IonLabel,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { Directory } from '@capacitor/filesystem';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { AndroidNativeCalls } from '../../../native/android-native-calls-plugin';
import { FolderCopier } from '../../../native/folder-import';
import { AnalyticsPopoverComponent } from '../../../popover/analytics-popover/analytics-popover.component';
import { SettingsChooseAutomaticBackupToImportComponent } from '../../../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIExcel } from '../../../services/uiExcel';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import {
  BackupCommands,
  BackupReading,
  FolderExport,
  FolderImportFrom,
  MissingFile,
} from '../../../stores/settings/backup-commands';
import {
  BrewByWeightMachine,
  hasMachine,
} from '../../../stores/settings/backup-rules';
import {
  announcementDue,
  ImportProgress,
  progressDue,
} from '../../../stores/settings/folder-import-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

/** Where an export goes when no folder is picked. */
const DEFAULT_EXPORT_FOLDER = {
  path: 'Download/Beanconqueror_export',
  directory: Directory.External,
};

/**
 * Import, export and the automatic backups. An import replaces all data, so
 * it is asked first, with where the current data is saved before.
 */
@Component({
  selector: 'app-settings-data',
  templateUrl: './settings-data.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonItem,
    IonLabel,
    IonIcon,
  ],
})
export class SettingsDataComponent {
  private readonly platform = inject(Platform);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly androidNativeCalls = AndroidNativeCalls;
  private readonly backup = inject(BackupCommands);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);
  private readonly translate = inject(TranslateService);
  private readonly modalCtrl = inject(ModalController);
  private readonly themeService = inject(ThemeService);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);

  protected readonly settings = this.settingsStore.settings;
  protected readonly isAndroid =
    this.platform.is('capacitor') && this.platform.is('android');
  protected readonly isIos = this.platform.is('ios');
  // Only the app can pick a folder of the Files app.
  protected readonly canPickFolderIos =
    this.platform.is('capacitor') && this.isIos;

  // Every change of the preparation methods, also an import, is an event.
  private readonly preparationChanges = toSignal(
    this.uiPreparationStorage.attachOnEvent(),
  );
  protected readonly machines = computed(() => {
    this.preparationChanges();
    const preparations = this.uiPreparationStorage.getAllEntries();
    return {
      xenia: hasMachine('xenia', preparations),
      sanremo: hasMachine('sanremo', preparations),
    };
  });

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  protected async import(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      this.chooseInBrowser('.zip', (file) => this.importInBrowser(file));
      return;
    }
    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.IMPORT,
    );
    this.uiLog.log('Import real data');
    const picked = await this.pickFile();
    if (!picked) {
      return;
    }
    const mode = picked.mimeType.includes('zip')
      ? 'zip'
      : picked.mimeType.includes('json')
        ? 'json'
        : undefined;
    if (mode === undefined) {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }
    await this.importFile(mode, picked.path, picked.name);
  }

  protected async importFromDirectoryAndroid(): Promise<void> {
    const logTag = 'importFromDirectoryAndroid:';
    if (!this.isAndroid) {
      throw new Error(
        'importFromDirectoryAndroid is only available on Android',
      );
    }
    const safTreeUri = await this.pickFolder(logTag);
    if (!safTreeUri) {
      return;
    }
    await this.importFromFolder(logTag, (importFrom) =>
      this.backup.importFromFolder(safTreeUri, importFrom),
    );
  }

  /** The full import from a folder of the Files app, iCloud Drive too. */
  protected async importFromFolderIos(): Promise<void> {
    const logTag = 'importFromFolderIos:';
    let bookmark: string;
    try {
      ({ bookmark } = await FilePicker.pickDirectory());
    } catch (error) {
      // Closing the picker rejects as well.
      this.uiLog.info(logTag, 'No folder picked', error);
      return;
    }
    await this.importFromFolder(logTag, (importFrom) =>
      this.backup.importFromPickedFolder(bookmark, importFrom),
    );
  }

  /**
   * Runs the import of a picked folder, which imports its zip like a picked
   * file, or tells that the folder holds none or could not be read. The
   * screen stays on until it is finished.
   */
  private async importFromFolder(
    logTag: string,
    copyAndImport: (importFrom: FolderImportFrom) => Promise<boolean>,
  ): Promise<void> {
    this.uiHelper.deviceKeepAwake();
    try {
      await this.uiAlert.showLoadingSpinner('FULL_IMPORT_READING');
      const found = await copyAndImport((fileUri, folder, fileName, copier) =>
        this.readAndImport('zip', fileUri, folder, fileName, copier),
      );
      if (!found) {
        await this.uiAlert.hideLoadingSpinner();
        await this.uiAlert.showMessage(
          this.translate.instant('FULL_IMPORT_FROM_DIRECTORY_FILE_NOT_FOUND', {
            fileName: BackupCommands.FOLDER_IMPORT_FILE,
          }),
        );
      }
    } catch (error) {
      this.uiLog.error(logTag, 'Import failed', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        (error as { code?: unknown } | undefined)?.code === 'FOLDER_NOT_READ'
          ? 'FULL_IMPORT_FROM_DIRECTORY_NOT_READ'
          : 'ERROR_ON_FILE_READING',
        error,
      );
    } finally {
      this.uiHelper.deviceAllowSleepAgain();
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  protected async findAndImportAutomaticBackupFile(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: SettingsChooseAutomaticBackupToImportComponent,
      id: SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
      componentProps: {},
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<{ choosenURI: string }>();
    if (data?.choosenURI) {
      await this.importFile('zip', data.choosenURI);
    }
  }

  protected async export(): Promise<void> {
    this.trackExport();
    let filesNotCopied = 0;
    let written = false;
    try {
      await this.uiAlert.withLoadingSpinner(async () => {
        filesNotCopied = await this.backup.writeExport(DEFAULT_EXPORT_FOLDER);
        written = true;
        await this.backup.shareExport(DEFAULT_EXPORT_FOLDER);
      });
    } catch (error) {
      if (!written) {
        this.uiLog.error('Export failed', error);
        await this.uiAlert.showMessageWithDetails('EXPORT_FAILED', error);
        return;
      }
      // Sharing the zip was cancelled.
      this.uiLog.info('Export not shared', error);
    }
    // Also when sharing was cancelled: the files are missing all the same.
    await this.reportFilesNotCopied(filesNotCopied);
  }

  protected async exportToSafDirectoryAndroid(): Promise<void> {
    const logTag = 'exportToDirectoryAndroid:';
    if (!this.isAndroid) {
      throw new Error('exportToDirectoryAndroid is only available on Android');
    }
    const safTreeUri = await this.pickFolder(logTag);
    if (!safTreeUri) {
      return;
    }
    try {
      await this.uiAlert.showLoadingSpinner();
      this.trackExport();
      const result = await this.backup.exportToFolder(safTreeUri);
      await this.uiAlert.hideLoadingSpinner();
      await this.reportFolderExport(result);
    } catch (error) {
      this.uiLog.error(logTag, 'Export failed', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
    }
  }

  /** The full export into a folder of the Files app, iCloud Drive too. */
  protected async exportToFolderIos(): Promise<void> {
    const logTag = 'exportToFolderIos:';
    let bookmark: string;
    try {
      ({ bookmark } = await FilePicker.pickDirectory());
    } catch (error) {
      // Closing the picker rejects as well.
      this.uiLog.info(logTag, 'No folder picked', error);
      return;
    }
    try {
      await this.uiAlert.showLoadingSpinner();
      this.trackExport();
      const result = await this.backup.exportToPickedFolder(bookmark);
      await this.uiAlert.hideLoadingSpinner();
      await this.reportFolderExport(result);
    } catch (error) {
      this.uiLog.error(logTag, 'Export failed', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
    }
  }

  private async reportFolderExport(result: FolderExport): Promise<void> {
    if (result.kind === 'fileExists') {
      await this.uiAlert.showMessage(
        this.translate.instant('FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS', {
          fileName: result.fileName,
        }),
      );
    } else if (result.kind === 'markerLeft') {
      await this.uiAlert.showMessage(
        this.translate.instant('FULL_EXPORT_TO_DIRECTORY_MARKER_LEFT', {
          fileName: result.fileName,
        }),
      );
      await this.reportFilesNotCopied(result.filesNotCopied);
    } else {
      await this.uiAlert.showMessage(
        this.translate.instant(
          result.filesNotCopied > 0 ? 'FILES_NOT_COPIED' : 'EXPORT_COMPLETED',
          { count: result.filesNotCopied },
        ),
      );
    }
  }

  protected async excelExport(): Promise<void> {
    try {
      await this.uiExcel.export();
    } catch (error) {
      await this.reportExcelExportFailed(error);
    }
  }

  protected async exportBrewByWeight(
    machine: BrewByWeightMachine,
  ): Promise<void> {
    await this.uiAlert.showLoadingSpinner();
    try {
      await this.uiExcel.exportBrewByWeightsSmall(
        await this.backup.brewsByWeight(machine),
      );
    } catch (error) {
      await this.uiAlert.hideLoadingSpinner();
      await this.reportExcelExportFailed(error);
    }
  }

  /** UIExcel reports its own failures; this is for what fails around it. */
  private async reportExcelExportFailed(error: unknown): Promise<void> {
    this.uiLog.error('Excel export failed', error);
    await this.uiAlert.showMessage(
      'ERROR_OCCURED',
      'EXCEL_EXPORT',
      undefined,
      true,
    );
  }

  protected downloadImportExcelTemplates(): void {
    this.uiHelper.openExternalWebpage(
      'https://beanconqueror.gitbook.io/beanconqueror/resources/files',
    );
  }

  protected async importBeansExcel(
    kind: 'roasted' | 'green' = 'roasted',
  ): Promise<void> {
    const importExcel = (bytes: ArrayBuffer) =>
      kind === 'roasted'
        ? this.uiExcel.importBeansByExcel(bytes)
        : this.uiExcel.importGreenBeansByExcel(bytes);
    if (!this.platform.is('capacitor')) {
      this.chooseInBrowser('', async (file) => {
        await importExcel(await file.arrayBuffer());
      });
      return;
    }
    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.IMPORT,
    );
    this.uiLog.log('Import real data');
    const picked = await this.pickFile();
    if (!picked) {
      return;
    }
    if (
      picked.mimeType.indexOf(
        'openxmlformats-officedocument.spreadsheetml.sheet',
      ) <= 0
    ) {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = await this.uiFileHelper.readFileAsUint8Array(picked.path);
    } catch (error) {
      this.uiLog.error('Excel import - file not read', error);
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
      return;
    }
    await importExcel(bytes.buffer as ArrayBuffer);
  }

  private trackExport(): void {
    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.EXPORT,
    );
  }

  /** The file picked on a device, or undefined when none was. */
  private async pickFile(): Promise<
    { path: string; mimeType: string; name: string } | undefined
  > {
    try {
      const { files } = await FilePicker.pickFiles({ limit: 1 });
      const [file] = files ?? [];
      return file?.path ? { ...file, path: file.path } : undefined;
    } catch (error) {
      // Closing the picker rejects as well.
      this.uiLog.info('No file picked', error);
      return undefined;
    }
  }

  /** Opens the file dialog of the browser and hands on the chosen file. */
  private chooseInBrowser(
    accept: string,
    chosen: (file: File) => Promise<void>,
  ): void {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = accept;
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) {
        void chosen(file);
      }
    });
    fileInput.click();
  }

  private async importInBrowser(file: File): Promise<void> {
    if (
      file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase() !==
      'zip'
    ) {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }
    let reading: BackupReading;
    try {
      await this.uiAlert.showLoadingSpinner();
      reading = await this.backup.readZip(await file.arrayBuffer());
    } catch (error) {
      this.uiLog.error('Error while importing ZIP on web:', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
      return;
    }
    // The browser keeps no photos and graphs beside the zip.
    await this.importReading(reading, '', file.name);
  }

  /** Imports the file from where it lies, under its name. */
  private async importFile(
    mode: 'zip' | 'json',
    fileUri: string,
    fileName = fileUri.substring(fileUri.lastIndexOf('/') + 1),
  ): Promise<void> {
    let folder: string;
    try {
      folder = await this.backup.importFolderOf(fileUri);
    } catch (error) {
      this.uiLog.error('Import - folder not found', error);
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
      return;
    }
    await this.readAndImport(mode, fileUri, folder, fileName);
  }

  /**
   * `fileName` is the name of the chosen file, which the note about the
   * import keeps (UIExportImportHelper.importBackup). `copier` copies the
   * photos and graphs of a folder import.
   */
  private async readAndImport(
    mode: 'zip' | 'json',
    fileUri: string,
    folder: string,
    fileName: string,
    copier?: FolderCopier,
  ): Promise<void> {
    let reading: BackupReading;
    try {
      reading = await this.backup.readFile(mode, fileUri);
    } catch (error) {
      this.uiLog.error(
        'Error while importing file',
        fileUri,
        'from directory',
        folder,
        '; Error',
        error,
      );
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
      return;
    }
    await this.importReading(reading, folder, fileName, copier);
  }

  private async importReading(
    reading: BackupReading,
    folder: string,
    fileName: string,
    copier?: FolderCopier,
  ): Promise<void> {
    if (reading.kind === 'refused') {
      // Before anything is asked.
      const { problem } = reading;
      this.uiLog.error(
        `Import - refused: ${problem instanceof Error ? problem.message : problem}`,
      );
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        reading.messageKey,
        reading.problem,
      );
      return;
    }
    if (!(await this.confirmImport())) {
      return;
    }
    await this.uiAlert.showLoadingSpinner('FULL_IMPORT_SAVING');
    const outcome = await this.backup.importBackup(
      reading.content,
      folder,
      fileName,
      () => this.uiAlert.showLoadingSpinner('FULL_IMPORT_SAVING'),
      { copier, onProgress: this.progressShower() },
    );
    if (outcome.kind === 'failed') {
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        outcome.messageKey,
        outcome.cause,
      );
      return;
    }
    const settings = this.settingsStore.settings();
    try {
      // Nothing is tracked until the imported settings tell whether to.
      this.uiAnalytics.disableTracking();
      this.translate.use(settings.language);
      this.uiHelper.setMomentLocale(settings.language);
      // The import may hold another theme.
      await this.themeService.adjustTheme();
      await this.uiAlert.hideLoadingSpinner();
      const result: string = this.translate.instant(
        outcome.finished ? 'IMPORT_SUCCESSFULLY' : 'IMPORT_STORED_NOT_FINISHED',
      );
      await this.uiAlert.showMessage(
        outcome.skipped > 0
          ? `${result} ${this.translate.instant('FULL_IMPORT_UNCHANGED_SKIPPED', { count: outcome.skipped })}`
          : result,
      );
    } catch (error) {
      this.uiLog.error('Error after the import', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        'IMPORT_STORED_RELOAD_FAILED',
        error,
      );
      return;
    }
    try {
      if (outcome.missingFiles.length > 0) {
        await this.uiAlert.showMessageWithList(
          'IMPORT_FILES_MISSING',
          'IMPORT_FILES_MISSING_TITLE',
          'IMPORT_FILES_MISSING_LIST',
          this.missingFileLines(outcome.missingFiles),
        );
      }
      if (settings.matomo_analytics === undefined) {
        await this.showAnalyticsInformation();
      } else {
        await this.uiAnalytics.enableTracking();
      }
    } catch (error) {
      // The data is loaded and the success was shown already.
      this.uiLog.error('Error after the import', error);
    }
  }

  /** Shows in the loading spinner how far an import is, a few times a second. */
  private progressShower(): (progress: ImportProgress) => void {
    const keys = {
      load: 'FULL_IMPORT_LOADING_FILES',
      save: 'FULL_IMPORT_SAVING',
      apply: 'FULL_IMPORT_APPLYING_FILES',
    } as const;
    let last: number | undefined;
    let spoken: ImportProgress | undefined;
    return (progress) => {
      const { phase, done, total, skipped } = progress;
      const now = Date.now();
      if (!progressDue(now, last, done, total)) {
        return;
      }
      last = now;
      const announce = announcementDue(spoken, progress);
      if (announce) {
        spoken = progress;
      }
      this.uiAlert.setLoadingSpinnerMessage(
        this.translate.instant(keys[phase], { done, total, skipped }),
        false,
        announce,
      );
    };
  }

  /**
   * The question says where the current data is saved before, or that
   * nothing is saved in the browser.
   */
  private async confirmImport(): Promise<boolean> {
    // Reading the file may have shown the spinner; no spinner while the
    // question waits for an answer.
    await this.uiAlert.hideLoadingSpinner();
    const choice = await this.uiAlert.showConfirm(
      this.backup.savesBackupBeforeImport()
        ? 'PRE_IMPORT_BACKUP_HINT'
        : 'PRE_IMPORT_BACKUP_HINT_BROWSER',
      'IMPORT_REPLACE_ALL_DATA_QUESTION',
      true,
    );
    return choice === 'YES';
  }

  private async showAnalyticsInformation(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: AnalyticsPopoverComponent,
      id: AnalyticsPopoverComponent.POPOVER_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /** The folder the user picked, or undefined when they closed the picker. */
  private async pickFolder(logTag: string): Promise<string | undefined> {
    this.uiLog.info(logTag, 'Asking for SAF directory');
    try {
      const { safTreeUri } = await this.androidNativeCalls.pickDirectory({
        takePersistentPermissions: false,
      });
      this.uiLog.info(logTag, 'Got SAF tree Uri', safTreeUri);
      return safTreeUri;
    } catch (error) {
      this.uiLog.info(logTag, 'No SAF directory picked', error);
      return undefined;
    }
  }

  /** A line for each missing file, with the entry it belongs to. */
  private missingFileLines(missing: readonly MissingFile[]): string[] {
    return missing.map(
      (file): string =>
        this.translate.instant('IMPORT_FILE_MISSING', {
          owner: this.translate.instant(
            `IMPORT_FILE_OWNER.${file.collection}`,
            {
              name: file.name ?? this.uiHelper.formateDate(file.unixTimestamp),
            },
          ),
          file: file.path,
        }) as string,
    );
  }

  /** Tells how many photos and graph files the export could not copy. */
  private async reportFilesNotCopied(count: number): Promise<void> {
    if (count > 0) {
      await this.uiAlert.showMessage(
        this.translate.instant('FILES_NOT_COPIED', { count }),
      );
    }
  }
}
