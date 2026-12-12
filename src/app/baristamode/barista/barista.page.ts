import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonChip,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { download } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { BluetoothScale, BluetoothTypes } from '../../../classes/devices';
import { Preparation } from '../../../classes/preparation/preparation';
import { SanremoShotData } from '../../../classes/preparationDevice/sanremo/sanremoShotData';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { BluetoothDeviceChooserPopoverComponent } from '../../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  baristaPreselection,
  connectionAnnouncement,
} from '../../../stores/baristamode/barista-rules';
import {
  BaristamodeBrewCommands,
  RecordedShot,
} from '../../../stores/baristamode/baristamode-brew-commands';
import { stoppedByWeight } from '../../../stores/baristamode/baristamode-brew-rules';
import { toLegacyShot } from '../../../stores/baristamode/baristamode-brew.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsPopoverBluetoothActionsComponent } from '../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { baristaGraphHeight } from './barista-graph-height';

/** Often enough that the status follows the machine as before, when every event checked it. */
const CONNECTION_CHECK_MS = 250;

@Component({
  selector: 'app-barista',
  templateUrl: './barista.page.html',
  styleUrls: ['./barista.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    BrewBrewingComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonChip,
    ChipButtonDirective,
    IonIcon,
    IonButton,
    IonContent,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonCardHeader,
    IonCardTitle,
    HeaderComponent,
    HeaderButtonComponent,
  ],
})
export class BaristaPage implements OnInit, OnDestroy {
  private readonly platform = inject(Platform);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly modalController = inject(ModalController);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly baristamodeBrewCommands = inject(BaristamodeBrewCommands);
  private readonly uiLog = inject(UILog);
  private readonly visualizerService = inject(VisualizerService);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  public data: Brew = new Brew();

  /** Undefined until the first reading, so that opening the screen announces nothing. */
  protected readonly machineConnected = signal<boolean | undefined>(undefined);
  protected readonly scaleConnected = signal<boolean | undefined>(undefined);

  @ViewChild('ionHeader', { read: ElementRef, static: true })
  public ionHeader: ElementRef;
  @ViewChild('ionContent', { read: ElementRef, static: true })
  public ionContent: ElementRef;
  @ViewChild('brewBrewing', { read: BrewBrewingComponent, static: false })
  public brewBrewing: BrewBrewingComponent;

  @ViewChild('devInformation', { read: ElementRef, static: false })
  public devInformationEl: ElementRef;

  private scaleFlowChangeSubscription: Subscription = undefined;

  private debugInformationIntv: ReturnType<typeof setInterval> | undefined;
  private connectionIntv: ReturnType<typeof setInterval> | undefined;

  @ViewChild('lastHeartBeat', { read: ElementRef })
  public lastHeartBeatEl: ElementRef;

  @ViewChild('lagTimeP1', { read: ElementRef })
  public lagTimeP1El: ElementRef;

  @ViewChild('lagTimeP2', { read: ElementRef })
  public lagTimeP2El: ElementRef;

  @ViewChild('lagTimeP3', { read: ElementRef })
  public lagTimeP3El: ElementRef;

  @ViewChild('lagTimeM', { read: ElementRef })
  public lagTimeMEl: ElementRef;

  @ViewChild('wifiSignal', { read: ElementRef })
  public wifiSignalEl: ElementRef;

  @ViewChild('currentTemp', { read: ElementRef })
  public currentTempEl: ElementRef;

  @ViewChild('pumpPress', { read: ElementRef })
  public pumpPressEl: ElementRef;

  private settings: Settings;

  constructor() {
    addIcons({ download });
    const preselection = baristaPreselection(
      inject(BeanStore).entries(),
      inject(PreparationStore).entries(),
      inject(MillStore).entries(),
      inject(ActivatedRoute).snapshot.queryParamMap.get('preparation') ??
        undefined,
    );
    this.data.bean = preselection.bean;
    this.data.method_of_preparation = preselection.preparation;
    this.data.mill = preselection.mill;

    this.settings = this.uiSettingsStorage.getSettings();
  }

