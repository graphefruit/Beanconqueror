import {
  afterNextRender,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
  viewChild,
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

import type { Shot } from '../../../brew-session/brew-session';
import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { BluetoothScale, BluetoothTypes } from '../../../classes/devices';
import { Preparation } from '../../../classes/preparation/preparation';
import { sanremoProgramNamed } from '../../../classes/preparationDevice/sanremo/sanremo-programs';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { BrewBrewingPreparationDeviceComponent } from '../../../components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { LongPressDirective } from '../../../directive/long-press.directive';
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
import { toLegacyShot } from '../../../stores/baristamode/baristamode-brew.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { stopWeightParam } from '../../../stores/preparations/stop-weight-rules';
import { scaleTitle } from '../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SettingsPopoverBluetoothActionsComponent } from '../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { baristaGraphHeight } from './barista-graph-height';
import { storedShotOf, type LastShot } from './barista-shot';
import { LastShotComponent } from './last-shot.component';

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
    LastShotComponent,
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
export class BaristaPage implements OnInit, AfterViewInit, OnDestroy {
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
  private readonly injector = inject(Injector);
  private readonly devices = inject(DeviceCommands);
  private readonly storedSettings = inject(SettingsStore).settings;
  public data: Brew = new Brew();

  /** Undefined until the first reading, so that opening the screen announces nothing. */
  protected readonly machineConnected = signal<boolean | undefined>(undefined);
  protected readonly scaleConnected = signal<boolean | undefined>(undefined);
  /** The app looks by itself for one that is set up. */
  protected readonly lacksScale = computed(
    () => !this.scaleConnected() && !this.storedSettings().scale_id,
  );

  @ViewChild('ionHeader', { read: ElementRef, static: true })
  public ionHeader: ElementRef;
  @ViewChild('ionContent', { read: ElementRef, static: true })
  public ionContent: ElementRef;
  private readonly form = viewChild(BrewBrewingComponent);
  public get brewBrewing(): BrewBrewingComponent | undefined {
    return this.form();
  }
  /** Undefined before the first one. */
  protected readonly lastShot = signal<LastShot | undefined>(undefined);
  protected readonly graphShown = signal(false);

  @ViewChild('devInformation', { read: ElementRef, static: false })
  public devInformationEl: ElementRef;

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

  public ngOnInit(): void {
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

    this.__connectSmartScale();

    setTimeout(() => {
      this.resizeGraph();
    }, 1000);
    setTimeout(() => {
      this.showLagTime();
    }, 5000);

    let updateSanremoYouTicker = 0;
    this.debugInformationIntv = setInterval(() => {
      try {
        if (this.isWebSocketConnected()) {
          const shotData = this.machine().getActualShotData();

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

  public ngAfterViewInit(): void {
    this.brewBrewing
      .session()
      .events$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.kind === 'stopped') {
          void this.takeShot(event.shot);
        }
      });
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
    // A connection is said as the scale row and the connection message say
    // it, so the announcer drops the repeats.
    this.announceChange(
      this.scaleConnected,
      connected,
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE',
      () => {
        const scale = this.bleManager.getScale();
        const name = scaleTitle(
          this.settings,
          scale?.device_id ?? this.settings.scale_id,
          scale,
        );
        return `${name}, ${this.translate.instant('BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED')}`;
      },
    );
  }

  private announceChange(
    connection: WritableSignal<boolean | undefined>,
    next: boolean,
    nameKey: string,
    connectedSaid?: () => string,
  ): void {
    const status = connectionAnnouncement(connection(), next);
    connection.set(next);
    if (status === 'CONNECTED' && connectedSaid) {
      this.announcer.announce(connectedSaid());
    } else if (status !== undefined) {
      this.announcer.announce(
        `${this.translate.instant(nameKey)}: ${this.translate.instant(status)}`,
      );
    }
  }

  public isWebSocketConnected() {
    return this.machine()?.isConnected();
  }

  public isSanremoConnected() {
    return this.machine() !== undefined;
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
      setTimeout(() => {
        this.resizeGraph();
      }, 350);
    }
  }
  public ngOnDestroy() {
    clearInterval(this.debugInformationIntv);
    clearInterval(this.connectionIntv);
    this.debugInformationIntv = undefined;
    this.connectionIntv = undefined;

    this.uiHelper.deviceAllowSleepAgain();

    // Gives the machine back; the socket stays while the machine page uses it.
    void this.machinePart()?.ngOnDestroy();

    /**Ok, this is a very strange issue, somehow if we swapped out
     *  from the barista mode and swapped in again, the timer was not destroyed and kept running... so we delete the whole element with the references...
     *  This may even come from, because I wrote a for loop wrongly...*/
    this.brewBrewing?.ngOnDestroy();
  }

  public async checkIfSanremoIsStillConnectedElseShowUpAReconnectButton() {
    if (this.isSanremoConnected() === false) {
      await this.machinePart()?.instancePreparationDevice();
    }
    if (this.isWebSocketConnected() !== true) {
      this.machine()?.reconnectToSocket();
    }
    this.refreshMachineConnection();
  }

  /** The form connects it. */
  private machinePart(): BrewBrewingPreparationDeviceComponent | undefined {
    return this.brewBrewing?.brewBrewingPreparationDeviceEl;
  }

  private machine(): SanremoYOUDevice | undefined {
    return this.machinePart()?.preparationDevice as
      SanremoYOUDevice | undefined;
  }

  protected toggleGraph(): void {
    this.graphShown.update((shown) => !shown);
    if (this.graphShown()) {
      afterNextRender(() => this.resizeGraph(), { injector: this.injector });
    }
  }

  /** The session goes on to the next shot meanwhile, and leaves this one as it is. */
  private async takeShot(shot: Shot): Promise<void> {
    const { program, measured, averageFlow } = shot;
    // Before the lag is stored: that can take longer than the second after which the next shot can
    // begin, with which the machine counts anew.
    const { counterVol } = this.machine().getActualShotData();
    await this.learnLag(shot);

    const { params } = this.data.preparationDeviceBrew;
    const stored = storedShotOf(shot, {
      method: this.data.method_of_preparation,
      target: program ? params[stopWeightParam('barista', program)] : 0,
      millilitres: counterVol,
      withMilliseconds: this.settings.brew_milliseconds,
    });
    const grams = stored.brew_beverage_quantity;
    const gramsPerSecond = this.uiHelper.toFixedIfNecessary(averageFlow, 2);
    const { seconds } = measured.time;
    this.uiLog.log(
      `Setting last shot information: shotWeight=${grams}, avgFlow=${gramsPerSecond}, brewtime=${seconds}`,
    );
    this.lastShot.set({
      program,
      grams,
      gramsPerSecond,
      seconds,
      millilitres: counterVol,
    });
    this.showLagTime();
    await this.storeShot(stored, shot.flow);
  }

  /** The next shot of its program is stopped by what this one has taught. */
  private async learnLag({ lesson, program }: Shot): Promise<void> {
    if (!lesson || lesson.lag === lesson.used) {
      return;
    }
    this.uiLog.log(
      `[BBW] Auto-adjusting Lag Time from ${lesson.used} to ${lesson.lag}`,
    );
    try {
      await this.machinePart().setResidualLagTimeByProgram(
        sanremoProgramNamed(program).number,
        lesson,
      );
    } catch (error) {
      this.uiLog.error('Sanremo lag time could not be learned', error);
    }
  }

  private async storeShot(
    shot: BaristamodeBrew,
    flow: BrewFlow,
  ): Promise<void> {
    let recorded: RecordedShot | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      recorded = await this.baristamodeBrewCommands.recordShot(shot, flow);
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
    const device = this.machine();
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
    // The machine page sets the same weights per program.
    this.machinePart()?.baristaWeightsFromMachine();
  }

  protected connectScale(): Promise<void> {
    return this.devices.connect(BluetoothTypes.SCALE);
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
