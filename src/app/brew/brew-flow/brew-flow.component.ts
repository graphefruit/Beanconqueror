import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  runInInjectionContext,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, optionsOutline } from 'ionicons/icons';

import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { CameraPreview } from '@capgo/camera-preview';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { UIHelper } from 'src/services/uiHelper';
import { UILog } from 'src/services/uiLog';
import { UIToast } from 'src/services/uiToast';
import { timerDisplayFormat } from '../../../brew-session/rules/timer-status';
import { Brew } from '../../../classes/brew/brew';
import { sleep } from '../../../classes/devices';
import { PressureDevice } from '../../../classes/devices/pressureBluetoothDevice';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import {
  LiveCurve,
  liveCurves,
} from '../../../components/brews/brew-brewing-graph/live-series-state';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import type { Box } from '../../../components/brews/graph/brew-chart-port';
import { GraphMarkButtonComponent } from '../../../components/brews/graph/graph-mark-button/graph-mark-button.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { dismissOnHardwareBack } from '../../../services/discardGuard/dismiss-on-hardware-back';
import { appLanguage } from '../../../services/i18n/app-language';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { brewBarClock } from '../../../stores/brews/brew-bar-rules';
import {
  LiveDevices,
  liveDripSeconds,
  liveMeasureRow,
  liveReadingText,
  liveSources,
  LiveValue,
} from '../../../stores/brews/live-view-rules';
import { numberText } from '../../../stores/core/number-text';
import { openMachineSheet } from '../../preparation/machine/machine-sheet';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import { SettingsEditor } from '../../settings/settings-editor';
import {
  LiveViewControls,
  LiveViewSheetComponent,
} from './live-view-sheet.component';

/** The name of each value of the measure row. */
const LIVE_LABEL: Readonly<Record<LiveValue, string>> = {
  weight: 'BREW_FLOW_WEIGHT',
  flow: 'LIVE.FLOW',
  pressure: 'BREW_PRESSURE_FLOW',
  temperature: 'BREW_TEMPERATURE_REALTIME',
  dripTime: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
};

const LIVE_UNIT: Readonly<Record<LiveValue, string>> = {
  weight: 'g',
  flow: 'g/s',
  pressure: 'bar',
  temperature: '°C',
  dripTime: '',
};