  async ngOnInit() {
    this.uiHelper.deviceKeepAwake();
    this.refreshScaleConnection();
    this.bleManager
      .attachOnEvent()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((_type) => {
        if (_type === CoffeeBluetoothServiceEvent.CONNECTED_SCALE) {
          this.__connectSmartScale();
        }
        this.refreshScaleConnection();
      });
    this.connectionIntv = setInterval(() => {
      this.refreshMachineConnection();
      this.refreshScaleConnection();
    }, CONNECTION_CHECK_MS);

    if (this.platform.is('capacitor')) {
      await this.checkIfScaleIsConnected();
      // Left while the dialog was open: nothing may start after ngOnDestroy.
      if (this.destroyRef.destroyed) {
        return;
      }
    }

    this.__connectSmartScale();

    setTimeout(() => {
      this.resizeGraph();
    }, 1000);
    setTimeout(() => {
      this.showLagTime();

      this.checkIfHintShallBeShown();
    }, 5000);

    let updateSanremoYouTicker = 0;
    this.debugInformationIntv = setInterval(() => {
      try {
        if (this.isWebSocketConnected()) {
          const shotData = (
            this.brewBrewing?.brewBrewingPreparationDeviceEl
              ?.preparationDevice as SanremoYOUDevice
          ).getActualShotData();

          this.lastHeartBeatEl.nativeElement.innerText =
            shotData.localTimeString;
          this.currentTempEl.nativeElement.innerText =
            +shotData.tempBoilerCoffe.toFixed(2);
          this.pumpPressEl.nativeElement.innerText =
            +shotData.pumpPress.toFixed(2);
          if (shotData.wifiSignal) {
            this.wifiSignalEl.nativeElement.innerText = shotData.wifiSignal;
          } else {
            this.wifiSignalEl.nativeElement.innerText = 0;
          }

          if (shotData.groupStatus === 0) {
            updateSanremoYouTicker++;
            if (updateSanremoYouTicker >= 5) {
              //We use an update ticker to update just every 5 ticks (so every 5 seconds, we don't want to use another interval)
              //We're not doing any shot right now
              this.updateSanremoYOUDoses(shotData.doses);
              updateSanremoYouTicker = 0;
            }
          } else {
            //Reset the timer
            updateSanremoYouTicker = 0;
          }
        }
      } catch (ex) {
        this.lastHeartBeatEl.nativeElement.innerText = '-';
        this.currentTempEl.nativeElement.innerText = '-';
        this.pumpPressEl.nativeElement.innerText = '-';
      }
    }, 1000);
  }

  /** The machine's socket says nothing when it changes, so the screen keeps asking it. */
  private refreshMachineConnection(): void {
    this.announceChange(
      this.machineConnected,
      this.isWebSocketConnected() === true,
      'PREPARATION_DEVICE_CONNECTION',
    );
  }

  /** The Bluetooth service drops the scale without an event on disconnect(), so the check also asks. */
  private refreshScaleConnection(): void {
    const connected = this.smartScaleConnected();
    if (!connected) {
      this.deattachToFlowChange();
    }
    this.announceChange(
      this.scaleConnected,
      connected,
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE',
    );
  }

  private announceChange(
    connection: WritableSignal<boolean | undefined>,
    next: boolean,
    nameKey: string,
  ): void {
    const status = connectionAnnouncement(connection(), next);
    connection.set(next);
    if (status !== undefined) {
      this.announcer.announce(
        `${this.translate.instant(nameKey)}: ${this.translate.instant(status)}`,
      );
    }
  }

  public isWebSocketConnected() {
    return (
      this.brewBrewing?.brewBrewingPreparationDeviceEl
        ?.preparationDevice as SanremoYOUDevice
    )?.isConnected();
  }

  public isSanremoConnected() {
    return (
      (this.brewBrewing?.brewBrewingPreparationDeviceEl
        ?.preparationDevice as SanremoYOUDevice) !== undefined
    );
  }
  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  public onOrientationChange() {
    setTimeout(() => {
      this.resizeGraph();
    }, 150);
  }
  public resizeGraph() {
    try {
      const totalHeight = this.ionContent.nativeElement.offsetHeight;
      const graph = this.brewBrewing.brewBrewingGraphEl;
      const box = graph.graphBox();
      graph.resize(box.width, baristaGraphHeight(totalHeight, box.top));
    } catch (ex) {}
  }

