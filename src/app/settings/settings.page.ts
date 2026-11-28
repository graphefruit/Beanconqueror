import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  ModalController,
  Platform,
  ScrollDetail,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Graph } from '../../classes/graph/graph';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import { Settings } from '../../classes/settings/settings';
import { Water } from '../../classes/water/water';
import { HeaderComponent } from '../../components/header/header.component';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import { TabPanelDirective } from '../../directive/tab-panel.directive';
import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { IBean } from '../../interfaces/bean/iBean';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { IMill } from '../../interfaces/mill/iMill';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { ISettings } from '../../interfaces/settings/iSettings';
import { AndroidNativeCalls } from '../../native/android-native-calls-plugin';
import { AnalyticsPopoverComponent } from '../../popover/analytics-popover/analytics-popover.component';
import { SettingsChooseAutomaticBackupToImportComponent } from '../../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import { AttachmentExportService } from '../../services/attachmentManifest/attachment-export.service';
import {
  backupFormatProblem,
  NotABackupError,
  splitExportPartProblem,
} from '../../services/backup-format-rules';
import { BrewReferencesService } from '../../services/brewReferences/brew-references.service';
import { PreImportBackupError } from '../../services/preImportBackup/pre-import-backup.service';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../services/theme/theme.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIExcel } from '../../services/uiExcel';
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
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIUpdate } from '../../services/uiUpdate';
import { UiVersionStorage } from '../../services/uiVersionStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { StoreHub } from '../../stores/core/store-hub';
import { SettingsAiComponent } from './sections/settings-ai.component';
import { SettingsArchiveComponent } from './sections/settings-archive.component';
import { SettingsFeaturesComponent } from './sections/settings-features.component';
import { SettingsGeneralComponent } from './sections/settings-general.component';
import { SettingsGraphColorsComponent } from './sections/settings-graph-colors.component';
import { SettingsHapticComponent } from './sections/settings-haptic.component';
import { SettingsPressureComponent } from './sections/settings-pressure.component';
import { SettingsRefractometerComponent } from './sections/settings-refractometer.component';
import { SettingsScaleGraphsComponent } from './sections/settings-scale-graphs.component';
import { SettingsScaleComponent } from './sections/settings-scale.component';
import { SettingsSpeechComponent } from './sections/settings-speech.component';
import { SettingsStatisticsComponent } from './sections/settings-statistics.component';
import { SettingsTemperatureComponent } from './sections/settings-temperature.component';
import { SettingsVisualizerComponent } from './sections/settings-visualizer.component';
import { SettingsWebhookComponent } from './sections/settings-webhook.component';

@Component({
  selector: 'settings',
  templateUrl: './settings.page.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonItem,
    IonIcon,
    SettingsGeneralComponent,
    SettingsFeaturesComponent,
    SettingsArchiveComponent,
    SettingsStatisticsComponent,
    SettingsVisualizerComponent,
    SettingsWebhookComponent,
    SettingsSpeechComponent,
    SettingsHapticComponent,
    SettingsAiComponent,
    SettingsScaleComponent,
    SettingsScaleGraphsComponent,
    SettingsGraphColorsComponent,
    SettingsPressureComponent,
    SettingsTemperatureComponent,
    SettingsRefractometerComponent,
  ],
})
export class SettingsPage {
  protected readonly platform = inject(Platform);
  uiSettingsStorage = inject(UISettingsStorage);
  uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly androidNativeCalls = AndroidNativeCalls;
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBaristamodeBrewStorage = inject(UIBaristamodeBrewStorage);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiLog = inject(UILog);
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiUpdate = inject(UIUpdate);
  private readonly brewReferences = inject(BrewReferencesService);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiExcel = inject(UIExcel);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly storeHub = inject(StoreHub);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly themeService = inject(ThemeService);

  public settings: Settings;

  public readonly isTextToSpeechSectionAvailable = this.textToSpeech.available;

  public settings_segment = 'general';

  public isScrolling = false;

  public readonly isAndroid: boolean;
  public readonly isIos: boolean;

  /** Photos and graph files the running export or import could not copy. */
  private filesNotCopied = 0;

  private __cleanupAttachmentData(
    _data: (
      IBean | IBrew | IMill | IPreparation | IGreenBean | IRoastingMachine
    )[],
  ): any {
    if (_data !== undefined && _data.length > 0) {
      for (const obj of _data) {
        obj.attachments = [];
      }
    }
  }

  private __cleanupImportSettingsData(_data: ISettings | any): void {
    // We need to remove the filter because of new data here.
    if (_data !== undefined) {
      _data.brew_filter = {};
      _data.brew_filter.ARCHIVED = this.settings.GET_BREW_FILTER();
      _data.brew_filter.OPEN = this.settings.GET_BREW_FILTER();

      _data.bean_filter = {};
      _data.bean_filter.OPEN = this.settings.GET_BEAN_FILTER();
      _data.bean_filter.ARCHIVED = this.settings.GET_BEAN_FILTER();
    }
  }

