import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  inject,
  NgZone,
  OnDestroy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AlertController,
  IonAccordion,
  IonAccordionGroup,
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonMenuButton,
  IonNote,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
  Platform,
  ScrollDetail,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  checkmarkCircleOutline,
  chevronForwardOutline,
  cloudUploadOutline,
  flashOutline,
  informationCircleOutline,
  informationOutline,
  listOutline,
  refreshOutline,
} from 'ionicons/icons';

import { AndroidPermissions } from '@awesome-cordova-plugins/android-permissions/ngx';
import { CapacitorHttp } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Geolocation } from '@capacitor/geolocation';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

import { RefractometerDevice } from 'src/classes/devices/refractometerBluetoothDevice';
import { AppEvent } from '../../classes/appEvent/appEvent';
import { Bean } from '../../classes/bean/bean';
import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import {
  BluetoothScale,
  BluetoothTypes,
  Grinder,
  GrinderDevice,
  sleep,
} from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { Graph } from '../../classes/graph/graph';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import { buildWebhookHeaders } from '../../classes/settings/brewByWeightWebhook';
import { Settings } from '../../classes/settings/settings';
import { Water } from '../../classes/water/water';
import { CloudModelPickerComponent } from '../../components/cloud-model-picker/cloud-model-picker.component';
import { HeaderComponent } from '../../components/header/header.component';
import { DEFAULT_GRAPH_COLORS } from '../../data/defaultGraphColors';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import { TooltipDirective } from '../../directive/tooltip.directive';
import { AppEventType } from '../../enums/appEvent/appEvent';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { BREW_VIEW_ENUM } from '../../enums/settings/brewView';
import { TEST_TYPE_ENUM } from '../../enums/settings/refractometer';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../enums/settings/themeMode';
import { VISUALIZER_SERVER_ENUM } from '../../enums/settings/visualizerServer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../enums/settings/webhookAuthType';
import { IBean } from '../../interfaces/bean/iBean';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { IMill } from '../../interfaces/mill/iMill';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { IGraphColors } from '../../interfaces/settings/iGraphColors';
import { ISettings } from '../../interfaces/settings/iSettings';
import { AndroidNativeCalls } from '../../native/android-native-calls-plugin';
import { KeysPipe } from '../../pipes/keys';
import { ToFixedPipe } from '../../pipes/toFixed';
import { AnalyticsPopoverComponent } from '../../popover/analytics-popover/analytics-popover.component';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { SettingsChooseAutomaticBackupToImportComponent } from '../../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { CurrencyService } from '../../services/currencyService/currency.service';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../services/theme/theme.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIExcel } from '../../services/uiExcel';
import { UIExportImportHelper } from '../../services/uiExportImportHelper';
import {
  CreateTempCacheDirectoryResult,
  UIFileHelper,
} from '../../services/uiFileHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../services/uiGreenBeanStorage';
import { UIHealthKit } from '../../services/uiHealthKit';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIStorage } from '../../services/uiStorage';
import { UIToast } from '../../services/uiToast';
import { UIUpdate } from '../../services/uiUpdate';
import { UiVersionStorage } from '../../services/uiVersionStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';

