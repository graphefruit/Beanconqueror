import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  inject,
  ViewChild,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

import {
  IonApp,
  IonRouterOutlet,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';

import { App } from '@capacitor/app';
import { SystemBars } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { Animation, StatusBar, Style } from '@capacitor/status-bar';
import { TranslateService } from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';
import moment from 'moment';
import { filter } from 'rxjs/operators';
import { register } from 'swiper/element/bundle';

import { Bean } from '../classes/bean/bean';
import { BrewInstanceHelper } from '../classes/brew/brew';
import {
  BluetoothTypes,
  Logger,
  PressureType,
  RefractometerType,
  ScaleType,
  sleep,
  TemperatureType,
} from '../classes/devices';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { Settings } from '../classes/settings/settings';
import { storedOrReported } from '../classes/storedOrReported';
import { Water } from '../classes/water/water';
import SettingsTracking from '../data/tracking/settingsTracking';
import STARTUP_TRACKING from '../data/tracking/startupTracking';
import TrackContentImpression from '../data/tracking/trackContentImpression/trackContentImpression';
import { STARTUP_VIEW_ENUM } from '../enums/settings/startupView';
import { environment } from '../environments/environment';
import { beanconquerorIcons } from '../generated/icon-registry';
import { KnownDeviceKind } from '../interfaces/settings/iKnownBluetoothDevice';
import { QuickAction } from '../native/quick-action-plugin';
import { AnalyticsPopoverComponent } from '../popover/analytics-popover/analytics-popover.component';
import { PleaseActivateAnalyticsPopoverComponent } from '../popover/please-activate-analytics-popover/please-activate-analytics-popover.component';
import { WelcomePopoverComponent } from '../popover/welcome-popover/welcome-popover.component';
import { ChartTextAlternative } from '../services/a11y/chart-text-alternative.service';
import { IonicLabelsService } from '../services/a11y/ionic-labels.service';
import { OverlayStackA11yService } from '../services/a11y/overlay-stack-a11y.service';
import { PageFocusService } from '../services/a11y/page-focus.service';
import { ReducedMotion } from '../services/a11y/reduced-motion.service';
import { AndroidPlatformService } from '../services/androidPlatform/android-platform.service';
import { AttachmentManifestService } from '../services/attachmentManifest/attachment-manifest.service';
import { BrewReferencesService } from '../services/brewReferences/brew-references.service';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { DataUpdateSignal } from '../services/dataUpdates/data-update-rules';
import { DeletionJournalService } from '../services/deletionJournal/deletion-journal.service';
import { DeviceIdentityService } from '../services/deviceIdentity/device-identity.service';
import { DocumentLanguageService } from '../services/documentLanguage/document-language.service';
import { HapticService } from '../services/hapticService/haptic.service';
import { IntentHandlerService } from '../services/intentHandler/intent-handler.service';
import { IosPlatformService } from '../services/iosPlatform/ios-platform.service';
import {
  isQuickActionType,
  QuickActionService,
} from '../services/quickAction/quick-action.service';
import { TabletLayoutService } from '../services/tabletLayout/tablet-layout.service';
import { OverlayBackdrop } from '../services/theme/overlay-backdrop.service';
import { ThemeService } from '../services/theme/theme.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIExportImportHelper } from '../services/uiExportImportHelper';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIGraphStorage } from '../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../services/uiGreenBeanStorage';
import { UIHelper } from '../services/uiHelper';
import { UILog } from '../services/uiLog';
import { UIMillStorage } from '../services/uiMillStorage';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../services/uiSettingsStorage';
import { UIStorage } from '../services/uiStorage';
import { UIUpdate } from '../services/uiUpdate';
import { UiVersionStorage } from '../services/uiVersionStorage';
import { UIVesselStorage } from '../services/uiVesselStorage';
import { UIWaterStorage } from '../services/uiWaterStorage';
import {
  StartupTarget,
  startupTarget,
} from '../stores/baristamode/barista-rules';
import { DeleteCommands } from '../stores/delete-commands';
import { DeviceState } from '../stores/devices/device-state';
import {
  ConnectedDevice,
  recordConnected,
} from '../stores/settings/known-device-rules';
import {
  differentRoles,
  readSetups,
  scaleOnStart,
  scaleTypeOf,
  setupValues,
} from '../stores/settings/scale-role-rules';
import { SettingsStore } from '../stores/settings/settings.store';
import { preparationMachineLink } from './preparation/preparation-detail-page/preparation-detail-link';

declare var window;

register();

/** After this a start view that is still loading counts as failed. */
const STARTUP_VIEW_TIMEOUT_MS = 15000;

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent implements AfterViewInit {
  private readonly router = inject(Router);
  platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBaristamodeBrewStorage = inject(UIBaristamodeBrewStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  private _translate = inject(TranslateService);
  private readonly documentLanguage = inject(DocumentLanguageService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly overlayBackdrop = inject(OverlayBackdrop);
  private readonly overlayStackA11y = inject(OverlayStackA11yService);
  private readonly ionicLabels = inject(IonicLabelsService);
  private readonly chartTextAlternative = inject(ChartTextAlternative);
  private readonly pageFocus = inject(PageFocusService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly navCtrl = inject(NavController);
  private readonly uiUpdate = inject(UIUpdate);
  private readonly brewReferences = inject(BrewReferencesService);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly intentHandlerService = inject(IntentHandlerService);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiVesselStorage = inject(UIVesselStorage);
  private readonly quickActions = inject(QuickActionService);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiStorage = inject(UIStorage);
  private readonly deviceIdentity = inject(DeviceIdentityService);
  private readonly deletionJournal = inject(DeletionJournalService);
  private readonly attachmentManifest = inject(AttachmentManifestService);
  private readonly androidPlatformService = inject(AndroidPlatformService);
  private readonly iosPlatformService = inject(IosPlatformService);
  private readonly themeService = inject(ThemeService);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly settingsStore = inject(SettingsStore);
  private readonly deviceState = inject(DeviceState);
  // Created at start so the first page change already heeds "reduce motion".
  private readonly reducedMotion = inject(ReducedMotion);
  // Created at start so Ionic's own haptics follow the app's setting.
  private readonly haptics = inject(HapticService);

  @ViewChild(IonRouterOutlet, { static: false })
  public routerOutlet: IonRouterOutlet;

  constructor() {
    this.documentLanguage.start();
    this.tabletLayout.start();
    this.overlayBackdrop.start();
    this.overlayStackA11y.start();
    this.ionicLabels.start();
    this.chartTextAlternative.start();
    this.pageFocus.start();
    // Dont remove androidPlatformService && iosPlatformservice, we need to initialize it via constructor
    try {
      // Touch DB Factory to make sure, it is properly initialized even on iOS 14.6
      const _db = window.indexedDB;
    } catch (ex) {}

    this.intentHandlerService.attachOnHandleOpenUrl();

    // We do want to add all the paths to the custom icons though
    this.addAllCustomIcons();
  }

  private addAllCustomIcons() {
    // Add all custom icons here so we don't have to bother with them in other components.
    // This isn't too bad for the bundle size as we only add the path to the custom icons
    // anyway. This is different from the default ionicons, which are inlined into the
    // module exports.
    const customIcons: Record<string, string> = {};
    for (const icon of beanconquerorIcons) {
      customIcons[icon.name] = `/assets/custom-ion-icons/${icon.path}`;
    }
    addIcons(customIcons);
  }

  public ngOnInit() {
    this.themeService.initializeBeforeAppReady();
  }

  public ngAfterViewInit(): void {
    this.uiLog.log('Platform ready, init app');
    // Not awaited: the start does not wait for the earlier log to be read.
    void this.uiLog.startFileLog();

    Chart.register(...registerables);
    this.__appReady();
  }

  private __appReady(): void {
    this.uiLog.log(`App Ready, wait for Platform ready`);
    this.platform.ready().then(async () => {
      try {
        await SplashScreen.hide();
      } catch (ex) {}

      await this.uiStorage.init();
      if (this.platform.is('capacitor')) {
        // Before anything else reads the database, which would wait in the
        // database dialog that offers no backup.
        await this.uiExportImportHelper.checkDatabaseReadable();
      }
      try {
        // Before any entry can be written, so changes know their device.
        await this.deviceIdentity.initialize();
      } catch (ex) {
        this.uiLog.info('Device id could not be initialized');
      }
      // Not awaited: the start does not wait for the deletion journal, a
      // deletion waits for it by itself. It never rejects.
      void this.deletionJournal.initialize();
      try {
        const deviceInfo = await Device.getInfo();
        // #285 - Add more device loggings
        this.uiLog.log(`Device-Model: ${deviceInfo.model}`);
        this.uiLog.log(`Manufacturer: ${deviceInfo.manufacturer}`);
        this.uiLog.log(`Platform: ${deviceInfo.platform}`);
        this.uiLog.log(`Version: ${deviceInfo.osVersion}`);
        this.uiLog.log(`WebView version: ${deviceInfo.webViewVersion}`);

        if (this.platform.is('capacitor')) {
          const versionCode = (await App.getInfo()).version;
          this.uiLog.log(`App-Version: ${versionCode}`);
          this.uiLog.log(
            `Storage-Driver: ${this.uiStorage.getStorage().driver}`,
          );
        }
      } catch (ex) {}

      // Track page views on route changes
      this.router.events
        .pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe((event: NavigationEnd) => {
          try {
            const pageName = this.getPageNameFromUrl(event.urlAfterRedirects);
            this.uiAnalytics.trackPage(pageName);
          } catch (ex) {}
        });

      try {
        Logger.attachOnLog().subscribe((_msg) => {
          if (_msg.type === 'LOG') {
            this.uiLog.log(_msg.log);
          }
          if (_msg.type === 'INFO') {
            this.uiLog.info(_msg.log);
          }
          if (_msg.type === 'ERROR') {
            this.uiLog.error(_msg.log);
          }
          if (_msg.type === 'DEBUG') {
            this.uiLog.debug(_msg.log);
          }
        });
      } catch (ex) {}

      if (this.platform.is('capacitor')) {
        // Okay, so the platform is ready and our plugins are available.
        // Here you can do any higher level native things you might need.
        // #7
        await StatusBar.show({ animation: Animation.None });
        const statusBarStyle = Style.Default;
        await StatusBar.setStyle({ style: statusBarStyle });
        await SystemBars.setAnimation({ animation: 'NONE' });
        if (this.platform.is('ios')) {
          await Keyboard.setAccessoryBarVisible({ isVisible: true });
        }
      }
      if (environment.production === true) {
        // When we're in cordova, disable the log messages
        this.uiLog.disable();
      }
      Logger.disableLog();

      if (this.platform.is('ios')) {
        // A quick action that started the app is kept natively until this listener exists.
        void QuickAction.addListener('quickAction', ({ type }) => {
          void this.handleQuickAction(type);
        });
      }

      if (this.platform.is('capacitor')) {
        // Not awaited, it never rejects. Only the own folder: the cache also
        // holds the folders of imports and exports.
        void this.uiFileHelper.clearShareDirectory();
        try {
          await this.uiExportImportHelper.checkBackup();
        } catch (ex) {}
        if (this.uiAlert.isLoadingSpinnerShown()) {
          this.uiAlert.hideLoadingSpinner();
        }
      }

      try {
        await this.uiBeanStorage.initializeStorage();
        await this.uiPreparationStorage.initializeStorage();
        await this.uiSettingsStorage.initializeStorage();
        await this.uiBrewStorage.initializeStorage();
        await this.uiMillStorage.initializeStorage();
        await this.uiVersionStorage.initializeStorage();
        await this.uiGreenBeanStorage.initializeStorage();
        await this.uiRoastingMachineStorage.initializeStorage();
        await this.uiWaterStorage.initializeStorage();
        await this.uiVesselStorage.initializeStorage();
        await this.uiGraphStorage.initializeStorage();
        await this.uiBaristamodeBrewStorage.initializeStorage();

        // Wait for every necessary service to be ready before starting the app
        // Settings and version, will create a new object on start, so we need to wait for this in the end.
        const beanStorageReadyCallback = this.uiBeanStorage.storageReady();
        const preparationStorageReadyCallback =
          this.uiPreparationStorage.storageReady();
        const uiSettingsStorageReadyCallback =
          this.uiSettingsStorage.storageReady();
        const brewStorageReadyCallback = this.uiBrewStorage.storageReady();
        const millStorageReadyCallback = this.uiMillStorage.storageReady();
        const versionStorageReadyCallback =
          this.uiVersionStorage.storageReady();
        const greenBeanStorageCallback = this.uiGreenBeanStorage.storageReady();
        const roastingMachineStorageCallback =
          this.uiRoastingMachineStorage.storageReady();
        const waterStorageCallback = this.uiWaterStorage.storageReady();
        const vesselStorageCallback = this.uiVesselStorage.storageReady();
        const graphStorageCallback = this.uiGraphStorage.storageReady();
        const baristamodeBrewStorageCallback =
          this.uiBaristamodeBrewStorage.storageReady();

        Promise.all([
          beanStorageReadyCallback,
          preparationStorageReadyCallback,
          brewStorageReadyCallback,
          uiSettingsStorageReadyCallback,
          millStorageReadyCallback,
          versionStorageReadyCallback,
          greenBeanStorageCallback,
          roastingMachineStorageCallback,
          waterStorageCallback,
          vesselStorageCallback,
          graphStorageCallback,
          baristamodeBrewStorageCallback,
        ]).then(
          () => this.__finishStart(),
          async () => {
            await this.uiAlert.showAppShetItSelfMessage();
            this.uiLog.error('App finished loading, but errors occured');
          },
        );
      } catch (ex) {
        await this.uiAlert.showAppShetItSelfMessage();
        this.uiLog.error('App finished loading, but errors occured');
      }
    });
  }

  /**
   * The start once every collection is read. A step that fails is reported,
   * and the app still gets ready: every route waits for that (app.routes.ts),
   * so the screen would stay white.
   */
  private async __finishStart(): Promise<void> {
    let failed = false;
    try {
      this.uiLog.log('App finished loading');
      this.uiExportImportHelper.allCollectionsRead();
      // The data updates can show a message, which is then in the
      // language of the app.
      await this.__useDeviceLanguage();
      const dataUpdate = await this.__checkUpdate();
      this.brewReferences.logMissingReferences();
      // After the data updates, which can still change uuids.
      await this.deleteCommands.finishInterrupted();
      await this.__initApp(dataUpdate);
    } catch (ex) {
      failed = true;
      this.uiLog.error('App could not finish starting', ex);
    } finally {
      this.uiHelper.setAppReady(1);
    }
    void this.__checkStartupView();
    try {
      // Not awaited: builds in the background after the app is ready.
      void this.attachmentManifest.start();
    } catch {
      this.uiLog.info('Attachment manifest could not be started');
    }
    if (failed) {
      await this.uiAlert.showAppShetItSelfMessage();
    }
  }

  /**
   * Extract page name from URL for tracking
   * @param url The URL to process
   * @returns Formatted page name
   */
  private getPageNameFromUrl(url: string): string {
    // Remove leading slash and query parameters
    let pageName = url.split('?')[0];
    if (pageName.startsWith('/')) {
      pageName = pageName.substring(1);
    }

    // Format empty path as 'Home'
    if (!pageName) {
      return 'Home';
    }

    // Convert kebab-case to readable format with capitalization
    return pageName
      .split('/')
      .map((segment) =>
        segment
          .split('-')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' '),
      )
      .join(' - ');
  }

  private async __checkUpdate(): Promise<DataUpdateSignal | undefined> {
    try {
      return await this.uiUpdate.checkUpdate();
    } catch {
      return undefined;
    }
  }

  /**
   * A language that cannot be set must not stop the start: the data updates
   * and an interrupted delete still have to run before the app gets ready.
   */
  private async __useDeviceLanguage(): Promise<void> {
    try {
      await this.__setDeviceLanguage();
    } catch (ex) {
      this.uiLog.error('Language could not be set, using English', ex);
      moment.locale('en');
      await this._translate
        .use('en')
        .toPromise()
        .catch((enEx) =>
          this.uiLog.error('English texts could not be loaded', enEx),
        );
    }
  }

  private async __setDeviceLanguage(): Promise<void> {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    if (this.platform.is('capacitor')) {
      try {
        this.uiLog.info('Its a mobile device, try to set language now');

        if (
          settings.language === null ||
          settings.language === undefined ||
          settings.language === ''
        ) {
          try {
            // Run other functions after getting device default lang
            const normalizedSystemLanguage = navigator.language
              .toLowerCase()
              .replace('_', '-');
            this.uiLog.log(
              `Found system language: ${normalizedSystemLanguage}`,
            );
            const systemLanguage = normalizedSystemLanguage.split('-')[0];

            let settingLanguage: string;
            if (
              normalizedSystemLanguage.startsWith('zh-tw') ||
              normalizedSystemLanguage.includes('-hant')
            ) {
              settingLanguage = 'zh_TW';
            } else if (systemLanguage === 'de') {
              settingLanguage = 'de';
            } else if (systemLanguage === 'es') {
              settingLanguage = 'es';
            } else if (systemLanguage === 'tr') {
              settingLanguage = 'tr';
            } else if (systemLanguage === 'zh') {
              settingLanguage = 'zh';
            } else if (systemLanguage === 'fr') {
              settingLanguage = 'fr';
            } else if (systemLanguage === 'id') {
              settingLanguage = 'id';
            } else if (systemLanguage === 'nl') {
              settingLanguage = 'nl';
            } else if (systemLanguage === 'no') {
              settingLanguage = 'no';
            } else if (systemLanguage === 'pt') {
              settingLanguage = 'pt';
            } else if (systemLanguage === 'el') {
              settingLanguage = 'el';
            } else if (systemLanguage === 'cs') {
              settingLanguage = 'cs';
            } else if (systemLanguage === 'ja') {
              settingLanguage = 'ja';
            } else {
              settingLanguage = 'en';
            }
            this.uiLog.log(`Setting language: ${settingLanguage}`);
            await this._translate.use(settingLanguage).toPromise();
            this.uiHelper.setMomentLocale(settingLanguage);
            await this.__saveLanguage(settingLanguage);
          } catch (ex) {
            this.uiLog.error('Exception occured when setting language', ex);
            await this._translate.use('en').toPromise();
            moment.locale('en');
          }
        } else {
          this.uiLog.info('Language settings already existing, set language');
          const settingLanguage: string = settings.language;
          this.uiLog.log(`Setting language: ${settingLanguage}`);
          await this._translate.use(settingLanguage).toPromise();
          this.uiHelper.setMomentLocale(settingLanguage);
        }
      } catch (ex) {
        this.uiLog.error('Exception occured when setting language', ex);
        await this._translate.use('en').toPromise();
        moment.locale('en');
        await this.__saveLanguage('en');
      }
    } else {
      this.uiLog.info(
        'Cant set language for device, because no cordova device',
      );
      if (
        settings.language !== null &&
        settings.language !== undefined &&
        settings.language !== ''
      ) {
        this.uiLog.info(`Set language from settings: ${settings.language}`);
        await this._translate.use(settings.language).toPromise();
        this.uiHelper.setMomentLocale(settings.language);
      } else {
        this.uiLog.info(
          `Set default language from settings, because no settings set: en `,
        );
        await this._translate.use('en').toPromise();
        this.uiHelper.setMomentLocale('en');
        await this.__saveLanguage('en');
      }
    }
  }

  /**
   * After the language is in use, so that a message on a failure is in it.
   * Not saved, the language is looked up again at the next start.
   */
  private __saveLanguage(_language: string): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.settingsStore.update((draft) => {
        draft.language = _language;
      }),
    );
  }

  /** Opens the chosen start view, Home with a message if it does not open. */
  private async __checkStartupView() {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    if (settings.startup_view !== STARTUP_VIEW_ENUM.HOME_PAGE) {
      this.uiAnalytics.trackEvent(
        STARTUP_TRACKING.TITLE,
        STARTUP_TRACKING.ACTIONS.STARTUP_VIEW.CATEGORY,
        settings.startup_view,
      );
    }
    const target = startupTarget(
      settings.startup_view,
      this.uiPreparationStorage.getAllEntries(),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), STARTUP_VIEW_TIMEOUT_MS);
    });
    let opened: boolean;
    try {
      opened = await Promise.race([
        // false means a later navigation took over, which is not a failure.
        this.router
          .navigate(this.__startupPath(target), { replaceUrl: true })
          .then(() => true),
        tooLate,
      ]);
    } catch (ex) {
      this.uiLog.error(`Start view could not be opened: ${ex}`);
      opened = false;
    } finally {
      clearTimeout(timer);
    }
    if (!opened) {
      this.uiLog.error('Start view did not open, Home is shown instead');
      await this.router.navigate(['/home/dashboard'], { replaceUrl: true });
      void this.uiAlert.showMessage(
        'STARTUP_VIEW_NOT_OPENED',
        undefined,
        undefined,
        true,
      );
      return;
    }
    if (target.view === STARTUP_VIEW_ENUM.ADD_BREW) {
      await this.__trackNewBrew();
    }
  }

  private __startupPath(target: StartupTarget): string[] {
    switch (target.view) {
      case STARTUP_VIEW_ENUM.SANREMO_YOU:
        return preparationMachineLink(target.preparation);
      case STARTUP_VIEW_ENUM.BREW_PAGE:
      case STARTUP_VIEW_ENUM.ADD_BREW:
        return ['/home/brews'];
      case STARTUP_VIEW_ENUM.BEANS_PAGE:
        return ['/home/beans'];
      default:
        return ['/home/dashboard'];
    }
  }

  private async __initApp(_dataUpdate: DataUpdateSignal | undefined) {
    this.__registerBack();

    await this.uiAnalytics.initializeTracking();
    await this.themeService.initialize();
    await this.__checkWelcomePage();
    await this.__checkAnalyticsInformationPage();
    await this.uiUpdate.checkUpdateScreen();

    await this.__checkPleaseActivateAnalyticsPage();

    // #281 - Connect smartscale before checking the startup view
    this.deviceState.setStartConnectionRunning(true);
    setTimeout(() => {
      // Just connect after 5 seconds, to get some time, and maybe handle all the connection errors
      void this.__connectSavedDevicesAtStart();
    }, 3000);

    const settings = this.uiSettingsStorage.getSettings();

    this.uiAnalytics.trackEvent(
      SettingsTracking.TITLE,
      SettingsTracking.ACTIONS.USED_LANGUAGE,
      settings.language,
    );
    if (_dataUpdate !== undefined) {
      this.uiAnalytics.trackEvent(
        STARTUP_TRACKING.TITLE,
        STARTUP_TRACKING.ACTIONS.DATA_UPDATE.CATEGORY,
        _dataUpdate,
      );
    }
    if (settings.bluetooth_log) {
      Logger.enableLog();
    } else {
      Logger.disableLog();
    }

    //this.__instanceAppRating();
    this.__attachOnDevicePause();
    this.__attachOnDeviceResume();

    BrewInstanceHelper.forgetOnChange({
      beans: this.uiBeanStorage,
      mills: this.uiMillStorage,
      preparations: this.uiPreparationStorage,
      waters: this.uiWaterStorage,
      vessels: this.uiVesselStorage,
    });

    await this.initialDataTrackings();
  }

  /** The start connection: a scan for the saved devices first, then their connections. */
  private async __connectSavedDevicesAtStart() {
    this.deviceState.setStartConnectionRunning(true);
    try {
      if (this.platform.is('ios')) {
        const checkDevices = this.uiSettingsStorage.getSettings();
        const pressure_id: string = checkDevices.pressure_id;
        const temperature_id: string = checkDevices.temperature_id;
        const scale_id: string = checkDevices.scale_id;
        const refractometer_id: string = checkDevices.refractometer_id;
        // If one of these is there, enable bluetooth
        if (pressure_id || temperature_id || scale_id || refractometer_id) {
          await this.bleManager.enableIOSBluetooth();
        }
      } else {
        // await this.bleManager.enableBLE();
      }
      await this.__checkBluetoothDevices();
      await sleep(500);
      this.__connectPressureDevice(true);
      this.__connectSmartScale(true);
      this.__connectTemperatureDevice(true);
      this.__connectRefractometerDevice(true);
    } finally {
      this.deviceState.setStartConnectionRunning(false);
    }
  }

  private async __checkBluetoothDevices() {
    const settings = this.uiSettingsStorage.getSettings();

    const pressure_id: string = settings.pressure_id;
    const temperature_id: string = settings.temperature_id;

    const searchIds: Array<any> = [];

    const scale_id: string = this.__startScale().id;

    const refractometer_id: string = settings.refractometer_id;

    let isAndroidAndPressureDevice: boolean = false;
    if (this.platform.is('android') && pressure_id) {
      isAndroidAndPressureDevice = true;
      // Try to find the pressure device firstly, and then we scall for the rest.
      await this.bleManager.findDeviceWithDirectId(pressure_id, 6000);
    }
    if (scale_id) {
      searchIds.push(scale_id);
    }
    if (pressure_id && isAndroidAndPressureDevice === false) {
      searchIds.push(pressure_id);
    }
    if (temperature_id && !this.platform.is('android')) {
      searchIds.push(temperature_id);
    }
    if (refractometer_id && !this.platform.is('android')) {
      searchIds.push(refractometer_id);
    }
    try {
      if (searchIds.length > 0) {
        // Just search if we raly got id's
        await this.bleManager.findDeviceWithDirectIds(searchIds, 8000);
      }
    } catch (ex) {}
  }

  /**
   * The scale connected after the start: with two scales the one for
   * everything, else the one used last, which the app then wants; with one
   * scale the stored one, as before. None once a brew or the user already
   * looks for a scale (connectScale): the start must not take it over.
   */
  private __startScale(): { id: string; type: ScaleType } {
    const settings = this.uiSettingsStorage.getSettings();
    const setups = readSetups(settings);
    if (!differentRoles(setups)) {
      return { id: settings.scale_id, type: settings.scale_type };
    }
    if (this.deviceState.scaleSearch()) {
      return { id: '', type: settings.scale_type };
    }
    const id = scaleOnStart(setups, settings.scale_id)?.id ?? '';
    this.bleManager.useScale(id);
    return { id, type: scaleTypeOf(settings, id) };
  }

  /** The scale the app wants now, with its type; see CoffeeBluetoothDevicesService.scaleTarget. */
  private __currentScale(): { id: string; type: ScaleType } {
    const settings = this.uiSettingsStorage.getSettings();
    const id = this.bleManager.scaleTarget();
    return { id, type: scaleTypeOf(settings, id) ?? settings.scale_type };
  }

  private __connectSmartScale(_coldStart = false) {
    const { id: scale_id, type: scale_type } = _coldStart
      ? this.__startScale()
      : this.__currentScale();
    this.uiLog.log(`Connect smartscale? Saved: ${!!scale_id}`);
    if (scale_id !== undefined && scale_id !== '') {
      this.bleManager.autoConnectScale(
        scale_type,
        scale_id,
        false,
        this.__noteFirstConnection(_coldStart, {
          kind: BluetoothTypes.SCALE,
          type: scale_type,
          id: scale_id,
          device: () => this.bleManager.getScale(),
        }),
        () => {},
      );
    } else {
      this.uiLog.log('Smartscale not connected, dont try to connect');
    }
  }

  private __connectPressureDevice(_coldStart = false) {
    const settings = this.uiSettingsStorage.getSettings();
    const pressure_id: string = settings.pressure_id;
    const pressure_type: PressureType = settings.pressure_type;

    this.uiLog.log(`Connect pressure device? Saved: ${!!pressure_id}`);
    if (pressure_id !== undefined && pressure_id !== '') {
      this.bleManager.autoConnectPressureDevice(
        pressure_type,
        pressure_id,
        false,
        this.__noteFirstConnection(_coldStart, {
          kind: BluetoothTypes.PRESSURE,
          type: pressure_type,
          id: pressure_id,
          device: () => this.bleManager.getPressureDevice(),
        }),
        () => {},
      );
    } else {
      this.uiLog.log('Pressure device not connected, dont try to connect');
    }
  }

  private __connectTemperatureDevice(_coldStart = false) {
    const settings = this.uiSettingsStorage.getSettings();
    const temperature_id: string = settings.temperature_id;
    const temperature_type: TemperatureType = settings.temperature_type;

    this.uiLog.log(`Connect temperature device? Saved: ${!!temperature_id}`);
    if (temperature_id !== undefined && temperature_id !== '') {
      this.bleManager.autoConnectTemperatureDevice(
        temperature_type,
        temperature_id,
        false,
        this.__noteFirstConnection(_coldStart, {
          kind: BluetoothTypes.TEMPERATURE,
          type: temperature_type,
          id: temperature_id,
          device: () => this.bleManager.getTemperatureDevice(),
        }),
        () => {},
      );
    } else {
      this.uiLog.log('Temperature device not connected, dont try to connect');
    }
  }

  private __connectRefractometerDevice(_coldStart = false) {
    const settings = this.uiSettingsStorage.getSettings();
    const refractometer_id: string = settings.refractometer_id;
    const refractometer_type: RefractometerType = settings.refractometer_type;

    this.uiLog.log(
      `Connect refractometer device? Saved: ${!!refractometer_id}`,
    );
    if (refractometer_id !== undefined && refractometer_id !== '') {
      this.bleManager.autoConnectRefractometerDevice(
        refractometer_type,
        refractometer_id,
        false,
        this.__noteFirstConnection(_coldStart, {
          kind: BluetoothTypes.TDS,
          type: refractometer_type,
          id: refractometer_id,
          device: () => this.bleManager.getRefractometerDevice(),
        }),
        () => {},
      );
    } else {
      this.uiLog.log('Refractometer device not connected, dont try to connect');
    }
  }

  /**
   * The first connection after a cold start is noted in the known devices.
   * Later connections of the same chain and those after a resume write
   * nothing: they come during brews, and the resume after the file picker
   * of an import would write the settings from before the import back.
   */
  private __noteFirstConnection(
    _coldStart: boolean,
    _connected: {
      kind: KnownDeviceKind;
      type: string;
      id: string;
      device: () => { device_name?: string } | undefined;
    },
  ): () => void {
    let noted = !_coldStart;
    return () => {
      if (noted) {
        return;
      }
      noted = true;
      const device: ConnectedDevice = {
        kind: _connected.kind,
        type: _connected.type ?? '',
        id: _connected.id,
        name: _connected.device()?.device_name ?? '',
        platform: this.platform.is('ios')
          ? 'ios'
          : this.platform.is('android')
            ? 'android'
            : '',
      };
      this.settingsStore
        .update((draft) =>
          recordConnected(draft, device, Math.floor(Date.now() / 1000)),
        )
        .catch((ex: unknown) =>
          this.uiLog.error('Known Bluetooth device not noted', ex),
        );
    };
  }

  /** Only the scale in use, by its own "stay connected". */
  private __pauseScale() {
    const scale_id = this.bleManager.scaleTarget();
    const settings = this.uiSettingsStorage.getSettings();
    if (scale_id && !setupValues(settings, scale_id).stayConnected) {
      // Don't show message on device pause.
      this.bleManager.disconnect(scale_id, false);
    }
  }

  private __resumeScale() {
    const settings = this.uiSettingsStorage.getSettings();
    if (!setupValues(settings, this.bleManager.scaleTarget()).stayConnected) {
      this.__connectSmartScale();
    }
  }

  private __attachOnDevicePause() {
    App.addListener('pause', async () => {
      this.uiHelper.setActualAppState(false);
      const settings: Settings = this.uiSettingsStorage.getSettings();
      this.__pauseScale();

      if (settings.pressure_stay_connected === false) {
        const pressure_id: string = settings.pressure_id;
        if (pressure_id !== undefined && pressure_id !== '') {
          // Don't show message on device pause.
          this.bleManager.disconnectPressureDevice(settings.pressure_id, false);
        }
      }

      if (settings.temperature_stay_connected === false) {
        const temperature_id: string = settings.temperature_id;
        if (temperature_id !== undefined && temperature_id !== '') {
          // Don't show message on device pause.
          this.bleManager.disconnectTemperatureDevice(
            settings.temperature_id,
            false,
          );
        }
      }

      if (settings.refractometer_stay_connected === false) {
        const refractometer_id: string = settings.refractometer_id;
        if (refractometer_id !== undefined && refractometer_id !== '') {
          // Don't show message on device pause.
          this.bleManager.disconnectRefractometerDevice(
            settings.refractometer_id,
            false,
          );
        }
      }
      BrewInstanceHelper.setEntryAmountBackToZero();
    });
  }

  private __attachOnDeviceResume() {
    App.addListener('resume', async () => {
      this.uiHelper.setActualAppState(true);
      this.uiLog.log('App resumed');
      const settings: Settings = this.uiSettingsStorage.getSettings();
      this.__resumeScale();
      if (settings.pressure_stay_connected === false) {
        this.__connectPressureDevice();
      }
      if (settings.temperature_stay_connected === false) {
        this.__connectTemperatureDevice();
      }
      if (settings.refractometer_stay_connected === false) {
        this.__connectRefractometerDevice();
      }

      /**
       * IMPORTANT Why do we do this? Because the IndexedDB loses connection,
       * and we just pull an entry which does not have many entries in the end
       */
      if (this.platform.is('ios')) {
        this.uiStorage.get('MILL').then(
          () => {},
          () => {},
        );
      }
    });
  }

  private __instanceAppRating() {
    if (this.platform.is('capacitor')) {
      /** const appLanguage = this.uiSettingsStorage.getSettings().language;
             AppRate.setPreferences({
             usesUntilPrompt: 25,
             storeAppURL: {
             ios: '1445297158',
             android: 'market://details?id=com.beanconqueror.app',
             },
             promptAgainForEachNewVersion: false,
             reviewType: {
             ios: 'AppStoreReview',
             android: 'InAppReview',
             },
             useLanguage: appLanguage,
             });

             AppRate.promptForRating(false);**/
    }
  }

  private async __trackNewBrew() {
    // A quick action that is turned down, because a brew form is already
    // open, must not switch the tab underneath that form.
    if (this.uiBrewHelper.canBrew() && (await this.uiBrewHelper.addBrew())) {
      this.router.navigate(['/home/brews'], { replaceUrl: true });
    }
  }

  private async __checkWelcomePage() {
    const settings = this.uiSettingsStorage.getSettings();
    const welcomePagedShowed: boolean = settings.welcome_page_showed;

    if (!welcomePagedShowed) {
      const modal = await this.modalCtrl.create({
        component: WelcomePopoverComponent,
        id: 'welcome-popover',
      });
      await modal.present();
      await modal.onWillDismiss();
    }
  }

  private async __checkPleaseActivateAnalyticsPage() {
    const settings = this.uiSettingsStorage.getSettings();
    if (settings.matomo_analytics === false) {
      if (
        this.uiBrewStorage.getRawEntries().length >= 100 ||
        this.uiBeanStorage.getRawEntries().length >= 20
      ) {
        let pleaseAsk: boolean = false;
        if (settings.matomo_analytics_last_question === 0) {
          pleaseAsk = true;
        } else {
          if (
            moment(new Date()).diff(
              moment.unix(settings.matomo_analytics_last_question),
              'days',
            ) >= 30
          ) {
            pleaseAsk = true;
          }
        }

        if (pleaseAsk) {
          const modal = await this.modalCtrl.create({
            component: PleaseActivateAnalyticsPopoverComponent,
            id: PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
          });
          await modal.present();
          await modal.onWillDismiss();
        }
      }
    }
  }

  private async __checkAnalyticsInformationPage() {
    const settings = this.uiSettingsStorage.getSettings();
    const matomo_analytics: boolean = settings.matomo_analytics;
    if (matomo_analytics === undefined) {
      const modal = await this.modalCtrl.create({
        component: AnalyticsPopoverComponent,
        id: AnalyticsPopoverComponent.POPOVER_ID,
      });
      await modal.present();
      await modal.onWillDismiss();
    }
  }

  private async handleQuickAction(type: string) {
    await this.uiHelper.isBeanconqurorAppReady();
    try {
      this.uiAnalytics.trackEvent(
        STARTUP_TRACKING.TITLE,
        STARTUP_TRACKING.ACTIONS.FORCE_TOUCH.CATEGORY,
        type.toUpperCase(),
      );
      this.uiLog.log(`iOS Device - Home icon was pressed`);
    } catch {}
    if (isQuickActionType(type)) {
      await this.quickActions.open(type);
    }
  }

  private __registerBack() {
    this.platform.backButton.subscribeWithPriority(0, () => {
      const path = this.router.url.split(/[?#]/)[0];
      const inTab = path.startsWith('/home/');
      if (!inTab && this.routerOutlet && this.routerOutlet.canGoBack()) {
        this.routerOutlet.pop();
      } else if (/^\/home\/[^/]+$/.test(path)) {
        App.minimizeApp();
      } else {
        // A page in a tab goes one level up, so a page the profile lists
        // returns to the profile, also when the page has no history. A page
        // outside the tabs is opened from the profile.
        void this.navCtrl.navigateBack(
          inTab ? path.slice(0, path.lastIndexOf('/')) : '/home/profile',
        );
      }
    });
  }

  public async initialDataTrackings() {
    const settings = this.uiSettingsStorage.getSettings();
    const impressionsToTrack: Array<{
      contentName: string;
      contentPiece: string;
      contentTarget?: string;
    }> = [];
    if (
      settings.matomo_analytics === true &&
      settings.matomo_initial_data_tracked === false
    ) {
      let tracked = false;
      try {
        await this.uiAlert.showLoadingSpinner();

        const beans: Array<Bean> = this.uiBeanStorage.getAllEntries();
        const mills: Array<Mill> = this.uiMillStorage.getAllEntries();
        const preparations: Array<Preparation> =
          this.uiPreparationStorage.getAllEntries();
        const waters: Array<Water> = this.uiWaterStorage.getAllEntries();
        const brewsCount = this.uiBrewStorage.getRawEntries().length;
        const beansCountFromStorage = this.uiBeanStorage.getRawEntries().length;

        for (const bean of beans) {
          if (bean.roaster) {
            impressionsToTrack.push({
              contentName: TrackContentImpression.STATISTICS_ROASTER_NAME,
              contentPiece: bean.roaster,
            });
            impressionsToTrack.push({
              contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
              contentPiece: `${bean.roaster} | ${bean.name}`,
            });
          } else {
            impressionsToTrack.push({
              contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
              contentPiece: ` - | ${bean.name}`,
            });
          }
        }

        for (const mill of mills) {
          impressionsToTrack.push({
            contentName: TrackContentImpression.STATISTICS_GRINDER_NAME,
            contentPiece: mill.name,
          });
        }

        for (const preparation of preparations) {
          impressionsToTrack.push({
            contentName: TrackContentImpression.STATISTICS_PREPARATION_NAME,
            contentPiece: preparation.name,
          });
        }

        for (const water of waters) {
          impressionsToTrack.push({
            contentName: TrackContentImpression.STATISTICS_WATER_NAME,
            contentPiece: water.name,
          });
        }

        impressionsToTrack.push({
          contentName: TrackContentImpression.STATISTICS_BREWS_COUNT,
          contentPiece: brewsCount.toString(),
        });
        impressionsToTrack.push({
          contentName: TrackContentImpression.STATISTICS_BEANS_COUNT,
          contentPiece: beansCountFromStorage.toString(),
        });

        // With nothing to track it is marked as tracked as well.
        tracked =
          impressionsToTrack.length === 0 ||
          (await this.uiAnalytics.trackBulkContentImpressions(
            impressionsToTrack,
          )) === true;
      } catch (ex) {
        this.uiLog.error('Error during initial bulk data trackings: ', ex);
      } finally {
        await this.uiAlert.hideLoadingSpinner();
      }
      if (tracked) {
        // Not saved, the data is tracked again at the next start.
        await storedOrReported(this.uiAlert, () =>
          this.settingsStore.update((draft) => {
            draft.matomo_initial_data_tracked = true;
          }),
        );
      }
    } else if (settings.matomo_analytics === true) {
      setTimeout(() => {
        const brewsCount = this.uiBrewStorage.getRawEntries().length;
        const beansCountFromStorage = this.uiBeanStorage.getRawEntries().length;
        impressionsToTrack.push({
          contentName: TrackContentImpression.STATISTICS_BREWS_COUNT,
          contentPiece: brewsCount.toString(),
        });
        impressionsToTrack.push({
          contentName: TrackContentImpression.STATISTICS_BEANS_COUNT,
          contentPiece: beansCountFromStorage.toString(),
        });
        this.uiAnalytics.trackBulkContentImpressions(impressionsToTrack);
      }, 5000);
    }
  }
}