  constructor() {
    this.__initializeSettings();
    this.isAndroid =
      this.platform.is('capacitor') && this.platform.is('android');
    this.isIos = this.platform.is('capacitor') && this.platform.is('ios');
    addIcons({ chevronForwardOutline });
  }

  public handleScrollStart() {
    this.isScrolling = true;
  }

  public handleScroll(ev: CustomEvent<ScrollDetail>) {
    this.isScrolling = true;
  }

  public handleScrollEnd() {
    setTimeout(() => {
      this.isScrolling = false;
    }, 1000);
  }

  public async showAnalyticsInformation() {
    const modal = await this.modalCtrl.create({
      component: AnalyticsPopoverComponent,
      id: AnalyticsPopoverComponent.POPOVER_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public setLanguage(): void {
    this.translate.use(this.settings.language);
    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.SET_LANGUAGE.CATEGORY,
      this.settings.language,
    );
    this.uiSettingsStorage.saveSettings(this.settings);
    this.uiHelper.setMomentLocale(this.settings.language);
  }

  public async import(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      const element = document.createElement('div');
      element.innerHTML = '<input type="file" accept=".zip" id="importZip">';
      const fileInput = element.firstChild as HTMLInputElement;

      fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        if (!file) {
          return;
        }

        if (
          file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase() !==
          'zip'
        ) {
          void this.uiAlert.showMessage(
            this.translate.instant('INVALID_FILE_FORMAT'),
          );
          return;
        }

        const reader = new FileReader();
        reader.onload = async () => {
          try {
            await this.uiAlert.showLoadingSpinner();
            const arrayBuffer = reader.result as ArrayBuffer;
            const parsedJSON =
              await this.uiExportImportHelper.getJSONFromZIPArrayBufferContent(
                arrayBuffer,
              );
            await this.__importJSON(parsedJSON, '', file.name);
          } catch (error) {
            if (error instanceof NotABackupError) {
              await this.__refuseImport('IMPORT_NOT_A_BACKUP', error.message);
              return;
            }
            this.uiLog.error('Error while importing ZIP on web:', error);
            await this.uiAlert.hideLoadingSpinner();
            await this.uiAlert.showMessageWithDetails(
              'ERROR_ON_FILE_READING',
              error,
            );
          }
        };
        reader.readAsArrayBuffer(file);
      });

      fileInput.click();
      return;
    }

    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.IMPORT,
    );
    this.uiLog.log('Import real data');

    const { files: pickedFiles } = await FilePicker.pickFiles({ limit: 1 });

    if (!pickedFiles?.[0]?.path) {
      return;
    }
    const pickedFile = pickedFiles[0];
    if (
      !pickedFile.mimeType.includes('zip') &&
      !pickedFile.mimeType.includes('json')
    ) {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
      return;
    }

    const path = pickedFile.path;
    // path/uri post-processing
    let directoryUri = path.substring(0, path.lastIndexOf('/'));
    if (this.platform.is('android')) {
      // Until we package the additional files into the ZIP file, we just have
      // to always import from the external storage directory,
      // i.e. /sdcard/Android/com.beanconqueror.app/files/
      //
      // As an alternative, importFromDirectoryAndroid can be used, which
      // uses SAF to get all the other files as well.
      const result = await Filesystem.getUri({
        path: 'Download/Beanconqueror_export/',
        directory: Directory.External,
      });
      directoryUri = result.uri;
    }
    const importMode = pickedFile.mimeType.includes('zip') ? 'zip' : 'json';
    await this.doImport(importMode, path, directoryUri, pickedFile.name);
  }

  /** `fileName` is the name of the chosen file, see __importJSON(). */
  private async doImport(
    importMode: 'zip' | 'json',
    mainFileUri: string,
    directoryUri: string,
    fileName: string,
  ): Promise<void> {
    try {
      if (importMode === 'zip') {
        const zipContent =
          await this.uiFileHelper.readFileAsUint8Array(mainFileUri);
        const parsedJSON =
          await this.uiExportImportHelper.getJSONFromZIPArrayBufferContent(
            zipContent,
          );
        await this.__importJSON(parsedJSON, directoryUri, fileName);
      } else {
        // A Beanconqueror.json, as older versions exported it.
        const parsedJSON = await this.uiFileHelper.readJSONFile(mainFileUri);
        const partProblem = splitExportPartProblem(parsedJSON);
        if (partProblem !== null) {
          await this.__refuseImport('IMPORT_ONLY_PART_OF_BACKUP', partProblem);
          return;
        }
        await this.__importJSON(parsedJSON, directoryUri, fileName);
      }
    } catch (error) {
      if (error instanceof NotABackupError) {
        await this.__refuseImport('IMPORT_NOT_A_BACKUP', error.message);
        return;
      }
      this.uiLog.error(
        'Error while importing file',
        mainFileUri,
        'from directory',
        directoryUri,
        '; Error',
        error,
      );
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
    }
  }

  public async importFromDirectoryAndroid(): Promise<void> {
    const logTag = 'importFromDirectoryAndroid:';

    if (!this.isAndroid) {
      throw new Error(
        'importFromDirectoryAndroid is only available on Android',
      );
    }

    let cacheDir: CreateTempCacheDirectoryResult | undefined;
    try {
      const safTreeUri = await this.__pickSafDirectory(logTag);
      if (!safTreeUri) {
        return;
      }
      await this.uiAlert.showLoadingSpinner();

      // Attempt to read the main import file from the SAF directory and only
      // proceed with copying the SAF directory to cache if the main file exists.
      const mainFileName = 'Beanconqueror.zip';
      const { exists } = await this.androidNativeCalls.fileExistsSaf({
        safTreeUri: safTreeUri,
        pathComponents: [mainFileName],
      });
      if (!exists) {
        await this.uiAlert.showMessage(
          this.translate.instant('FULL_IMPORT_FROM_DIRECTORY_FILE_NOT_FOUND', {
            fileName: mainFileName,
          }),
        );
        return;
      }

      // Create a cache directory to move the selected SAF directory content into.
      // This allows us to re-use the existing import logic that is common to
      // Android and iOS.
      cacheDir = await this.uiFileHelper.createTempCacheDirectory('safImport');
      await this.androidNativeCalls.copySafDirectoryToFileDirectory({
        fromSafTreeUri: safTreeUri,
        toDirectoryUri: cacheDir.uri,
      });

      await this.doImport(
        'zip',
        cacheDir.uri + '/' + mainFileName,
        cacheDir.uri,
        mainFileName,
      );
    } catch (error) {
      this.uiLog.error(logTag, 'Import failed', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('ERROR_ON_FILE_READING', error);
    } finally {
      try {
        if (cacheDir) {
          await Filesystem.rmdir({
            path: cacheDir.path,
            directory: cacheDir.directory,
            recursive: true,
          });
        }
      } catch (error) {
        this.uiLog.error(
          logTag,
          'Could not delete cache dir',
          cacheDir.path,
          '; Error',
          error,
        );
        // ignore
      }
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  public async findAndImportAutomaticBackupFile() {
    const modal = await this.modalCtrl.create({
      component: SettingsChooseAutomaticBackupToImportComponent,
      id: SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
      componentProps: {},
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (modalData?.data && modalData.data.choosenURI !== '') {
      const path = modalData.data.choosenURI;
      // path/uri post-processing
      let directoryUri = path.substring(0, path.lastIndexOf('/'));
      if (this.platform.is('android')) {
        // Until we package the additional files into the ZIP file, we just have
        // to always import from the external storage directory,
        // i.e. /sdcard/Android/com.beanconqueror.app/files/
        //
        // As an alternative, importFromDirectoryAndroid can be used, which
        // uses SAF to get all the other files as well.
        const result = await Filesystem.getUri({
          path: 'Download/Beanconqueror_export/',
          directory: Directory.External,
        });
        directoryUri = result.uri;
      }

      await this.doImport(
        'zip',
        path,
        directoryUri,
        path.substring(path.lastIndexOf('/') + 1),
      );
    }
  }

  /**
   * The list of files an export into a picked folder writes there until it is
   * complete; the name is SafExportPlan.MARKER_NAME of the Android app.
   */
  private static readonly UNFINISHED_SAF_EXPORT =
    'Beanconqueror_unfinished_export.txt';

  /** The folder the user picked, or undefined when they closed the picker. */
  private async __pickSafDirectory(
    _logTag: string,
  ): Promise<string | undefined> {
    this.uiLog.info(_logTag, 'Asking for SAF directory');
    try {
      const { safTreeUri } = await this.androidNativeCalls.pickDirectory({
        takePersistentPermissions: false,
      });
      this.uiLog.info(_logTag, 'Got SAF tree Uri', safTreeUri);
      return safTreeUri;
    } catch (error) {
      this.uiLog.info(_logTag, 'No SAF directory picked', error);
      return undefined;
    }
  }

  private __refuseSafExport(_fileName: string): void {
    void this.uiAlert.showMessage(
      this.translate.instant('FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS', {
        fileName: _fileName,
      }),
    );
  }

  public async exportToSafDirectoryAndroid(): Promise<void> {
    const logTag = 'exportToDirectoryAndroid:';

    if (!this.isAndroid) {
      throw new Error('exportToDirectoryAndroid is only available on Android');
    }

    let cacheDir: CreateTempCacheDirectoryResult | undefined;
    try {
      const safTreeUri = await this.__pickSafDirectory(logTag);
      if (!safTreeUri) {
        return;
      }
      await this.uiAlert.showLoadingSpinner();

      const mainFileName = AttachmentExportService.ZIP_NAME;
      const [{ exists }, { exists: unfinished }] = await Promise.all(
        [mainFileName, SettingsPage.UNFINISHED_SAF_EXPORT].map((_name) =>
          this.androidNativeCalls.fileExistsSaf({
            safTreeUri: safTreeUri,
            pathComponents: [_name],
          }),
        ),
      );
      if (exists && !unfinished) {
        this.__refuseSafExport(mainFileName);
        return;
      }

      // Create a cache directory to export to. Then a native method will be
      // used to move the contents to the SAF directory afterwards.
      // This allows us to re-use the existing export logic that is common to
      // Android and iOS.
      cacheDir = await this.uiFileHelper.createTempCacheDirectory('safExport');
      await this.exportToPath(
        { path: cacheDir.path, directory: cacheDir.directory },
        false,
      );
      await this.androidNativeCalls.moveFileDirectoryToSafDirectory({
        fromDirectoryUri: cacheDir.uri,
        toSafTreeUri: safTreeUri,
      });
      this.uiAlert.showMessage(
        this.translate.instant(
          this.filesNotCopied > 0 ? 'FILES_NOT_COPIED' : 'EXPORT_COMPLETED',
          { count: this.filesNotCopied },
        ),
      );
    } catch (error) {
      const { code, data } = (error ?? {}) as {
        code?: string;
        data?: { fileName?: string };
      };
      if (code === 'FILE_EXISTS' && data?.fileName) {
        this.__refuseSafExport(data.fileName);
        return;
      }
      if (code === 'MARKER_LEFT' && data?.fileName) {
        void this.uiAlert
          .showMessage(
            this.translate.instant('FULL_EXPORT_TO_DIRECTORY_MARKER_LEFT', {
              fileName: data.fileName,
            }),
          )
          .then(() => this.__reportFilesNotCopied());
        return;
      }
      this.uiLog.error(logTag, 'Export failed', error);
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(
        'FULL_EXPORT_TO_DIRECTORY_FAILED',
        error,
      );
    } finally {
      try {
        if (cacheDir) {
          await Filesystem.rmdir({
            path: cacheDir.path,
            directory: cacheDir.directory,
            recursive: true,
          });
        }
      } catch (error) {
        this.uiLog.error(
          logTag,
          'Could not delete cache dir',
          cacheDir.path,
          '; Error',
          error,
        );
        // ignore
      }
      if (this.uiAlert.isLoadingSpinnerShown) {
        this.uiAlert.hideLoadingSpinner();
      }
    }
  }

  public async export() {
    try {
      await this.uiAlert.withLoadingSpinner(async () => {
        // Do an export to the default export location
        const defaultExportPath = {
          path: 'Download/Beanconqueror_export',
          directory: Directory.External,
        };
        await this.exportToPath(defaultExportPath, true);
      });
    } finally {
      // Also when sharing the zip was cancelled: the files are missing all the same.
      await this.__reportFilesNotCopied();
    }
  }

  /** Tells how many photos and graph files the export or import could not copy. */
  private async __reportFilesNotCopied(): Promise<void> {
    if (this.filesNotCopied > 0) {
      await this.uiAlert.showMessage(
        this.translate.instant('FILES_NOT_COPIED', {
          count: this.filesNotCopied,
        }),
      );
    }
  }

  private async exportToPath(
    exportPath: {
      path: string;
      directory: Directory;
    },
    share: boolean,
  ) {
    this.uiLog.log(
      'Starting export to directory',
      exportPath.directory,
      'in directory',
      exportPath.directory,
    );

    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.EXPORT,
    );
    this.filesNotCopied = 0;

    // Export attachment files on android because they are stored in the
    // internal storage, which is not accessible for users.
    // On iOS this is not required because the attachments are stored in the
    // documents directory and are user-accessible anyway
    if (!this.isAndroid) {
      await this.uiFileHelper.exportFile(
        {
          fileName: AttachmentExportService.ZIP_NAME,
          path: exportPath.path,
          directory: exportPath.directory,
        },
        await this.uiExportImportHelper.buildExportZIP(),
        share,
      );
      return;
    }
    const { missing } =
      await this.uiExportImportHelper.writeFullExport(exportPath);
    this.filesNotCopied = missing;
    if (share) {
      const { uri } = await Filesystem.getUri({
        path: `${exportPath.path}/${AttachmentExportService.ZIP_NAME}`,
        directory: exportPath.directory,
      });
      await Share.share({ url: uri });
    }
  }

  public excelExport(): void {
    this.uiExcel.export();
  }

  public doWeHaveBrewByWeights(_type: string): boolean {
    const allPreparations = this.uiPreparationStorage.getAllEntries();
    for (const prep of allPreparations) {
      if (
        _type === 'xenia' &&
        prep.connectedPreparationDevice.type === PreparationDeviceType.XENIA
      ) {
        return true;
      } else if (
        _type === 'sanremo' &&
        prep.connectedPreparationDevice.type ===
          PreparationDeviceType.SANREMO_YOU
      ) {
        return true;
      }
    }
  }

  public async exportBrewByWeight(_type: string) {
    await this.uiAlert.showLoadingSpinner();
    try {
      const allPreps = [];
      const allPreparations = this.uiPreparationStorage.getAllEntries();

      for (const prep of allPreparations) {
        if (
          _type === 'xenia' &&
          prep.connectedPreparationDevice.type === PreparationDeviceType.XENIA
        ) {
          allPreps.push(prep);
        } else if (
          _type === 'sanremo' &&
          prep.connectedPreparationDevice.type ===
            PreparationDeviceType.SANREMO_YOU
        ) {
          allPreps.push(prep);
        }
      }

      let allBrewsWithProfiles = [];

      if (_type === 'xenia') {
        allBrewsWithProfiles = this.uiBrewStorage
          .getAllEntries()
          .filter(
            (e) =>
              e.flow_profile !== null &&
              e.flow_profile !== undefined &&
              e.flow_profile !== '' &&
              allPreps.find(
                (pr) => pr.config.uuid === e.method_of_preparation,
              ) &&
              e.preparationDeviceBrew?.params?.brew_by_weight_active === true,
          );
      } else if (_type === 'sanremo') {
        allBrewsWithProfiles = this.uiBrewStorage
          .getAllEntries()
          .filter(
            (e) =>
              e.flow_profile !== null &&
              e.flow_profile !== undefined &&
              e.flow_profile !== '' &&
              allPreps.find(
                (pr) => pr.config.uuid === e.method_of_preparation,
              ) &&
              e.preparationDeviceBrew?.params &&
              e.preparationDeviceBrew.params.stopAtWeight > 0,
          );
      }

      const maxEntries = 200;
      // Just take 60, else the excel will be exploding.
      if (allBrewsWithProfiles.length > maxEntries) {
        allBrewsWithProfiles = allBrewsWithProfiles
          .reverse()
          .slice(0, maxEntries);
      }

      const allBrewFlows: { BREW: Brew; FLOW: BrewFlow }[] = [];
      for await (const brew of allBrewsWithProfiles) {
        const flow: BrewFlow = await this.readFlowProfile(brew);
        if (flow) {
          allBrewFlows.push({
            BREW: brew,
            FLOW: flow,
          });
        }
      }

      this.uiExcel.exportBrewByWeightsSmall(allBrewFlows);
    } catch (ex) {
      this.uiAlert.hideLoadingSpinner();
    }
  }

  public async readFlowProfile(_brew: Brew) {
    const flowProfilePath = 'brews/' + _brew.config.uuid + '_flow_profile.json';
    try {
      const jsonParsed =
        await this.uiFileHelper.readInternalJSONFile(flowProfilePath);
      return jsonParsed as BrewFlow;
    } catch (ex) {
      return null;
    }
  }

  public downloadImportExcelTemplates() {
    this.uiHelper.openExternalWebpage(
      'https://beanconqueror.gitbook.io/beanconqueror/resources/files',
    );
  }

  public async importBeansExcel(_type = 'roasted') {
    if (this.platform.is('capacitor')) {
      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.IMPORT,
      );
      this.uiLog.log('Import real data');
      const fileUri = await FilePicker.pickFiles({ limit: 1 });
      if (!fileUri.files?.[0]?.path) {
        return;
      }
      if (
        fileUri.files[0].mimeType.indexOf(
          'openxmlformats-officedocument.spreadsheetml.sheet',
        ) > 0
      ) {
        this.uiFileHelper.readFileAsUint8Array(fileUri.files[0].path).then(
          async (_arrayBuffer) => {
            if (_type === 'roasted') {
              this.uiExcel.importBeansByExcel(_arrayBuffer.buffer);
            } else {
              this.uiExcel.importGreenBeansByExcel(_arrayBuffer.buffer);
            }
          },
          () => {
            // Backup, maybe it was a .JSON?
          },
        );
      } else {
        this.uiAlert.showMessage(this.translate.instant('INVALID_FILE_FORMAT'));
      }
    } else {
      const element = document.createElement('div');
      element.innerHTML = '<input type="file" id="importBeansExcel">';
      const fileInput = element.firstChild as HTMLInputElement;

      fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        const reader = new FileReader();

        reader.onload = () => {
          const arrayBuffer = reader.result as ArrayBuffer;
          if (_type === 'roasted') {
            this.uiExcel.importBeansByExcel(arrayBuffer);
          } else {
            this.uiExcel.importGreenBeansByExcel(arrayBuffer);
          }
        };
        reader.readAsArrayBuffer(file);
      });

      fileInput.click();
    }
  }

  private async _importFiles(
    _storedData:
      | Bean[]
      | Brew[]
      | Preparation[]
      | Mill[]
      | GreenBean[]
      | RoastingMachine[]
      | Water[],
    _importDirectory: string,
  ) {
    for (const entry of _storedData) {
      for (const attachment of entry.attachments) {
        await this._importFile(attachment, _importDirectory);
      }
    }
  }

  private async _importFlowProfileFiles(
    _storedData: Brew[],
    _importDirectory: string,
  ) {
    for (const entry of _storedData) {
      if (entry.flow_profile && entry.flow_profile.length) {
        await this._importFile(entry.getGraphPath(), _importDirectory);
      }
      if (entry.reference_flow_profile) {
        if (
          entry.reference_flow_profile.type ===
          REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH
        ) {
          /*If we have an imported graph, the uuid, is used with the importedGraph folder, because else we would not been able to store those graphs coming from e.g. visualizer.*/
          /** Making a new object for this seems to be like totaly overdrived **/
          await this._importFile(
            entry.getGraphPath(BREW_GRAPH_TYPE.IMPORTED_GRAPH),
            _importDirectory,
          );
        }
      }
    }
  }

  private async _importGraphProfileFiles(
    _storedData: Graph[],
    _importDirectory: string,
  ) {
    for (const entry of _storedData) {
      if (entry.flow_profile) {
        await this._importFile(entry.flow_profile, _importDirectory);
      }
    }
  }

  private async _importBaristamodeFlowProfileFiles(
    _storedData: BaristamodeBrew[],
    _importDirectory: string,
  ) {
    for (const entry of _storedData) {
      if (entry.flow_profile && entry.flow_profile.length) {
        await this._importFile(entry.getGraphPath(), _importDirectory);
      }
    }
  }

  private async _importFile(
    internalPathToImportTo: string,
    importDirectory: string,
  ) {
    try {
      internalPathToImportTo = this.uiFileHelper.normalizeFileName(
        internalPathToImportTo,
      );

      const fileToImport = importDirectory + '/' + internalPathToImportTo;
      const fileToImportExists = await this.uiFileHelper.fileExists({
        path: fileToImport,
      });
      if (!fileToImportExists) {
        // An automatic backup holds only the ZIP: the photos it names are
        // still in the app, and only a file missing there too is lost.
        if (
          await this.uiFileHelper.fileExists({
            path: internalPathToImportTo,
            directory: this.uiFileHelper.getDataDirectory(),
          })
        ) {
          this.uiLog.info(
            'File to import with internal path',
            internalPathToImportTo,
            'is not in the backup, the app still has it',
          );
          return;
        }
        this.uiLog.error(
          'File to import with internal path',
          internalPathToImportTo,
          'does not exist at',
          fileToImport,
          '; Skipping import.',
        );
        this.filesNotCopied++;
        // Just give up and try to import the other files
        return;
      }

      this.uiLog.info(
        'Importing to internal path',
        internalPathToImportTo,
        'from',
        fileToImport,
      );
      await this.uiFileHelper.makeParentDirsInternal(internalPathToImportTo);
      await Filesystem.copy({
        from: fileToImport,
        to: internalPathToImportTo,
        toDirectory: this.uiFileHelper.getDataDirectory(),
      });
    } catch (error) {
      // We never want to throw from this method. We always want to try importing
      // all the other files, so this global catch is important
      this.uiLog.error(
        'Import file error for file',
        internalPathToImportTo,
        'in path',
        importDirectory,
        '; Error:',
        error,
      );
      this.filesNotCopied++;
    }
  }

  /** Tells why the chosen file is not imported, before anything is asked. */
  private async __refuseImport(
    _messageKey: string,
    _problem: string,
  ): Promise<void> {
    this.uiLog.error(`Import - refused: ${_problem}`);
    await this.uiAlert.hideLoadingSpinner();
    await this.uiAlert.showMessageWithDetails(_messageKey, _problem);
  }

  /**
   * `_fileName` is the name of the backup file chosen, which the note about
   * the import keeps (UIExportImportHelper.importBackup).
   */
  private async __importJSON(
    _parsedJSON: any,
    _importDirectory: string,
    _fileName: string,
  ) {
    const formatProblem = backupFormatProblem(_parsedJSON);
    if (formatProblem !== null) {
      await this.__refuseImport('IMPORT_NOT_A_BACKUP', formatProblem);
      return;
    }
    try {
      const parsedContent = _parsedJSON;
      this.uiLog.log('Parsed import data successfully');
      const isIOS: boolean = this.platform.is('ios');
      // Set empty arrays if not existing.
      if (!parsedContent[this.uiPreparationStorage.getDBPath()]) {
        parsedContent[this.uiPreparationStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiBeanStorage.getDBPath()]) {
        parsedContent[this.uiBeanStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiBrewStorage.getDBPath()]) {
        parsedContent[this.uiBrewStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiSettingsStorage.getDBPath()]) {
        parsedContent[this.uiSettingsStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiRoastingMachineStorage.getDBPath()]) {
        parsedContent[this.uiRoastingMachineStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiGreenBeanStorage.getDBPath()]) {
        parsedContent[this.uiGreenBeanStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiWaterStorage.getDBPath()]) {
        parsedContent[this.uiWaterStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiVersionStorage.getDBPath()]) {
        parsedContent[this.uiVersionStorage.getDBPath()] = [];
      }
      if (!parsedContent[this.uiGraphStorage.getDBPath()]) {
        parsedContent[this.uiGraphStorage.getDBPath()] = [];
      }
      if (
        !parsedContent[this.uiPreparationStorage.getDBPath()] ||
        !parsedContent[this.uiBeanStorage.getDBPath()] ||
        !parsedContent[this.uiBrewStorage.getDBPath()] ||
        !parsedContent[this.uiSettingsStorage.getDBPath()]
      ) {
        await this.uiAlert.showMessage(
          this.translate.instant('INVALID_FILE_DATA'),
        );
        return;
      }

      this.uiLog.log('All data existing');
      this.__cleanupImportSettingsData(
        parsedContent[this.uiSettingsStorage.getDBPath()][0],
      );

      // When exporting the value is a number, when importing it needs to be  a string.
      parsedContent.SETTINGS[0].brew_view =
        parsedContent.SETTINGS[0].brew_view + '';
      this.uiLog.log('Cleaned all data');
      if (parsedContent.SETTINGS[0].brew_order?.before === undefined) {
        this.uiLog.log('Old brew order structure');
        // Breaking change, we need to throw away the old order types by import
        parsedContent.SETTINGS[0].brew_order = this.uiHelper.copyData(
          new Settings().brew_order,
        );
      }

      if (!(await this.__confirmImport())) {
        return;
      }
      await this.uiAlert.showLoadingSpinner();
      // A failure after the data was stored must not say that no data was
      // changed, or the file may be imported again.
      let phase = 'storing' as 'storing' | 'reloading' | 'reported';
      try {
        const _data = await this.storeHub.reload(async () => {
          const imported = await this.uiExportImportHelper.importBackup(
            parsedContent,
            'import',
            _fileName,
          );
          if (imported.BACKUP === false) {
            phase = 'reloading';
            await this.__reinitializeStorages();
          }
          return imported;
        });
        if (_data.BACKUP === false) {
          // Show loadingspinner again, because the reintializestorages hides it.
          await this.uiAlert.showLoadingSpinner();
          this.uiAnalytics.disableTracking();
          this.__initializeSettings();

          this.filesNotCopied = 0;
          if (!isIOS && this.platform.is('capacitor')) {
            const brewsData = this.uiBrewStorage.getAllEntries();
            const importAttachmentCollections = [
              brewsData,
              this.uiBeanStorage.getAllEntries(),
              this.uiPreparationStorage.getAllEntries(),
              this.uiMillStorage.getAllEntries(),
              this.uiGreenBeanStorage.getAllEntries(),
              this.uiRoastingMachineStorage.getAllEntries(),
              this.uiWaterStorage.getAllEntries(),
            ];

            for (const collection of importAttachmentCollections) {
              await this._importFiles(collection, _importDirectory);
            }

            await this._importFlowProfileFiles(brewsData, _importDirectory);

            const graphData = this.uiGraphStorage.getAllEntries();
            await this._importGraphProfileFiles(graphData, _importDirectory);

            const baristamodeBrewsData =
              this.uiBaristamodeBrewStorage.getAllEntries();
            await this._importBaristamodeFlowProfileFiles(
              baristamodeBrewsData,
              _importDirectory,
            );
          }

          await this.__addStandardMillAfterImport();
          this.setLanguage();

          if (
            this.settings.brew_rating_steps === null ||
            this.settings.brew_rating_steps === undefined
          ) {
            this.settings.brew_rating_steps = 1;
          }
          if (
            this.settings.bean_rating_steps === null ||
            this.settings.bean_rating_steps === undefined
          ) {
            this.settings.bean_rating_steps = 1;
          }
          this.settings.resetFilter();

          await this.uiSettingsStorage.saveSettings(this.settings);
          // Re-apply current theme after importing, as the import might contain
          // a theme setting different from the old one.
          await this.themeService.adjustTheme();

          await this.uiAlert.hideLoadingSpinner();
          await this.uiAlert.showMessage(
            this.translate.instant('IMPORT_SUCCESSFULLY'),
          );
          phase = 'reported';
          await this.__reportFilesNotCopied();
          if (this.settings.matomo_analytics === undefined) {
            await this.showAnalyticsInformation();
          } else {
            this.uiAnalytics.enableTracking();
          }
        } else {
          await this.uiAlert.hideLoadingSpinner();
          await this.uiAlert.showMessageWithDetails(
            'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
            _data.cause,
          );
        }
      } catch (error) {
        this.uiLog.error('Error during import', error);
        await this.uiAlert.hideLoadingSpinner();
        if (phase === 'reported') {
          // The data is loaded and the success was shown already.
          return;
        }
        let message = 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED';
        if (phase === 'reloading') {
          message = 'IMPORT_STORED_RELOAD_FAILED';
        } else if (error instanceof PreImportBackupError) {
          message = 'PRE_IMPORT_BACKUP_FAILED';
        } else if (error instanceof ImportNotRolledBackError) {
          message = error.messageKey;
        }
        await this.uiAlert.showMessageWithDetails(
          message,
          importFailureCause(error),
        );
      }
    } catch (ex) {
      this.uiLog.error('Import - invalid file data', ex);
      await this.uiAlert.showMessageWithDetails('INVALID_FILE_DATA', ex);
    }
  }

  /**
   * An import replaces all data, so it is confirmed first. The question
   * says where the current data is saved before (see
   * UIExportImportHelper.importBackup), or that nothing is saved in the
   * browser.
   */
  private async __confirmImport(): Promise<boolean> {
    // Reading the file may have shown the spinner; no spinner while the
    // question waits for an answer.
    await this.uiAlert.hideLoadingSpinner();
    const choice = await this.uiAlert.showConfirm(
      this.uiExportImportHelper.savesBackupBeforeImport()
        ? 'PRE_IMPORT_BACKUP_HINT'
        : 'PRE_IMPORT_BACKUP_HINT_BROWSER',
      'IMPORT_REPLACE_ALL_DATA_QUESTION',
      true,
    );
    return choice === 'YES';
  }

  /**
   * Imported brews need a mill. Pointing them at the standard mill is a
   * correction made by the app, not a user change, so the imported entries
   * keep the change info they came with.
   */
  private async __addStandardMillAfterImport(): Promise<void> {
    if (!(await this.brewReferences.addStandardMill())) {
      this.uiLog.error('Import - brews not pointed at the standard mill');
    }
  }

  private __initializeSettings(): void {
    this.settings = this.uiSettingsStorage.getSettings();
  }

  /**
   * Reads every collection again after the stored data was replaced, also
   * after one that could not be read: one left with the entries from before
   * would store them over the new ones with its next write. Rejects when one
   * could not be read.
   */
  private async __reinitializeStorages(): Promise<any> {
    const notRead: string[] = [];
    for (const storage of [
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
    ]) {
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

    // Wait for every necessary service to be ready before starting the app
    // Settings and version, will create a new object on start, so we need to wait for this in the end.
    const beanStorageReadyCallback = this.uiBeanStorage.storageReady();
    const preparationStorageReadyCallback =
      this.uiPreparationStorage.storageReady();
    const uiSettingsStorageReadyCallback =
      this.uiSettingsStorage.storageReady();
    const brewStorageReadyCallback = this.uiBrewStorage.storageReady();
    const millStorageReadyCallback = this.uiMillStorage.storageReady();
    const versionStorageReadyCallback = this.uiVersionStorage.storageReady();
    const greenBeanStorageCallback = this.uiGreenBeanStorage.storageReady();
    const roastingMachineStorageCallback =
      this.uiRoastingMachineStorage.storageReady();
    const waterStorageCallback = this.uiWaterStorage.storageReady();
    const graphStorageCallback = this.uiGraphStorage.storageReady();
    const baristamodeBrewStorageCallback =
      this.uiBaristamodeBrewStorage.storageReady();

    await Promise.all([
      beanStorageReadyCallback,
      preparationStorageReadyCallback,
      brewStorageReadyCallback,
      uiSettingsStorageReadyCallback,
      millStorageReadyCallback,
      versionStorageReadyCallback,
      greenBeanStorageCallback,
      roastingMachineStorageCallback,
      waterStorageCallback,
      graphStorageCallback,
      baristamodeBrewStorageCallback,
    ]);
    await this.uiUpdate.checkUpdate(true);
  }
}

export default SettingsPage;