@Component({
  selector: 'brew-flow',
  templateUrl: './brew-flow.component.html',
  styleUrls: ['./brew-flow.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    BrewBarComponent,
    IonHeader,
    IonGrid,
    IonRow,
    IonCol,
    IonContent,
    IonFooter,
    GraphMarkButtonComponent,
  ],
})
export class BrewFlowComponent implements OnDestroy, OnInit {
  private readonly modalController = inject(ModalController);
  readonly uiHelper = inject(UIHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly uiLog = inject(UILog);
  private readonly uiToast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly language = appLanguage();

  public static readonly COMPONENT_ID: string = 'brew-flow';

  @ViewChild('brewFlowContent', { read: ElementRef })
  public brewFlowContent: ElementRef;
  @ViewChild('brewFlowContainer', { read: ElementRef })
  public brewFlowContainer: ElementRef<HTMLElement>;
  @ViewChild('informationContainer', { read: ElementRef })
  public informationContainer: ElementRef<HTMLElement>;

  /** The camera is started a second after its column is shown. */
  public readonly cameraVisible = signal(false);
  private cameraResize: PluginListenerHandle | undefined;
  /** The plugin's proxy cannot be replaced in a test, the field can. */
  private readonly camera: Pick<
    typeof CameraPreview,
    'start' | 'stop' | 'addListener' | 'setPreviewSize'
  > = CameraPreview;
  // Ionic's modal sets these as properties, not as signal inputs.
  @Input() private brewFlowGraphEvent: EventEmitter<any>;
  @Input() private brewPressureGraphEvent: EventEmitter<any>;
  @Input() private brewTemperatureGraphEvent: EventEmitter<any>;
  @Input() private brewTimerTickedEvent: EventEmitter<any>;

  @Input() public brew: Brew;
  @Input() public brewComponent: BrewBrewingComponent;

  @ViewChild('timerElement', { static: false })
  public timerElement: ElementRef;

  public settings: Settings;

  private readonly releaseBack = dismissOnHardwareBack(
    this.platform,
    this.destroyRef,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    () => this.dismiss(),
  );
  /** Sizes the graph whenever the view, the values or the camera change. */
  private graphSizes: ResizeObserver | null = null;
  protected readonly locateFirstDrip = (): Box | null =>
    this.brewComponent?.brewBrewingGraphEl?.firstDripBox(true) ?? null;

  public readonly isIOS = Capacitor.getPlatform() === 'ios';

  protected readonly LIVE_LABEL = LIVE_LABEL;
  protected readonly LIVE_UNIT = LIVE_UNIT;

  /** The name of the preparation, the one heading of the view. */
  protected readonly title = signal('');
  /** "Graph only": the measure row is hidden. */
  protected readonly graphOnly = signal(false);
  /** The first drip is taken, so the coffee extraction time runs. */
  private readonly dripTaken = signal(false);

  /**
   * What delivers values. The graph and the machine publish which devices
   * are connected, so the row follows a device that connects or goes while
   * the view is open.
   */
  private readonly devices = computed<LiveDevices>(() => {
    const graph = this.brewComponent?.graph();
    const machine = this.brewComponent?.brewBrewingPreparationDeviceEl;
    return {
      scale: graph?.uiSmartScaleConnected === true,
      pressure: graph?.uiPressureConnected === true,
      temperature: graph?.uiTemperatureConnected === true,
      machine:
        machine?.uiPreparationDeviceConnected === true
          ? (machine.uiPreparationDeviceType ?? null)
          : null,
      espresso:
        this.brew?.getPreparation().style_type ===
        PREPARATION_STYLE_TYPE.ESPRESSO,
    };
  });

  /** A tap on the pressure of a pressure sensor sets it to zero. */
  protected readonly pressureZeroable = computed(() => this.devices().pressure);

  protected readonly measureRow = computed(() =>
    liveMeasureRow(
      this.devices(),
      // Until the shot begins the brew can have the first drip of the last one.
      this.dripTaken() && this.waitingFor() === undefined,
    ),
  );

  /** Who delivers each value, by name. */
  private readonly sources = computed(() => {
    const devices = this.devices();
    return liveSources(devices, {
      scale: this.bleManager.getScale?.()?.device_name,
      pressure: this.bleManager.getPressureDevice?.()?.device_name,
      temperature: this.bleManager.getTemperatureDevice?.()?.device_name,
      machine: devices.machine
        ? this.translate.instant(MACHINE_TYPE_KEYS[devices.machine])
        : undefined,
    });
  });

  /** What a screen reader says after each value: its device, always. */
  protected readonly spokenSource = computed(() => {
    const spoken: Partial<Record<LiveValue, string>> = {};
    for (const source of this.sources()) {
      spoken[source.value] = source.names.join(', ');
    }
    spoken.flow = spoken.weight;
    return spoken;
  });

  /** "Weight: Bookoo Themis · Pressure: Sanremo YOU", before the start only. */
  protected readonly sourceLine = computed(() => {
    const phase = this.brewComponent?.barButtons().phase;
    if (phase !== 'before' && phase !== 'waiting') {
      return '';
    }
    return this.sources()
      .map(
        (source) =>
          `${this.translate.instant(LIVE_LABEL[source.value])}: ${source.names.join(', ')}`,
      )
      .join(' · ');
  });

  /** A device that stopped sending, in the place of the sources. */
  protected readonly faults = computed(
    () => this.brewComponent?.graph()?.deviceSilenceHints() ?? [],
  );

  /** "Waiting for 0.5 g", or for the machine, in the place of the time. */
  protected readonly waitingFor = computed(() => {
    const buttons = this.brewComponent?.barButtons();
    if (buttons?.phase !== 'waiting') {
      return undefined;
    }
    if (buttons.main === 'stopWaiting') {
      return this.translate.instant('LIVE.WAITING_MACHINE') as string;
    }
    const weight = numberText(
      this.settings.bluetooth_scale_listening_threshold_start,
      this.language(),
      { max: 1, min: 1 },
    );
    return this.translate.instant('LIVE.WAITING', { weight }) as string;
  });

  protected readonly weightIgnored = computed(
    () => this.brewComponent?.barIgnored() === true,
  );

  /** The curves of the sheet "View", as the graph has them. */
  private readonly curves = computed<LiveCurve[]>(() => {
    const series = this.brewComponent?.graph()?.seriesState();
    return series ? liveCurves(series) : [];
  });

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.graphOnly.set(
      this.settings.maximize_hide_value_cards_on_maximize_screen === true,
    );
    addIcons({ chevronBackOutline, optionsOutline });
  }

