import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  resource,
} from '@angular/core';

import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  documentOutline,
  folderOpenOutline,
  refreshOutline,
  shieldCheckmarkOutline,
  warningOutline,
} from 'ionicons/icons';

import { Directory } from '@capacitor/filesystem';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { AndroidNativeCalls } from '../../../native/android-native-calls-plugin';
import { FolderCopier } from '../../../native/folder-import';
import { AnalyticsPopoverComponent } from '../../../popover/analytics-popover/analytics-popover.component';
import { SettingsChooseAutomaticBackupToImportComponent } from '../../../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIExcel } from '../../../services/uiExcel';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { pluralKey } from '../../../stores/core/plural-key';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import {
  BackupCommands,
  FolderExport,
  FolderImportFrom,
  ImportOutcome,
  MissingFile,
} from '../../../stores/settings/backup-commands';
import {
  BackupContent,
  BackupReading,
  BrewByWeightMachine,
  hasMachine,
  importKind,
} from '../../../stores/settings/backup-rules';
import {
  backupDay,
  DataSummary,
  importSummary,
  nothingChanged,
} from '../../../stores/settings/import-sheet-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import {
  IMPORT_SHEET_ID,
  ImportRun,
  ImportSheetComponent,
  ImportSheetResult,
} from './import-sheet.component';

/** Where an export goes when no folder is picked. */
const DEFAULT_EXPORT_FOLDER = {
  path: 'Download/Beanconqueror_export',
  directory: Directory.External,
};

const BACKUP_DAY_KEYS = {
  none: 'DATA_BACKUP.STATUS_NONE',
  today: 'DATA_BACKUP.STATUS_TODAY',
  yesterday: 'DATA_BACKUP.STATUS_YESTERDAY',
  earlier: 'DATA_BACKUP.STATUS_EARLIER',
} as const;

/**
 * The group "Data & backup": the state of the backups on top
 * with "Export now" as the one main action, then the ways to replace all data
 * as rows. Each replacing way opens the import sheet, which compares device
 * and file and saves the current data before anything is replaced. Only
 * content: the page around it brings header and ion-content.
 */
@Component({
  selector: 'app-data-backup',
  templateUrl: './data-backup.component.html',
  styleUrl: './data-backup.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    SectionCardComponent,
    TranslatePipe,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    IonButton,
  ],
})
export class DataBackupComponent {
  private readonly platform = inject(Platform);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly androidNativeCalls = AndroidNativeCalls;
  private readonly backup = inject(BackupCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);
  private readonly translate = inject(TranslateService);
  private readonly modalCtrl = inject(ModalController);
  private readonly themeService = inject(ThemeService);
  private readonly preparations = inject(PreparationStore).entries;
  private readonly tabletLayout = inject(TabletLayoutService);

  /** Only the ways to restore, as in the welcome. */
  public readonly restoreOnly = input(false, { transform: booleanAttribute });
  /** A backup replaced the data, completely or, after a failure, in part. */
  public readonly imported = output<void>();

  protected readonly settings = inject(SettingsStore).settings;
  protected readonly isAndroid =
    this.platform.is('capacitor') && this.platform.is('android');
  private readonly isIos = this.platform.is('ios');
  // Only the app can pick a folder of the Files app.
  protected readonly canPickFolderIos =
    this.platform.is('capacitor') && this.isIos;

  protected readonly machines = computed(() => {
    const preparations = this.preparations();
    return {
      xenia: hasMachine('xenia', preparations),
      sanremo: hasMachine('sanremo', preparations),
    };
  });

  /**
   * When the newest automatic backup was written, and when that was read:
   * today and yesterday count from then. Read again after an export or an
   * import and each time the page that holds this shows again.
   */
  private readonly lastBackup = resource({
    loader: async () => ({
      written: await this.backup.lastAutomaticBackup(),
      readAt: Date.now(),
      held: this.backup.deviceSummary().counts,
    }),
  });
  /**
   * In the welcome the way to the automatic backups only shows once one was
   * found: after a new installation there is mostly none.
   */
  private readonly restorable = resource({
    params: () => this.restoreOnly(),
    loader: ({ params: restoreOnly }) =>
      restoreOnly ? this.backup.hasBackupToRestore() : Promise.resolve(true),
  });
  protected readonly showsAutomaticBackups = computed(
    () => this.restorable.hasValue() && this.restorable.value(),
  );