  public smartScaleConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const scale: BluetoothScale = this.bleManager.getScale();
    return !!scale;
  }

  private __connectSmartScale() {
    if (this.smartScaleConnected()) {
      // Always attach flow.
      this.attachToFlowChange();

      setTimeout(() => {
        this.resizeGraph();
      }, 350);
    }
  }
  public attachToFlowChange() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      this.deattachToFlowChange();

      let lastScaleValues: number[] = [];
      let maxHistory: number = 4;
      this.scaleFlowChangeSubscription = scale.flowChange.subscribe((_val) => {
        const actualScaleValue: number = _val.actual;
        lastScaleValues.push(actualScaleValue);
        if (lastScaleValues.length > maxHistory) {
          lastScaleValues.shift(); // Keep only the last 4 values
        }
        if (this.brewBrewing?.timer) {
          let actualSeconds = this.brewBrewing.timer.getSeconds();
          if (this.brewBrewing.timer.isTimerRunning() === true) {
            // We are brewing

            if (actualSeconds >= 0 && actualSeconds <= 6) {
              if (lastScaleValues.length >= maxHistory) {
                const thresholdChange = lastScaleValues[3] - lastScaleValues[0];
                if (
                  thresholdChange >= -0.5 &&
                  thresholdChange <= 0.5 &&
                  (lastScaleValues[3] < -2 || lastScaleValues[3] > 100)
                ) {
                  // Cup was lifted

                  this.checkTimeframeTare(scale);
                  lastScaleValues = []; // Reset after taring
                }
              }
            }
          } else {
            //We don't tare anymore if a shot is stopped, so users can weight beans or something like this.
          }
        }
      });
    }
  }

  public tareingTimestamp = 0;

  private checkTimeframeTare(_scale: BluetoothScale) {
    if (Date.now() - this.tareingTimestamp < 1000) {
      return;
    } else {
      _scale.tare();
    }
    this.tareingTimestamp = Date.now();
  }

  public deattachToFlowChange() {
    if (this.scaleFlowChangeSubscription) {
      this.scaleFlowChangeSubscription.unsubscribe();
      this.scaleFlowChangeSubscription = undefined;
    }
  }

  public ngOnDestroy() {
    clearInterval(this.debugInformationIntv);
    clearInterval(this.connectionIntv);
    this.debugInformationIntv = undefined;
    this.connectionIntv = undefined;
    this.deattachToFlowChange();

    this.uiHelper.deviceAllowSleepAgain();

    (
      this.brewBrewing?.brewBrewingPreparationDeviceEl
        ?.preparationDevice as SanremoYOUDevice
    )?.disconnectSocket();

    /**Ok, this is a very strange issue, somehow if we swapped out
     *  from the barista mode and swapped in again, the timer was not destroyed and kept running... so we delete the whole element with the references...
     *  This may even come from, because I wrote a for loop wrongly...*/
    this.brewBrewing?.ngOnDestroy();
    delete this.brewBrewing;
  }

  public async checkIfSanremoIsStillConnectedElseShowUpAReconnectButton() {
    if (this.isSanremoConnected() === false) {
      await this.brewBrewing?.brewBrewingPreparationDeviceEl?.instancePreparationDevice();
    }
    if (this.isWebSocketConnected() !== true) {
      (
        this.brewBrewing?.brewBrewingPreparationDeviceEl
          ?.preparationDevice as SanremoYOUDevice
      )?.reconnectToSocket();
    }
    this.refreshMachineConnection();
  }

  public lastShotInformation(_data: {
    shotWeight: number;
    avgFlow: number;
    brew: Brew;
    flowProfile: BrewFlow;
    shotData: SanremoShotData;
    desiredWeight: number;
    usedProfile: string;
  }) {
    this.showLagTime();

    void this.saveBaristamodeBrew(_data);
  }

  private async saveBaristamodeBrew(_data: {
    shotWeight: number;
    avgFlow: number;
    brew: Brew;
    flowProfile: BrewFlow;
    shotData: SanremoShotData;
    desiredWeight: number;
    usedProfile: string;
  }) {
    const brewObj: BaristamodeBrew = new BaristamodeBrew();

    brewObj.brew_time = _data.brew.brew_time;
    brewObj.brew_time_milliseconds = _data.brew.brew_time_milliseconds;

    brewObj.brew_beverage_quantity = _data.shotWeight;
    brewObj.brew_beverage_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;

    brewObj.pressure_profile = _data.usedProfile;
    brewObj.desired_beverage_quantity = _data.desiredWeight;
    brewObj.stopped_by_weight = stoppedByWeight(_data.flowProfile);

    brewObj.brew_temperature = _data.brew.brew_temperature;
    brewObj.water_volume_intake = _data.shotData.counterVol;

    brewObj.method_of_preparation = _data.brew.method_of_preparation;

    let recorded: RecordedShot | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      recorded = await this.baristamodeBrewCommands.recordShot(
        brewObj,
        _data.flowProfile,
      );
      return recorded !== undefined;
    });
    if (!saved) {
      return;
    }
    if (recorded.flowProfileLost) {
      await this.uiAlert.showMessage(
        'BARISTAMODE_SHOT_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
      return;
    }
    this.manageUploadToVisualizer(toLegacyShot(recorded.shot));
  }
  private manageUploadToVisualizer(addedBrewObj: BaristamodeBrew): void {
    if (
      this.settings.visualizer_active &&
      this.settings.visualizer_upload_automatic
    ) {
      if (addedBrewObj.flow_profile) {
        this.uiLog.log('Upload shot to visualizer');
        this.visualizerService.uploadBaristamodeBrewToVisualizer(addedBrewObj);
      } else {
        this.uiLog.log('No flow profile given, dont upload');
      }
    } else {
      this.uiLog.log('Visualizer not active or upload automatic not activated');
    }
  }

  private showLagTime() {
    const device = this.brewBrewing?.brewBrewingPreparationDeviceEl
      ?.preparationDevice as SanremoYOUDevice;
    if (device) {
      const lagTimeP1 = device.getResidualLagTimeByProgram(1);
      const lagTimeP2 = device.getResidualLagTimeByProgram(2);
      const lagTimeP3 = device.getResidualLagTimeByProgram(3);
      const lagTimeM = device.getResidualLagTimeByProgram(4);

      this.lagTimeP1El.nativeElement.innerHTML = lagTimeP1;
      this.lagTimeP2El.nativeElement.innerHTML = lagTimeP2;
      this.lagTimeP3El.nativeElement.innerHTML = lagTimeP3;
      this.lagTimeMEl.nativeElement.innerHTML = lagTimeM;
    }
  }

  public async popoverActionsBrew() {
    const popover = await this.modalController.create({
      component: SettingsPopoverBluetoothActionsComponent,
      componentProps: {},
      id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.5],
      // One sheet size only: the drag handle cannot change anything, so it stays
      // out of the tab order (Ionic 9 makes it a keyboard stop by default).
      handleBehavior: 'none',
      initialBreakpoint: 0.5,
    });
    await popover.present();
    await popover.onWillDismiss();
  }

  public async toggleDevInformation() {
    if (this.devInformationEl.nativeElement.style.display === 'block') {
      this.devInformationEl.nativeElement.style.display = 'none';
    } else {
      this.devInformationEl.nativeElement.style.display = 'block';
    }
  }
  public async showPreparationEdit() {
    const preparation: Preparation = this.data.getPreparation();
    await this.uiPreparationHelper.connectDevice(preparation);
  }

  private async checkIfHintShallBeShown() {
    if (!this.isSanremoConnected()) {
      return;
    }

    const device = this.brewBrewing?.brewBrewingPreparationDeviceEl
      ?.preparationDevice as SanremoYOUDevice;
    if (!device.showInformationHintForBrewByWeightMode()) {
      //Nothing to do we already showed it
      return;
    }

    //We got no scale, so ask user to connect one.
    const choice = await this.uiAlert.showConfirmWithYesNoTranslation(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.BREW_BY_WEIGHT_HINT',
      'INFORMATION',
      'DONT_SHOW_AGAIN',
      'SKIP',
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    //Barista pressed don't show again.
    await this.brewBrewing?.brewBrewingPreparationDeviceEl.setBaristaHintHasBeenShown();
  }

  private async checkIfScaleIsConnected() {
    const checkDevices = this.uiSettingsStorage.getSettings();
    const scale_id: string = checkDevices.scale_id;
    if (scale_id) {
      //We got an scale, just needs to be connected
    } else {
      //We got no scale, so ask user to connect one.
      await this.uiAlert.showMessage(
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.NO_SCALE_CONNECTED_PLEASE_CONNECT_ONE',
        undefined,
        undefined,
        true,
      );
      await this.connectDevice(BluetoothTypes.SCALE);
    }
  }
  public async connectDevice(_type: BluetoothTypes) {
    const modal = await this.modalController.create({
      component: BluetoothDeviceChooserPopoverComponent,
      id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      componentProps: { bluetoothTypeSearch: _type },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
  private async updateSanremoYOUDoses(_doses) {
    const doses = _doses;

    if (doses) {
      const keysToCheck = ['key1', 'key2', 'key3'];

      for (const key of keysToCheck) {
        document.getElementById('sanremo_dose_' + key).innerText =
          doses[key] + ' ml';
      }
    }
  }
}

export default BaristaPage;