@Component({
  selector: 'settings',
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
  imports: [
    FormsModule,
    TooltipDirective,
    DecimalPipe,
    TranslatePipe,
    KeysPipe,
    ToFixedPipe,
    HeaderComponent,
    IonHeader,
    IonMenuButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonItem,
    IonIcon,
    IonSelect,
    IonSelectOption,
    IonRange,
    IonCheckbox,
    IonInput,
    IonTextarea,
    IonButton,
    IonNote,
    IonList,
    IonBadge,
    IonAccordionGroup,
    IonAccordion,
  ],
})
export class SettingsPage implements OnDestroy {
  protected readonly platform = inject(Platform);
  uiSettingsStorage = inject(UISettingsStorage);
  uiStorage = inject(UIStorage);
  uiHelper = inject(UIHelper);
  private readonly alertCtrl = inject(AlertController);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBaristamodeBrewStorage = inject(UIBaristamodeBrewStorage);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiLog = inject(UILog);
  private readonly translate = inject(TranslateService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly androidPermissions = inject(AndroidPermissions);
  private readonly uiUpdate = inject(UIUpdate);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiToast = inject(UIToast);
  private readonly currencyService = inject(CurrencyService);
  private readonly eventQueue = inject(EventQueueService);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly visualizerService = inject(VisualizerService);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly themeService = inject(ThemeService);
  private readonly ngZone = inject(NgZone);

  public settings: Settings;
  private bluetoothSubscription: Subscription = undefined;
  private grinderChangeSubscription: Subscription = undefined;

  public BREW_VIEWS = BREW_VIEW_ENUM;
  public STARTUP_VIEW = STARTUP_VIEW_ENUM;
  public debounceLanguageFilter: Subject<string> = new Subject<string>();
  public THEME_MODE = THEME_MODE_ENUM;

  public isHealthSectionAvailable = false;
  public isTextToSpeechSectionAvailable = false;

  public currencies = {};

  public settings_segment = 'general';

  public visualizerServerEnum = VISUALIZER_SERVER_ENUM;
  public webhookAuthTypeEnum = WEBHOOK_AUTH_TYPE_ENUM;

  public aiProviderEnum = AI_PROVIDER_ENUM;

  public isScrolling: boolean = false;

  public readonly isAndroid: boolean;
  public readonly isIos: boolean;

  private __cleanupAttachmentData(
    _data: (
      | IBean
      | IBrew
      | IMill
      | IPreparation
      | IGreenBean
      | IRoastingMachine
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
    this.debounceLanguageFilter
      .pipe(debounceTime(500), distinctUntilChanged())
      .subscribe(() => {
        this.setLanguage();
      });

    this.currencies = this.currencyService.getCurrencies();

    this.uiHealthKit.isAvailable().then(
      () => {
        this.isHealthSectionAvailable = true;
      },
      () => {
        this.isHealthSectionAvailable = false;
      },
    );

    if (this.platform.is('ios')) {
      this.isTextToSpeechSectionAvailable = true;
    } else {
      this.isTextToSpeechSectionAvailable = false;
    }

    this.isAndroid =
      this.platform.is('capacitor') && this.platform.is('android');
    this.isIos = this.platform.is('capacitor') && this.platform.is('ios');
    addIcons({
      bluetoothOutline,
      checkmarkCircleOutline,
      chevronForwardOutline,
      cloudUploadOutline,
      flashOutline,
      informationCircleOutline,
      informationOutline,
      listOutline,
      refreshOutline,
    });

    this.attachToBluetoothEvents();
    this.attachToGrinderChange();
  }

  public ngOnDestroy() {
    if (this.bluetoothSubscription) {
      this.bluetoothSubscription.unsubscribe();
      this.bluetoothSubscription = undefined;
    }
    this.deattachFromGrinderChange();
  }

  private attachToBluetoothEvents(): void {
    this.bluetoothSubscription = this.bleManager
      .attachOnEvent()
      .subscribe((_type) => {
        if (_type === CoffeeBluetoothServiceEvent.CONNECTED_GRINDER) {
          this.attachToGrinderChange();
        } else if (_type === CoffeeBluetoothServiceEvent.DISCONNECTED_GRINDER) {
          this.deattachFromGrinderChange();
        }
      });
  }

  /** While the grinder is connected its values are the source of truth, so they're shown read only. */
  public isGrinderConnected(): boolean {
    return !!this.bleManager.getGrinderDevice();
  }

  /** Mills that can be linked to the bluetooth grinder (active ones, plus the currently linked one) */
  public getGrinderSyncMills(): Array<Mill> {
    return this.uiMillStorage
      .getAllEntries()
      .filter(
        (mill) =>
          mill.finished === false ||
          mill.config.uuid === this.settings.grinder_mill,
      );
  }

  private attachToGrinderChange(): void {
    const grinderDevice: GrinderDevice = this.bleManager.getGrinderDevice();
    this.deattachFromGrinderChange();

    if (!grinderDevice) {
      return;
    }

    this.grinderChangeSubscription = grinderDevice.grinderChange.subscribe(
      (grinder) => {
        this.updateGrinderSettingsFromDevice(grinder);
      },
    );

    if (grinderDevice.hasGrinderData()) {
      this.updateGrinderSettingsFromDevice(grinderDevice.getGrinder());
    }
  }

  private deattachFromGrinderChange(): void {
    if (this.grinderChangeSubscription) {
      this.grinderChangeSubscription.unsubscribe();
      this.grinderChangeSubscription = undefined;
    }
  }

  private updateGrinderSettingsFromDevice(grinder: Partial<Grinder>): void {
    this.ngZone.run(() => {
      let changed = false;

      changed =
        this.updateGrinderSetting('grinder_burr_gap', grinder.burr_gap) ||
        changed;
      changed =
        this.updateGrinderSetting('grinder_rpm_speed', grinder.rpm_speed) ||
        changed;
      changed =
        this.updateGrinderSetting('grinder_feedspeed', grinder.feedspeed) ||
        changed;

      if (changed) {
        this.changeDetectorRef.detectChanges();
      }
    });
  }

  private updateGrinderSetting(
    setting: 'grinder_burr_gap' | 'grinder_rpm_speed' | 'grinder_feedspeed',
    value: unknown,
  ): boolean {
    const parsedValue = this.toFiniteNumber(value);
    if (parsedValue === undefined || this.settings[setting] === parsedValue) {
      return false;
    }

    this.settings[setting] = parsedValue;
    return true;
  }

  private toFiniteNumber(value: unknown): number | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }

    const parsedValue = Number(value);
    if (!Number.isFinite(parsedValue)) {
      return undefined;
    }

    return parsedValue;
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

  private async showBluetoothPopover(_type: BluetoothTypes) {
    const modal = await this.modalCtrl.create({
      component: BluetoothDeviceChooserPopoverComponent,
      id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      componentProps: { bluetoothTypeSearch: _type },
    });
    await modal.present();
    await modal.onWillDismiss();
    this.settings = this.uiSettingsStorage.getSettings();
  }

  public async findAndConnectRefractometerDevice(_retry = false) {
    this.showBluetoothPopover(BluetoothTypes.TDS);
  }

  public async findAndConnectGrinderDevice(_retry = false) {
    await this.showBluetoothPopover(BluetoothTypes.GRINDER);
  }

  public async findAndConnectTemperatureDevice(_retry = false) {
    this.showBluetoothPopover(BluetoothTypes.TEMPERATURE);
  }

  public async findAndConnectPressureDevice(_retry = false) {
    this.showBluetoothPopover(BluetoothTypes.PRESSURE);
  }

  public async findAndConnectScale(_retry = false) {
    this.showBluetoothPopover(BluetoothTypes.SCALE);
  }

  public async disconnectDevice(_type: BluetoothTypes) {
    /** Its true, because we try to disconnect, and if this is not possible, we just still forgot the device**/
    let disconnected = true;

    if (_type === BluetoothTypes.SCALE) {
      this.eventQueue.dispatch(
        new AppEvent(AppEventType.BLUETOOTH_SCALE_DISCONNECT, undefined),
      );
      if (this.settings.scale_id !== '' && this.bleManager.getScale()) {
        disconnected = await this.bleManager.disconnect(this.settings.scale_id);
      }
      if (disconnected) {
        this.settings.scale_id = '';
        this.settings.scale_type = null;
      }
    } else if (_type === BluetoothTypes.PRESSURE) {
      this.eventQueue.dispatch(
        new AppEvent(
          AppEventType.BLUETOOTH_PRESSURE_DEVICE_DISCONNECT,
          undefined,
        ),
      );
      if (
        this.settings.pressure_id !== '' &&
        this.bleManager.getPressureDevice()
      ) {
        disconnected = await this.bleManager.disconnectPressureDevice(
          this.settings.pressure_id,
        );
      }

      if (disconnected) {
        this.settings.pressure_id = '';
        this.settings.pressure_type = null;
      }
    } else if (_type === BluetoothTypes.TEMPERATURE) {
      this.eventQueue.dispatch(
        new AppEvent(
          AppEventType.BLUETOOTH_TEMPERATURE_DEVICE_DISCONNECT,
          undefined,
        ),
      );
      if (
        this.settings.temperature_id !== '' &&
        this.bleManager.getTemperatureDevice()
      ) {
        disconnected = await this.bleManager.disconnectTemperatureDevice(
          this.settings.temperature_id,
        );
      }

      if (disconnected) {
        this.settings.temperature_id = '';
        this.settings.temperature_type = null;
      }
    } else if (_type === BluetoothTypes.TDS) {
      this.eventQueue.dispatch(
        new AppEvent(
          AppEventType.BLUETOOTH_REFRACTOMETER_DEVICE_DISCONNECT,
          undefined,
        ),
      );

      if (
        this.settings.refractometer_id !== '' &&
        this.bleManager.getRefractometerDevice()
      ) {
        disconnected = await this.bleManager.disconnectRefractometerDevice(
          this.settings.refractometer_id,
        );
      }

      if (disconnected) {
        this.settings.refractometer_id = '';
        this.settings.refractometer_type = null;
      }
    } else if (_type === BluetoothTypes.GRINDER) {
      this.eventQueue.dispatch(
        new AppEvent(
          AppEventType.BLUETOOTH_GRINDER_DEVICE_DISCONNECT,
          undefined,
        ),
      );

      if (
        this.settings.grinder_id !== '' &&
        this.bleManager.getGrinderDevice()
      ) {
        disconnected = await this.bleManager.disconnectGrinderDevice(
          this.settings.grinder_id,
        );
      }

      if (disconnected) {
        this.settings.grinder_id = '';
        this.settings.grinder_type = null;
      }
    }

    if (disconnected) {
      await this.saveSettings();
    }
  }

  public async checkWaterSection() {
    if (this.settings.show_water_section === false) {
      await this.uiAlert.showLoadingSpinner();
      try {
        this.settings.manage_parameters.water = true;
        await this.saveSettings();

        const preps: Preparation[] = this.uiPreparationStorage.getAllEntries();
        if (preps.length > 0) {
          for (const prep of preps) {
            prep.manage_parameters.water = true;
            await this.uiPreparationStorage.update(prep);
          }
        }
      } catch (ex) {}

      await this.uiAlert.hideLoadingSpinner();
    }
  }

  public async checkHealthPlugin() {
    // #200 - Didn't save the settings
    if (this.settings.track_caffeine_consumption) {
      return;
    }

    const choice = await this.uiAlert.showConfirm(
      'HEALTH_KIT_QUESTION_MESSAGE',
      'HEALTH_KIT_QUESTION_TITLE',
      true,
    );
    if (choice === 'YES') {
      this.uiHealthKit.requestAuthorization().then(
        async () => {
          // Allowed
          this.settings.track_caffeine_consumption = true;
          await this.saveSettings();
        },
        async () => {
          // Forbidden
          this.settings.track_caffeine_consumption = false;
          await this.saveSettings();
        },
      );
    } else {
      // choice === NO, disable again
      this.settings.track_caffeine_consumption = false;
      await this.saveSettings();
    }
  }

  public async checkCoordinates() {
    // Only ask for permissions when the geolocation feature is turned on and
    // the current platform is android.
    if (!this.settings.track_brew_coordinates || !this.platform.is('android')) {
      return;
    }

    try {
      const currentPermissions = await Geolocation.checkPermissions();
      if (currentPermissions.location === 'granted') {
        this.uiLog.info('Location permission is already granted.');
        return;
      }
      // TODO Capacitor migration: We should also handle the other possible
      // outcomes, see https://capacitorjs.com/docs/plugins/web#aliases
      // At the very least, we should display a message to the user.

      const requestResult = await Geolocation.requestPermissions({
        permissions: ['location'],
      });
      if (requestResult.location !== 'granted') {
        throw new Error(
          'Permission request did not work, maybe the user declined?',
        );
      }
    } catch (error) {
      this.uiLog.warn('Error obtaining location permission:', error);
    }
  }

  public async changeBrewRating() {
    // #379 - First save then reset filter ;)
    await this.saveSettings();
    this.settings.resetFilter();
  }

  public async changedBrewRatingBlur() {
    setTimeout(() => {
      const newRating = this.settings.brew_rating;

      const allBrewEntries = this.uiBrewStorage.getAllEntries();
      if (allBrewEntries.filter((e) => e.rating > newRating).length > 0) {
        // We have brews which have a higher rating and would be not displayed.
        this.uiAlert.showMessage(
          'PAGE_SETTINGS_BREW_RATING_CHANGED_BREWS_NOT_VISIBLE',
          'CARE',
          'CLOSE',
          true,
        );
      }
    }, 500);
  }

  public async changeBeanRating() {
    await this.saveSettings();
    this.settings.resetFilter();
  }

  public async changeBeanRatingBlur() {
    setTimeout(() => {
      const newRating = this.settings.bean_rating;

      const allBeanEntries = this.uiBeanStorage.getAllEntries();
      if (allBeanEntries.filter((e) => e.rating > newRating).length > 0) {
        // We have brews which have a higher rating and would be not displayed.
        this.uiAlert.showMessage(
          'PAGE_SETTINGS_BEAN_RATING_CHANGED_BEANS_NOT_VISIBLE',
          'CARE',
          'CLOSE',
          true,
        );
      }
    }, 500);
  }

  /**
   * @remarks
   * calls {@link saveSettings()}, then will attempt to update a connected device.
   *
   * @param update - the setting to update on the refractometer
   */
  public async attemptRefractometerUpdate(update: string) {
    await this.saveSettings();

    const refractometer: RefractometerDevice =
      this.bleManager.getRefractometerDevice();

    if (refractometer) {
      switch (update) {
        case 'test_type':
          refractometer.setTestType(this.settings.refractometer_test_type);
          break;
        case 'auto_test':
          refractometer.setAutoTest(this.settings.refractometer_auto_test);
          break;
        case 'test_number':
          refractometer.setTestNumber(this.settings.refractometer_test_number);
          break;
      }
    }
  }

  public async saveSettings() {
    this.changeDetectorRef.detectChanges();
    await this.uiSettingsStorage.saveSettings(this.settings);
  }

  public isAppleIntelligenceAvailable(): boolean {
    return this.platform.is('ios') && this.platform.is('capacitor');
  }

  public onAiProviderChanged(): void {
    this.settings.cloud_ai_api_key = '';
    this.settings.cloud_ai_model = '';
    this.settings.cloud_ai_base_url = '';
    this.saveSettings();
  }

  public getModelPlaceholder(): string {
    switch (this.settings.ai_provider) {
      case AI_PROVIDER_ENUM.OPENAI:
        return 'gpt-4o-mini';
      case AI_PROVIDER_ENUM.GOOGLE:
        return 'gemini-2.0-flash';
      case AI_PROVIDER_ENUM.ANTHROPIC:
        return 'claude-sonnet-4-20250514';
      case AI_PROVIDER_ENUM.MISTRAL:
        return 'mistral-small-latest';
      case AI_PROVIDER_ENUM.OPENROUTER:
        return 'openai/gpt-4o-mini';
      case AI_PROVIDER_ENUM.CUSTOM:
        return 'model-name';
      default:
        return '';
    }
  }

  public async openModelPicker() {
    const modal = await this.modalCtrl.create({
      component: CloudModelPickerComponent,
      id: CloudModelPickerComponent.COMPONENT_ID,
      componentProps: {
        provider: this.settings.ai_provider,
        apiKey: this.settings.cloud_ai_api_key,
        baseUrl: this.settings.cloud_ai_base_url,
      },
    });
    await modal.present();
    const { data } = await modal.onWillDismiss();
    if (data?.modelId) {
      this.settings.cloud_ai_model = data.modelId;
      this.saveSettings();
    }
  }

  public async visualizerServerHasChanged() {
    if (this.settings.visualizer_server === VISUALIZER_SERVER_ENUM.VISUALIZER) {
      this.settings.visualizer_url = 'https://visualizer.coffee/';
    } else {
      if (!this.settings.visualizer_url.endsWith('/')) {
        this.settings.visualizer_url = this.settings.visualizer_url + '/';
      }
    }
  }

  public async checkVisualizerURL() {
    if (this.settings.visualizer_url === '') {
      this.settings.visualizer_url = 'https://visualizer.coffee/';
    }
    if (!this.settings.visualizer_url.endsWith('/')) {
      this.settings.visualizer_url = this.settings.visualizer_url + '/';
    }
  }

  public testSpeak() {
    this.textToSpeech.readAndSetTTLSettings();
    let speakTestCount = 0;
    const testSpeakArray = ['182.5', '28', '1072', '1.2', '0.1', '203.5'];
    const speakTestIntv = setInterval(() => {
      this.textToSpeech.speak(testSpeakArray[speakTestCount]);

      speakTestCount = speakTestCount + 1;
      if (speakTestCount > 5) {
        clearInterval(speakTestIntv);
      }
    }, this.settings.text_to_speech_interval_rate);
  }

  public async uploadBrewsToVisualizer() {
    const brewEntries = this.uiBrewStorage.getAllEntries();
    const uploadShots = brewEntries.filter(
      (b) => b.flow_profile && !b.customInformation.visualizer_id,
    );
    let couldABrewNotBeUploaded = false;
    await this.uiAlert.showLoadingSpinner();
    for (const shot of uploadShots) {
      try {
        await this.visualizerService.uploadToVisualizer(shot, false);
      } catch (ex) {
        couldABrewNotBeUploaded = true;
      }
    }

    await this.uiAlert.hideLoadingSpinner();

    if (couldABrewNotBeUploaded) {
      this.uiAlert.showMessage(
        'VISUALIZER.NOT_ALL_SHOTS_UPLOADED',
        undefined,
        undefined,
        true,
      );
    } else {
      this.uiAlert.showMessage(
        'VISUALIZER.ALL_SHOTS_UPLOADED',
        undefined,
        undefined,
        true,
      );
    }
  }

  public howManyBrewsAreNotUploadedToVisualizer() {
    const brewEntries = this.uiBrewStorage.getAllEntries();
    return brewEntries.filter(
      (b) => b.flow_profile && !b.customInformation.visualizer_id,
    ).length;
  }

  public async resetFilter() {
    this.settings.resetFilter();
  }
  public async resetBeanSort() {
    this.settings.resetBeanSort();
  }

  public async fixWeightChangeMinFlowNumber() {
    //We need to trigger this, because the slider sometimes procudes values like 0.60000001, and we need to fix this before saving
    this.settings.bluetooth_scale_espresso_stop_on_no_weight_change_min_flow =
      this.uiHelper.toFixedIfNecessary(
        this.settings
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
        2,
      );
  }

  public async toggleLog() {
    if (
      this.settings.scale_log === true ||
      this.settings.pressure_log === true ||
      this.settings.temperature_log === true ||
      this.settings.refractometer_log === true ||
      this.settings.grinder_log === true
    ) {
      Logger.enableLog();
    } else {
      Logger.disableLog();
    }
    await this.uiSettingsStorage.saveSettings(this.settings);
  }

  public async showAnalyticsInformation() {
    const modal = await this.modalCtrl.create({
      component: AnalyticsPopoverComponent,
      id: AnalyticsPopoverComponent.POPOVER_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public smartScaleConnected() {
    const scale: BluetoothScale = this.bleManager.getScale();
    return !!scale;
  }
  public smartScaleSupportsTwoWeight() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale?.supportsTwoWeights === true) {
      return true;
    }
    return false;
  }

  public languageChanged(_query): void {
    this.debounceLanguageFilter.next(_query);
  }

  public async themeModeChanged(event: any) {
    await sleep(150);
    await this.saveSettings();
    this.themeService.adjustTheme();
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
            await this.__importJSON(parsedJSON, '');
          } catch (error) {
            this.uiLog.error('Error while importing ZIP on web:', error);
            await this.uiAlert.hideLoadingSpinner();
            await this.uiAlert.showMessage(
              this.translate.instant('ERROR_ON_FILE_READING') + ` (${error})`,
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
    await this.doImport(importMode, path, directoryUri);
  }

  private async doImport(
    importMode: 'zip' | 'json',
    mainFileUri: string,
    directoryUri: string,
  ): Promise<void> {
    try {
      if (importMode === 'zip') {
        const zipContent =
          await this.uiFileHelper.readFileAsUint8Array(mainFileUri);
        const parsedJSON =
          await this.uiExportImportHelper.getJSONFromZIPArrayBufferContent(
            zipContent,
          );
        await this.__importJSON(parsedJSON, directoryUri);
      } else {
        // importMode === 'json'
        await this.uiFileHelper.readJSONFile(mainFileUri);
      }
    } catch (error) {
      this.uiLog.error(
        'Error while importing file',
        mainFileUri,
        'from directory',
        directoryUri,
        '; Error',
        error,
      );
      await this.uiAlert.showMessage(
        this.translate.instant('ERROR_ON_FILE_READING') + ` (${error})`,
      );
    }
  }

  public async importFromDirectoryAndroid(): Promise<void> {
    const logTag = 'importFromDirectoryAndroid:';

    if (!this.isAndroid) {
      throw new Error(
        'importFromDirectoryAndroid is only available on Android',
      );
    }

    this.uiLog.info(logTag, 'Asking for SAF directory');
    const { safTreeUri } = await AndroidNativeCalls.pickDirectory({
      takePersistentPermissions: false,
    });
    this.uiLog.info(logTag, 'Got SAF tree Uri', safTreeUri);

    let cacheDir: CreateTempCacheDirectoryResult | undefined;
    try {
      await this.uiAlert.showLoadingSpinner();

      // Attempt to read the main import file from the SAF directory and only
      // proceed with copying the SAF directory to cache if the main file exists.
      const mainFileName = 'Beanconqueror.zip';
      const { exists } = await AndroidNativeCalls.fileExistsSaf({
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
      await AndroidNativeCalls.copySafDirectoryToFileDirectory({
        fromSafTreeUri: safTreeUri,
        toDirectoryUri: cacheDir.uri,
      });

      await this.doImport(
        'zip',
        cacheDir.uri + '/' + mainFileName,
        cacheDir.uri,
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

      await this.doImport('zip', path, directoryUri);
    }
  }

  public async exportToSafDirectoryAndroid(): Promise<void> {
    const logTag = 'exportToDirectoryAndroid:';

    if (!this.isAndroid) {
      throw new Error('exportToDirectoryAndroid is only available on Android');
    }

    this.uiLog.info(logTag, 'Asking for SAF directory');
    const { safTreeUri } = await AndroidNativeCalls.pickDirectory({
      takePersistentPermissions: false,
    });
    this.uiLog.info(logTag, 'Got SAF tree Uri', safTreeUri);

    let cacheDir: CreateTempCacheDirectoryResult | undefined;
    try {
      await this.uiAlert.showLoadingSpinner();

      const mainFileName = 'Beanconqueror.zip';
      const { exists } = await AndroidNativeCalls.fileExistsSaf({
        safTreeUri: safTreeUri,
        pathComponents: [mainFileName],
      });
      if (exists) {
        this.uiAlert.showMessage(
          this.translate.instant(
            'FULL_EXPORT_TO_DIRECTORY_FILE_ALREADY_EXISTS',
            {
              fileName: mainFileName,
            },
          ),
        );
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
      await AndroidNativeCalls.moveFileDirectoryToSafDirectory({
        fromDirectoryUri: cacheDir.uri,
        toSafTreeUri: safTreeUri,
      });
      this.uiAlert.showMessage(this.translate.instant('EXPORT_COMPLETED'));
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

  private async exportAttachments(exportPath: {
    path: string;
    directory: Directory;
  }) {
    const exportObjects: any[] = [
      ...this.uiBeanStorage.getAllEntries(),
      ...this.uiBrewStorage.getAllEntries(),
      ...this.uiPreparationStorage.getAllEntries(),
      ...this.uiMillStorage.getAllEntries(),
      ...this.uiWaterStorage.getAllEntries(),
      ...this.uiGreenBeanStorage.getAllEntries(),
      ...this.uiRoastingMachineStorage.getAllEntries(),
    ];

    await this._exportAttachments(exportObjects, exportPath);
  }

  private async exportFlowProfiles(exportPath: {
    path: string;
    directory: Directory;
  }) {
    const exportObjects: any[] = [...this.uiBrewStorage.getAllEntries()];
    await this._exportFlowProfiles(exportObjects, exportPath);
  }

  private async exportGraphProfiles(exportPath: {
    path: string;
    directory: Directory;
  }) {
    const exportObjects: any[] = [...this.uiGraphStorage.getAllEntries()];
    await this._exportGraphProfiles(exportObjects, exportPath);
  }

  private async exportBaristamodeFlowProfiles(exportPath: {
    path: string;
    directory: Directory;
  }) {
    const exportObjects: any[] = [
      ...this.uiBaristamodeBrewStorage.getAllEntries(),
    ];
    await this.exportStoredData(exportObjects, exportPath);
  }

  public async export() {
    await this.uiAlert.withLoadingSpinner(async () => {
      // Do an export to the default export location
      const defaultExportPath = {
        path: 'Download/Beanconqueror_export',
        directory: Directory.External,
      };
      await this.exportToPath(defaultExportPath, true);
    });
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

    const zipBlob = await this.uiExportImportHelper.buildExportZIP();

    // Export attachment files on android because they are stored in the
    // internal storage, which is not accessible for users.
    // On iOS this is not required because the attachments are stored in the
    // documents directory and are user-accessible anyway
    if (this.isAndroid) {
      await this.exportAttachments(exportPath);
      await this.exportFlowProfiles(exportPath);
      await this.exportGraphProfiles(exportPath);
      await this.exportBaristamodeFlowProfiles(exportPath);
    }

    await this.uiFileHelper.exportFile(
      {
        fileName: 'Beanconqueror.zip',
        path: exportPath.path,
        directory: exportPath.directory,
      },
      zipBlob,
      share,
    );
  }

  public excelExport(): void {
    this.uiExcel.export();
  }

  public pinFormatter(value: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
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

  private async _exportAttachments(
    _storedData:
      | Bean[]
      | Brew[]
      | Preparation[]
      | Mill[]
      | GreenBean[]
      | RoastingMachine[]
      | Water[],
    exportPath: {
      path: string;
      directory: Directory;
    },
  ) {
    for (const entry of _storedData) {
      for (const attachment of entry.attachments) {
        await this._exportFile(attachment, exportPath);
      }
    }
  }

  private async _exportFlowProfiles(
    _storedData: Brew[],
    exportPath: {
      path: string;
      directory: Directory;
    },
  ) {
    await this.exportStoredData(_storedData, exportPath);
  }

  private async _exportGraphProfiles(
    _storedData: Graph[],
    exportPath: {
      path: string;
      directory: Directory;
    },
  ) {
    await this.exportStoredData(_storedData, exportPath);
  }

  private async exportStoredData(
    _storedData: Brew[] | Graph[] | BaristamodeBrew[],
    exportPath: {
      path: string;
      directory: Directory;
    },
  ) {
    for (const entry of _storedData) {
      if (entry.flow_profile && entry.flow_profile.length) {
        await this._exportFile(entry.getGraphPath(), exportPath);
      }

      if (
        entry instanceof Brew &&
        entry.reference_flow_profile?.type ===
          REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH
      ) {
        await this._exportFile(
          entry.getGraphPath(BREW_GRAPH_TYPE.IMPORTED_GRAPH),
          exportPath,
        );
      }
    }
  }

  private async _exportFile(
    fileName: string,
    exportPath: {
      path: string;
      directory: Directory;
    },
  ) {
    try {
      const sourceFile = this.uiFileHelper.normalizeFileName(fileName);
      const targetFile = `${exportPath.path}/${fileName}`;

      this.uiFileHelper.makeParentDirs(targetFile, exportPath.directory);

      const copyResult = await Filesystem.copy({
        from: sourceFile,
        directory: this.uiFileHelper.getDataDirectory(),
        to: targetFile,
        toDirectory: exportPath.directory,
      });
      this.uiLog.info(
        'File',
        fileName,
        'exported successfully to',
        copyResult.uri,
      );
    } catch (error) {
      this.uiLog.error(
        'Error while exporting',
        fileName,
        error,
        '.The error will be ignored.',
      );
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
        this.uiLog.error(
          'File to import with internal path',
          internalPathToImportTo,
          'does not exist at',
          fileToImport,
          '; Skipping import.',
        );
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
    }
  }

  private async __importDummyData(): Promise<void> {
    this.uiLog.log('Import dummy data');

    // Dynamically import the data here to avoid including it in the normal application bundle
    const dummyData = (await import('../../assets/BeanconquerorTestData.json'))
      .default;

    if (dummyData.SETTINGS[0].brew_order.before === undefined) {
      this.uiLog.log('Old brew order structure');
      // Breaking change, we need to throw away the old order types by import
      const settingsConst = new Settings();
      dummyData.SETTINGS[0].brew_order = this.uiHelper.copyData(
        settingsConst.brew_order,
      );
    }
    this.__cleanupImportSettingsData(dummyData.SETTINGS[0]);

    await this.uiStorage.import(dummyData);
    await this.__reinitializeStorages();
    this.uiAnalytics.disableTracking();
    this.__initializeSettings();
    this.settings.resetFilter();
    this.setLanguage();
    await this.uiAlert.showMessage(
      this.translate.instant('IMPORT_SUCCESSFULLY'),
    );
    if (this.settings.matomo_analytics === undefined) {
      await this.showAnalyticsInformation();
    } else {
      await this.uiAnalytics.enableTracking();
    }
  }

  private async __importJSON(_parsedJSON: any, _importDirectory: string) {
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
        parsedContent[this.uiSettingsStorage.getDBPath()],
      );

      // When exporting the value is a number, when importing it needs to be  a string.
      parsedContent.SETTINGS[0].brew_view =
        parsedContent.SETTINGS[0].brew_view + '';
      this.uiLog.log('Cleaned all data');
      try {
        if (!parsedContent.SETTINGS[0].brew_order.before === undefined) {
          this.uiLog.log('Old brew order structure');
          // Breaking change, we need to throw away the old order types by import
          const settingsConst = new Settings();
          parsedContent.SETTINGS[0].brew_order = this.uiHelper.copyData(
            settingsConst.brew_order,
          );
        }
      } catch {
        const settingsConst = new Settings();
        parsedContent.SETTINGS[0].brew_order = this.uiHelper.copyData(
          settingsConst.brew_order,
        );
      }

      await this.uiAlert.showLoadingSpinner();
      try {
        const _data = await this.uiStorage.import(parsedContent);
        if (_data.BACKUP === false) {
          await this.__reinitializeStorages();
          // Show loadingspinner again, because the reintializestorages hides it.
          await this.uiAlert.showLoadingSpinner();
          this.uiAnalytics.disableTracking();
          this.__initializeSettings();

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

          if (
            this.uiBrewStorage.getAllEntries().length > 0 &&
            this.uiMillStorage.getAllEntries().length <= 0
          ) {
            // We got an update and we got no mills yet, therefore we add a Standard mill.
            const data: Mill = new Mill();
            data.name = 'Standard';
            await this.uiMillStorage.add(data);

            const brews: Brew[] = this.uiBrewStorage.getAllEntries();
            for (const brew of brews) {
              brew.mill = data.config.uuid;
              await this.uiBrewStorage.update(brew);
            }
          }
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
          if (this.settings.matomo_analytics === undefined) {
            await this.showAnalyticsInformation();
          } else {
            this.uiAnalytics.enableTracking();
          }
        } else {
          await this.uiAlert.hideLoadingSpinner();
          await this.uiAlert.showMessage(
            this.translate.instant('IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED'),
          );
        }
      } catch (error) {
        this.uiLog.error('Error during import', error);
        await this.uiAlert.hideLoadingSpinner();
        await this.uiAlert.showMessage(
          this.translate.instant('IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED'),
        );
      }
    } catch (ex) {
      await this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_DATA') + ' ' + JSON.stringify(ex),
      );
    }
  }

  private __initializeSettings(): void {
    this.settings = this.uiSettingsStorage.getSettings();
  }

  private async __reinitializeStorages(): Promise<any> {
    await this.uiBeanStorage.reinitializeStorage();
    await this.uiPreparationStorage.reinitializeStorage();
    await this.uiSettingsStorage.reinitializeStorage();
    await this.uiBrewStorage.reinitializeStorage();
    await this.uiMillStorage.reinitializeStorage();
    await this.uiVersionStorage.reinitializeStorage();
    await this.uiGreenBeanStorage.reinitializeStorage();
    await this.uiRoastingMachineStorage.reinitializeStorage();
    await this.uiWaterStorage.reinitializeStorage();
    await this.uiGraphStorage.reinitializeStorage();
    await this.uiBaristamodeBrewStorage.reinitializeStorage();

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
    await this.uiUpdate.checkUpdate();
  }

  public async checkVisualizerConnection() {
    if (await this.visualizerService.checkConnection()) {
      this.uiToast.showInfoToastBottom('VISUALIZER.CONNECTION.SUCCESSFULLY');
    } else {
      this.uiAlert.showMessage(
        'VISUALIZER.CONNECTION.UNSUCCESSFULLY',
        undefined,
        undefined,
        true,
      );
    }
  }

  /**
   * Users routinely omit the scheme when typing a LAN address like
   * "192.168.1.50/relay/0?turn=off". CapacitorHttp requires an absolute URL,
   * so normalise on blur. http:// is the correct default here because this
   * feature targets local smart plugs and relays, which rarely serve https.
   */
  public normalizeWebhookUrl(): void {
    const cfg = this.settings.brew_by_weight_webhook;
    const url = cfg?.url?.trim();
    if (!url || url.includes('://')) {
      return;
    }
    cfg.url = `http://${url}`;
    this.saveSettings();
  }

  public isWebhookUrlHttp(): boolean {
    return (
      this.settings.brew_by_weight_webhook?.url?.trim().startsWith('http://') ??
      false
    );
  }

  public async testBrewByWeightWebhook() {
    const url = this.settings.brew_by_weight_webhook?.url?.trim();
    if (!url) {
      return;
    }
    try {
      await CapacitorHttp.get({
        url,
        headers: buildWebhookHeaders(this.settings.brew_by_weight_webhook),
      });
      this.uiToast.showInfoToastBottom('BREW_BY_WEIGHT_WEBHOOK.TEST_SUCCESS');
    } catch (_err) {
      this.uiAlert.showMessage(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  protected readonly BluetoothTypes = BluetoothTypes;
  protected readonly BREW_DISPLAY_IMAGE_TYPE = BREW_DISPLAY_IMAGE_TYPE;
  protected readonly TEST_TYPE_ENUM = TEST_TYPE_ENUM;
  protected readonly THEME_MODE_ENUM = THEME_MODE_ENUM;

  public async resetGraphColor(graphType: keyof IGraphColors) {
    const choice = await this.uiAlert.showConfirm(
      'SURE_QUESTION',
      undefined,
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    if (!this.settings.graph_colors) {
      this.settings.graph_colors = JSON.parse(
        JSON.stringify(DEFAULT_GRAPH_COLORS),
      );
    }

    if (DEFAULT_GRAPH_COLORS[graphType]) {
      this.settings.graph_colors[graphType] = JSON.parse(
        JSON.stringify(DEFAULT_GRAPH_COLORS[graphType]),
      );
      await this.saveSettings();
    }
  }
}

export default SettingsPage;