  /** The sentence on top: when the newest automatic backup was written. */
  protected readonly backupStatus = computed(() => {
    const { written, readAt } = this.lastBackup.hasValue()
      ? this.lastBackup.value()
      : { written: undefined, readAt: Date.now() };
    const at = moment(written);
    const day = backupDay(written, readAt);
    return {
      key: BACKUP_DAY_KEYS[day],
      icon: day === 'none' ? 'warning-outline' : 'shield-checkmark-outline',
      params: {
        time: at.format('HH:mm'),
        date: at.format(this.settings().date_format),
      },
    };
  });

  /** The line under it: what this device holds, what an export takes along. */
  protected readonly inventory = computed(() => {
    if (!this.lastBackup.hasValue()) {
      return undefined;
    }
    const { BREWS, BEANS } = this.lastBackup.value().held;
    const language = this.settings().language;
    return [
      { key: pluralKey('DATA_BACKUP.BREWS', BREWS, language), count: BREWS },
      { key: pluralKey('DATA_BACKUP.BEANS', BEANS, language), count: BEANS },
    ];
  });

  public constructor() {
    addIcons({
      documentOutline,
      folderOpenOutline,
      refreshOutline,
      shieldCheckmarkOutline,
      warningOutline,
    });
    // Ionic tells a page that it shows again on the page element only; the
    // group may stay beside the hub while other tabs are used.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const shown = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(host)) {
        this.lastBackup.reload();
      }
    };
    document.addEventListener('ionViewWillEnter', shown, true);
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('ionViewWillEnter', shown, true),
    );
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
    const mode = importKind(picked.name, picked.mimeType);
    if (mode !== 'zip' && mode !== 'json') {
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
        filesNotCopied = await this.backup.writeExport(
          DEFAULT_EXPORT_FOLDER,
          (...files) => this.showExported(...files),
        );
        written = true;
        await this.backup.shareExport(DEFAULT_EXPORT_FOLDER);
      }, 'WAIT.EXPORT');
    } catch (error) {
      if (!written) {
        this.uiLog.error('Export failed', error);
        await this.uiAlert.showMessageWithDetails('EXPORT_FAILED', error);
        return;
      }
      // Sharing the zip was cancelled.
      this.uiLog.info('Export not shared', error);
    }
    this.lastBackup.reload();
    // Also when sharing was cancelled: the files are missing all the same.
    await this.reportFilesNotCopied(filesNotCopied);
  }

  /** After the last file the zip is written and moved, which tells no number. */
  private showExported(done: number, total: number): void {
    this.uiAlert.setLoadingCount('WAIT.EXPORT_OF', done, total);
    if (done === total) {
      this.uiAlert.setLoadingSpinnerMessage('WAIT.EXPORT', true);
    }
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
      await this.uiAlert.showLoadingSpinner('WAIT.EXPORT');
      this.trackExport();
      const result = await this.backup.exportToFolder(safTreeUri, (...files) =>
        this.showExported(...files),
      );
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
      await this.uiAlert.showLoadingSpinner('WAIT.EXPORT');
      this.trackExport();
      const result = await this.backup.exportToPickedFolder(
        bookmark,
        (...files) => this.showExported(...files),
      );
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
    this.lastBackup.reload();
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
    await this.uiAlert.showLoadingSpinner('WAIT.EXPORT');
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
    if (!this.platform.is('capacitor')) {
      this.chooseInBrowser('', (file) =>
        this.importExcel(() => file.arrayBuffer(), kind),
      );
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
    if (importKind(picked.name, picked.mimeType) !== 'xlsx') {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }
    await this.importExcel(
      async () =>
        (await this.uiFileHelper.readFileAsUint8Array(picked.path)).buffer,
      kind,
    );
  }

  /** Reading holds up the screen, so the card is there before it. */
  private async importExcel(
    read: () => Promise<ArrayBuffer>,
    kind: 'roasted' | 'green',
  ): Promise<void> {
    let bytes: ArrayBuffer;
    try {
      await this.uiAlert.showLoadingSpinner('WAIT.EXCEL_IMPORT');
      bytes = await read();
    } catch (error) {
      this.uiLog.error('Excel import - file not read', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
      return;
    }
    await this.backup.importBeansFromExcel(bytes, kind);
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
    if (importKind(file.name) !== 'zip') {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }
    let reading: BackupReading;
    try {
      await this.uiAlert.showLoadingSpinner('FULL_IMPORT_READING');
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
      await this.uiAlert.showLoadingSpinner('FULL_IMPORT_READING');
      folder = await this.backup.importFolderOf(fileUri);
    } catch (error) {
      this.uiLog.error('Import - folder not found', error);
      await this.uiAlert.hideLoadingSpinner();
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
    // Shown while the file was read; what follows says or asks something.
    await this.uiAlert.hideLoadingSpinner();
    if (reading.kind === 'refused') {
      // Before anything is asked.
      const { problem } = reading;
      this.uiLog.error(
        `Import - refused: ${problem instanceof Error ? problem.message : problem}`,
      );
      await this.uiAlert.showMessageWithDetails(
        reading.messageKey,
        reading.problem,
      );
      return;
    }
    const summary = importSummary(reading.content);
    if (summary.kind === 'broken') {
      this.uiLog.error(`Import - refused: ${summary.problem}`);
      await this.uiAlert.showMessageWithDetails(
        'INVALID_FILE_DATA',
        summary.problem,
      );
      return;
    }
    const result = await this.showImportSheet(
      summary.summary,
      copier !== undefined,
      (onProgress) =>
        this.runImport(reading.content, folder, fileName, copier, onProgress),
    );
    const outcome = result?.outcome;
    if (outcome !== undefined) {
      // The import saved the data from before it.
      this.lastBackup.reload();
    }
    if (outcome?.kind === 'imported') {
      await this.afterImport(outcome.missingFiles);
      this.imported.emit();
    } else if (outcome !== undefined && !nothingChanged(outcome.messageKey)) {
      // The data may be imported in part: the welcome is over, too.
      this.imported.emit();
    }
    if (result?.restore) {
      await this.findAndImportAutomaticBackupFile();
    }
  }

  /**
   * Opens the import sheet, which runs `run` once the user agreed, and
   * resolves how it was closed.
   */
  private async showImportSheet(
    file: DataSummary,
    fromFolder: boolean,
    run: ImportRun,
  ): Promise<ImportSheetResult | undefined> {
    const modal = await this.modalCtrl.create({
      component: ImportSheetComponent,
      id: IMPORT_SHEET_ID,
      // A sheet as high as its content on a phone; a centred dialog on a
      // tablet, where a sheet would span the whole width.
      cssClass: 'bq-sheet',
      ...sheetFrame(this.tabletLayout.tablet()),
      componentProps: {
        file,
        device: this.backup.deviceSummary(),
        fromFolder,
        savesBackup: this.backup.savesBackupBeforeImport(),
        run,
        dateFormat: this.settings().date_format,
      },
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<ImportSheetResult>();
    return data;
  }

  /**
   * Replaces the data (BackupCommands.importBackup, which saves the current
   * data first) and applies the language and theme of the imported settings.
   */
  private async runImport(
    content: BackupContent,
    folder: string,
    fileName: string,
    copier: FolderCopier | undefined,
    onProgress: Parameters<ImportRun>[0],
  ): Promise<ImportOutcome> {
    const outcome = await this.backup.importBackup(content, folder, fileName, {
      copier,
      onProgress,
    });
    if (outcome.kind === 'failed') {
      return outcome;
    }
    try {
      const settings = this.settings();
      // Nothing is tracked until the imported settings tell whether to.
      this.uiAnalytics.disableTracking();
      this.translate.use(settings.language);
      this.uiHelper.setMomentLocale(settings.language);
      // The import may hold another theme.
      await this.themeService.adjustTheme();
    } catch (error) {
      this.uiLog.error('Error after the import', error);
      return {
        kind: 'failed',
        messageKey: 'IMPORT_STORED_RELOAD_FAILED',
        cause: error,
      };
    }
    return outcome;
  }

  /**
   * Lists the missing files, asks about analytics when the settings do not
   * tell, and tracks again only after a yes.
   */
  private async afterImport(
    missingFiles: readonly MissingFile[],
  ): Promise<void> {
    try {
      if (missingFiles.length > 0) {
        await this.uiAlert.showMessageWithList(
          'IMPORT_FILES_MISSING',
          'IMPORT_FILES_MISSING_TITLE',
          'IMPORT_FILES_MISSING_LIST',
          this.missingFileLines(missingFiles),
        );
      }
      const analytics = this.settings().matomo_analytics;
      if (analytics === undefined) {
        await this.showAnalyticsInformation();
      } else if (analytics) {
        await this.uiAnalytics.enableTracking();
      }
    } catch (error) {
      // The data is loaded and the success was shown already.
      this.uiLog.error('Error after the import', error);
    }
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