  public ngOnInit() {
    this.title.set(this.brew?.getPreparation().name ?? '');
  }

  public async ionViewDidEnter() {
    this.focusHeading();
    const graph = this.brewComponent.brewBrewingGraphEl;
    const { width, height } = this.graphSize();
    await graph.showMaximized(
      this.brewFlowContainer.nativeElement,
      width,
      height,
    );
    this.graphSizes = new ResizeObserver(() => {
      const size = this.graphSize();
      graph.resizeMaximized(size.width, size.height);
    });
    for (const el of [
      this.brewFlowContent.nativeElement,
      this.brewFlowContainer.nativeElement,
      this.informationContainer.nativeElement,
    ]) {
      this.graphSizes.observe(el);
    }

    // The readings and the time change many times a second; they are
    // written into their elements directly and need no change detection.
    const untilDestroyed = takeUntilDestroyed(this.destroyRef);
    this.brewFlowGraphEvent
      .pipe(untilDestroyed)
      .subscribe((_val) => this.setActualScaleInformation(_val));
    this.brewPressureGraphEvent
      .pipe(untilDestroyed)
      .subscribe((_val) => this.setActualPressureInformation(_val));
    this.brewTemperatureGraphEvent
      .pipe(untilDestroyed)
      .subscribe((_val) => this.setActualTemperatureInformation(_val));

    this.__writeTimeNative();
    this.brewTimerTickedEvent
      .pipe(untilDestroyed)
      .subscribe(() => this.__writeTimeNative());
  }

  /** The focus starts on the heading; a running brew says it is recorded. */
  private focusHeading(): void {
    const heading = (this.brewFlowContent?.nativeElement as HTMLElement)
      ?.closest('.ion-page')
      ?.querySelector<HTMLElement>('ion-header [role="heading"]');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
    if (this.brewComponent?.barButtons().phase === 'running') {
      this.injector
        .get(Announcer)
        .announce(this.translate.instant('LIVE.STARTED'));
    }
  }

  private __writeTimeNative() {
    const format = timerDisplayFormat(
      this.brew.brew_time >= 3600,
      this.settings,
    );
    const writingVal = String(
      this.settings.brew_milliseconds === false
        ? this.uiHelper.formatSeconds(this.brew.brew_time, format)
        : this.uiHelper.formatSecondsAndMilliseconds(
            this.brew.brew_time,
            this.brew.brew_time_milliseconds,
            format,
          ),
    );
    const drip = liveDripSeconds(
      this.brew.brew_time,
      this.brew.coffee_first_drip_time,
    );
    this.dripTaken.set(drip !== undefined);

    window.requestAnimationFrame(() => {
      if (this.timerElement?.nativeElement) {
        this.timerElement.nativeElement.textContent = writingVal;
      }
      if (drip !== undefined) {
        this.write('dripTime', brewBarClock(drip));
      }
    });
  }

  /** The graph takes the width of its column and the height below the values. */
  private graphSize(): { width: number; height: number } {
    return {
      width: this.brewFlowContainer.nativeElement.offsetWidth,
      height:
        this.brewFlowContent.nativeElement.offsetHeight -
        this.informationContainer.nativeElement.offsetHeight,
    };
  }

  /** A button of the bar. After "Done" the brew goes on in the form. */
  protected barPressed(_action: BrewBarAction): void {
    if (_action === 'save' || _action === 'rate') {
      this.dismiss();
      return;
    }
    this.brewComponent.barPressed(_action);
    if (_action === 'finish') {
      this.dismiss();
    }
  }

  /** The sheet "View": curves, "Graph only", camera and reference graph. */
  protected async openView(): Promise<void> {
    const controls: LiveViewControls = {
      curves: this.curves,
      graphOnly: this.graphOnly,
      camera: computed(() => (this.isIOS ? this.cameraVisible() : undefined)),
      toggleCurve: (key) =>
        this.brewComponent.brewBrewingGraphEl.toggleChartLines(key),
      setGraphOnly: (on) => this.setGraphOnly(on),
      toggleCamera: () => void this.toggleCamera(),
      chooseReference: () =>
        void this.brewComponent.chooseGraphToSetAsReference(),
    };
    await openMachineSheet(
      this.modalController,
      this.platform.is('tablet'),
      LiveViewSheetComponent,
      { controls },
      this.translate.instant('LIVE.VIEW'),
    );
  }

