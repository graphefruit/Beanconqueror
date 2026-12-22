import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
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
import { Subscription } from 'rxjs';

import { UILog } from 'src/services/uiLog';
import { UIToast } from 'src/services/uiToast';
import { timerText } from '../../../brew-session/rules/timer-status';
import { sleep } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { GraphMarkButtonComponent } from '../../../components/brews/graph/graph-mark-button/graph-mark-button.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { dismissOnHardwareBack } from '../../../services/discardGuard/dismiss-on-hardware-back';
import { appLanguage } from '../../../services/i18n/app-language';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { brewBarClock } from '../../../stores/brews/brew-bar-rules';
import {
  liveDripSeconds,
  liveMeasureRow,
  LiveReading,
  liveReadingText,
  liveSources,
  LiveValue,
  MeasuredValue,
} from '../../../stores/brews/live-view-rules';
import { numberText } from '../../../stores/core/number-text';
import { openMachineSheet } from '../../preparation/machine/machine-sheet';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import { SettingsEditor } from '../../settings/settings-editor';
import type { LiveBrew } from './live-brew';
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
export class BrewFlowComponent implements OnInit, OnDestroy {
  private readonly modalController = inject(ModalController);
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
  /** The brew it shows and works. */
  public readonly brew = input.required<LiveBrew>();

  @ViewChild('timerElement', { static: false })
  public timerElement: ElementRef;

  public settings: Settings;

  private readonly releaseBack = dismissOnHardwareBack(
    this.platform,
    this.destroyRef,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    () => void this.dismiss(),
  );
  private stops: Subscription;
  private enter: () => void;
  /** Resolves once the view has come in; Ionic closes none before. */
  private readonly entered = new Promise<void>(
    (resolve) => (this.enter = resolve),
  );
  /** The sheet "View", until the user has closed it. */
  private sheet: Promise<unknown> = Promise.resolve();
  /** Sizes the graph whenever the view, the values or the camera change. */
  private graphSizes: ResizeObserver | null = null;

  public readonly isIOS = Capacitor.getPlatform() === 'ios';

  protected readonly LIVE_LABEL = LIVE_LABEL;
  protected readonly LIVE_UNIT = LIVE_UNIT;

  /** "Graph only": the measure row is hidden. */
  protected readonly graphOnly = signal(false);
  /** The first drip is taken, so the coffee extraction time runs. */
  private readonly dripTaken = signal(false);

  /** A tap on the pressure of a pressure sensor sets it to zero. */
  protected readonly pressureZeroable = computed(
    () => this.brew().devices().pressure,
  );

  protected readonly measureRow = computed(() =>
    liveMeasureRow(this.brew().devices(), this.dripTaken()),
  );

  /** Who delivers each value, by name. */
  private readonly sources = computed(() => {
    const devices = this.brew().devices();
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
    const { phase } = this.brew().bar.buttons();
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

  /** "Waiting for 0.5 g" in the place of the time while the timer waits. */
  protected readonly waitingFor = computed(() => {
    if (this.brew().bar.buttons().phase !== 'waiting') {
      return undefined;
    }
    return numberText(
      this.settings.bluetooth_scale_listening_threshold_start,
      this.language(),
      { max: 1, min: 1 },
    );
  });

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.graphOnly.set(
      this.settings.maximize_hide_value_cards_on_maximize_screen === true,
    );
    addIcons({ chevronBackOutline, optionsOutline });
  }

  public ngOnInit(): void {
    this.stops = this.brew()
      .stopped$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.returnToForm());
  }

  public async ionViewDidEnter() {
    this.focusHeading();
    const { graph, readings$, timer } = this.brew();
    const { width, height } = this.graphSize();
    await graph.show(this.brewFlowContainer.nativeElement, width, height);
    this.graphSizes = new ResizeObserver(() => {
      const size = this.graphSize();
      graph.resize(size.width, size.height);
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
    readings$
      .pipe(untilDestroyed)
      .subscribe((reading) => this.writeReading(reading));

    this.writeTime();
    timer.ticks$.pipe(untilDestroyed).subscribe(() => this.writeTime());
    this.enter();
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
    if (this.brew().bar.buttons().phase === 'running') {
      this.injector
        .get(Announcer)
        .announce(this.translate.instant('LIVE.STARTED'));
    }
  }

  private writeTime(): void {
    const { timer, firstDrip } = this.brew();
    const time = timer.now();
    const text = timerText(time, this.settings);
    const drip = liveDripSeconds(time.seconds, firstDrip.seconds());
    this.dripTaken.set(drip !== undefined);

    window.requestAnimationFrame(() => {
      if (this.timerElement?.nativeElement) {
        this.timerElement.nativeElement.textContent = text;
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
      void this.dismiss();
      return;
    }
    this.brew().bar.press(_action);
    if (_action === 'finish') {
      void this.dismiss();
    }
  }

  /**
   * A device ended the brew, which goes on in the form as after "Done". A
   * sheet the user has open stays until then, and a brew that runs again by
   * then keeps its view.
   */
  private async returnToForm(): Promise<void> {
    await this.entered;
    await this.sheet;
    const { buttons, clock } = this.brew().bar;
    if (this.stops.closed || buttons().phase !== 'done') {
      return;
    }
    const announcer = this.injector.get(Announcer);
    const words: string = this.translate.instant('LIVE.STOPPED', {
      time: clock(),
    });
    // After the focus has moved, which would cut the words off.
    await this.dismiss();
    announcer.announce(words);
  }

  /** The sheet "View": curves, "Graph only", camera and reference graph. */
  protected async openView(): Promise<void> {
    const { graph } = this.brew();
    const controls: LiveViewControls = {
      curves: graph.curves,
      graphOnly: this.graphOnly,
      camera: computed(() => (this.isIOS ? this.cameraVisible() : undefined)),
      toggleCurve: (key) => graph.toggleCurve(key),
      setGraphOnly: (on) => this.setGraphOnly(on),
      toggleCamera: () => void this.toggleCamera(),
      chooseReference: () => graph.chooseReference(),
    };
    this.sheet = openMachineSheet(
      this.modalController,
      this.platform.is('tablet'),
      LiveViewSheetComponent,
      { controls },
      this.translate.instant('LIVE.VIEW'),
    );
    await this.sheet;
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

  private writeReading(_reading: LiveReading): void {
    for (const value of Object.keys(_reading) as MeasuredValue[]) {
      this.write(
        value,
        liveReadingText(value, _reading[value], this.language()),
      );
    }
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
    this.brew().zeroPressure();
  }

  /** The brew form's own graph stays where it is; only the second one goes. */
  private releaseGraph(): void {
    this.graphSizes?.disconnect();
    this.graphSizes = null;
    this.brew().graph.close();
  }

  public dismiss(): Promise<boolean> {
    // "Done" stops the brew as well, and the view closes only once.
    this.stops.unsubscribe();
    this.releaseGraph();
    this.releaseBack();
    void this.stopCamera();
    return this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewFlowComponent.COMPONENT_ID,
    );
  }
}