  private setGraphOnly(on: boolean): void {
    this.graphOnly.set(on);
    const editor = runInInjectionContext(
      this.injector,
      () => new SettingsEditor(),
    );
    void editor.change({ maximize_hide_value_cards_on_maximize_screen: on });
  }

  /** Writes a reading into its place in the measure row. */
  private write(_value: LiveValue, _text: string | number): void {
    const element = this.informationContainer?.nativeElement.querySelector(
      `[data-value="${_value}"]`,
    );
    if (element) {
      element.textContent = String(_text);
    }
  }

  public pressureDeviceConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }
    if (
      this.brewComponent?.brewBrewingPreparationDeviceEl?.preparationDeviceConnected() &&
      this.brewComponent?.brewBrewingPreparationDeviceEl?.getPreparationDeviceType() ===
        PreparationDeviceType.METICULOUS
    ) {
      return true;
    }
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    return !!pressureDevice;
  }

  public setActualScaleInformation(_val: any) {
    this.writeReading('weight', _val.scaleWeight);
    this.writeReading('flow', _val.smoothedWeight);
  }

  public setActualPressureInformation(_val: any) {
    this.writeReading('pressure', _val.pressure);
  }

  public setActualTemperatureInformation(_val: any) {
    this.writeReading('temperature', _val.temperature);
  }

  private writeReading(
    _value: Exclude<LiveValue, 'dripTime'>,
    _reading: unknown,
  ): void {
    this.write(_value, liveReadingText(_value, _reading, this.language()));
  }

  private async __resizeCamera() {
    if (this.cameraVisible() && Capacitor.getPlatform() !== 'web') {
      await sleep(500);
      const rect = document
        .getElementById('cameraPreview')
        ?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      await this.camera
        .setPreviewSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          y: Math.round(rect.y),
          x: Math.round(rect.x),
        })
        .catch((error: unknown) => {
          this.uiLog.error('Camera preview could not be resized', error);
        });
    }
  }

  /** Starts the camera beside the graph; a camera that fails is reported. */
  private async startCamera(): Promise<void> {
    if (!this.cameraVisible()) {
      return;
    }
    try {
      const rect = document
        .getElementById('cameraPreview')
        .getBoundingClientRect();
      await this.camera.start({
        disableAudio: true,
        parent: 'cameraPreview',
        position: 'front',
        toBack: false,
        ...(Capacitor.getPlatform() === 'web'
          ? {}
          : {
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              y: Math.round(rect.y),
              x: Math.round(rect.x),
            }),
      });
      this.cameraResize = await this.camera.addListener(
        'screenResize',
        () => void this.__resizeCamera(),
      );
    } catch (error) {
      this.uiLog.error('Camera could not be started', error);
      this.cameraVisible.set(false);
      void this.uiToast.showInfoToast('CAMERA_COULD_NOT_BE_STARTED');
      return;
    }
    setTimeout(() => {
      void this.__resizeCamera();
    }, 250);
  }

  /** Stops the camera; one that does not stop is logged. */
  private async stopCamera(): Promise<void> {
    if (!this.cameraVisible()) {
      return;
    }
    const resize = this.cameraResize;
    this.cameraResize = undefined;
    try {
      await resize?.remove();
      await this.camera.stop();
    } catch (error) {
      this.uiLog.error('Camera could not be stopped', error);
    }
    this.cameraVisible.set(false);
  }
  public async toggleCamera() {
    if (this.cameraVisible()) {
      await this.stopCamera();
    } else {
      this.cameraVisible.set(true);
      setTimeout(() => {
        void this.startCamera();
      }, 1000);
    }
  }

  public ngOnDestroy(): void {
    this.releaseGraph();
    void this.stopCamera();
  }

  /** A tap on the pressure; space would scroll the page as well. */
  protected zeroPressure(_event?: Event): void {
    _event?.preventDefault();
    this.resetPressure();
  }

  public resetPressure() {
    if (this.pressureDeviceConnected()) {
      const pressureDevice: PressureDevice =
        this.bleManager.getPressureDevice();
      try {
        pressureDevice.updateZero();
      } catch (ex) {}
    }
  }

  /** The brew form's own graph stays where it is; only the second one goes. */
  private releaseGraph(): void {
    this.graphSizes?.disconnect();
    this.graphSizes = null;
    this.brewComponent?.brewBrewingGraphEl?.closeMaximized();
  }

  public dismiss() {
    this.releaseGraph();
    this.releaseBack();
    void this.stopCamera();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewFlowComponent.COMPONENT_ID,
    );
  }
}
