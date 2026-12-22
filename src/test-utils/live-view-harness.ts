import { NgTemplateOutlet } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
  EnvironmentProviders,
  forwardRef,
  NO_ERRORS_SCHEMA,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { EMPTY, Subscription } from 'rxjs';

import { BrewFlowComponent } from '../app/brew/brew-flow/brew-flow.component';
import { BrewMaximizeControlsComponent } from '../app/brew/brew-maximize-controls/brew-maximize-controls.component';
import { Brew } from '../classes/brew/brew';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationDeviceType } from '../classes/preparationDevice';
import { Settings } from '../classes/settings/settings';
import { BrewTimerComponent } from '../components/brew-timer/brew-timer.component';
import { BrewBrewingGraphComponent } from '../components/brews/brew-brewing-graph/brew-brewing-graph.component';
import { BrewBrewingPreparationDeviceComponent } from '../components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewBrewingComponent } from '../components/brews/brew-brewing/brew-brewing.component';
import { TimerComponent } from '../components/timer/timer.component';
import { BrewBarComponent } from '../components/ui/brew-bar/brew-bar.component';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import type {
  BrewBarAction,
  BrewBarStartLabel,
} from '../interfaces/brew/brew-bar';
import { BrewFunction } from '../pipes/brew/brewFunction';
import { MillFunction } from '../pipes/mill/millFunction';
import { ToFixedPipe } from '../pipes/toFixed';
import { Announcer } from '../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../services/hapticService/haptic.service';
import { EventQueueService } from '../services/queueService/queue-service.service';
import { ScaleSwitch } from '../services/scale-switch.service';
import { TextToSpeechService } from '../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../services/theme/theme.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIExcel } from '../services/uiExcel';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIGraphStorage } from '../services/uiGraphStorage.service';
import { UIHelper } from '../services/uiHelper';
import { UILog } from '../services/uiLog';
import { UIPreparationHelper } from '../services/uiPreparationHelper';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UISettingsStorage } from '../services/uiSettingsStorage';
import { UIToast } from '../services/uiToast';
import { UIWaterStorage } from '../services/uiWaterStorage';
import { BeanStore } from '../stores/beans/bean.store';
import { BrewUsageStore } from '../stores/brews/brew-usage.store';
import { FakePressure } from '../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../stores/devices/device-state';
import { MillStore } from '../stores/mills/mill.store';
import { PreparationStore } from '../stores/preparations/preparation.store';
import { SettingsStore } from '../stores/settings/settings.store';
import { VesselStore } from '../stores/vessels/vessel.store';

const METHOD = 'method';
const nothing = () => undefined;
const done = () => Promise.resolve();

/** What a brew without a machine asks for, but no test of its views looks at. */
const WITHOUT_A_PART = [
  HapticService,
  UIAnalytics,
  UIBeanStorage,
  UIBrewHelper,
  UIBrewStorage,
  UIExcel,
  UIFileHelper,
  UIGraphStorage,
  UIPreparationHelper,
  UIPreparationStorage,
];

/** The part of the form for the machine, which finds none. */
@Component({
  selector: 'app-no-machine',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  providers: [
    {
      provide: BrewBrewingPreparationDeviceComponent,
      useExisting: forwardRef(() => NoMachineComponent),
    },
  ],
})
class NoMachineComponent {
  public readonly machine = signal({ connected: false, type: undefined });
  public readonly sanremoStart = signal<BrewBarStartLabel | undefined>(
    undefined,
  );
  public readonly importOffered = signal(false);

  public preparationDeviceConnected(): boolean {
    return false;
  }
  public getPreparationDeviceType(): PreparationDeviceType {
    return PreparationDeviceType.NONE;
  }
}

/** What the form opens a view with. */
export interface ViewOptions {
  readonly component: Type<unknown>;
  readonly id: string;
  readonly componentProps: Readonly<Record<string, unknown>>;
}

/**
 * Shows a view as Ionic does: with the props it is given, until it is
 * dismissed by its id, which finds none before it has come in.
 */
class Modals {
  /** How long the next view takes to come in. */
  public entering: Promise<void> = done();
  public readonly opened: ViewOptions[] = [];
  private readonly shown = new Map<string, ComponentRef<unknown>>();
  private readonly willDismiss = new Map<string, () => void>();

  public create(options: ViewOptions) {
    this.opened.push(options);
    const dismissed = new Promise<void>((resolve) =>
      this.willDismiss.set(options.id, resolve),
    );
    return Promise.resolve({
      present: async () => {
        const view = this.render(options);
        await this.entering;
        this.shown.set(options.id, view);
        (view.instance as { ionViewDidEnter?(): void }).ionViewDidEnter?.();
      },
      onWillDismiss: () => dismissed,
    });
  }

  public dismiss(_data: unknown, _role: unknown, id: string): Promise<boolean> {
    const view = this.shown.get(id);
    if (!view) {
      return Promise.reject(new Error('overlay does not exist'));
    }
    this.shown.delete(id);
    this.willDismiss.get(id)();
    // It leaves in an animation before it is gone.
    requestAnimationFrame(() => view.destroy());
    return Promise.resolve(true);
  }

  public closeAll(): void {
    this.shown.forEach((view) => view.destroy());
    this.shown.clear();
  }

  private render({
    component,
    componentProps,
  }: ViewOptions): ComponentRef<unknown> {
    const view = createComponent(component, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    for (const [name, value] of Object.entries(componentProps)) {
      view.setInput(name, value);
    }
    const element = view.location.nativeElement as HTMLElement;
    document.body.append(element);
    TestBed.inject(ApplicationRef).attachView(view.hostView);
    view.changeDetectorRef.detectChanges();
    // The dialog around it would give the scrolling part its height.
    Object.assign(element.querySelector('ion-content').style, {
      display: 'block',
      height: '500px',
    });
    return view;
  }
}

/**
 * The form of an espresso, rendered with its timer, its graph and a pressure
 * sensor, and the full-screen views it opens. Taps and readings go in; what
 * the views show, what is painted and what is recorded comes out.
 */
export class LiveViewHarness {
  public readonly settings = new Settings();
  /** The brew of the form, as it would be saved. */
  public readonly brew = new Brew();
  /** What a screen reader was told. */
  public readonly announced: string[] = [];
  public readonly sensor = new FakePressure();
  private answerCountdown: (answer: 'cancel') => void = nothing;
  private readonly modals = new Modals();
  /** A graph clears its canvas before it paints. */
  private readonly cleared = spyOn(
    CanvasRenderingContext2D.prototype,
    'clearRect',
  ).and.callThrough();
  private form: ComponentFixture<BrewBrewingComponent> | undefined;

  public constructor() {
    for (const field of Object.keys(this.settings.manage_parameters)) {
      this.showField(field, false);
    }
    this.showField('brew_time');
    this.settings.bluetooth_scale_maximize_on_start_timer = false;
    const method = Object.assign(new Preparation(), {
      name: 'Lever',
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    method.config.uuid = METHOD;
    this.brew.method_of_preparation = METHOD;
    spyOn(this.brew, 'getPreparation').and.returnValue(method);
    TestBed.configureTestingModule({ providers: this.providers(method) });
    this.renderOnlyTheBrew();
    // The form would load the last brew and connect the devices with it.
    spyOn(BrewBrewingComponent.prototype, 'ngAfterViewInit').and.stub();
  }

  public showField(field: string, shown = true): void {
    Object.assign(this.settings.manage_parameters, { [field]: shown });
  }

  /** Opens the form, with the sensor unless none is to be there. */
  public async open({ sensor = true } = {}): Promise<void> {
    if (sensor) {
      TestBed.inject(DeviceState).setPressureDevice(this.sensor);
    }
    this.form = TestBed.createComponent(BrewBrewingComponent);
    this.form.componentRef.setInput('data', this.brew);
    await this.form.whenStable();
    // The fields follow a few per frame, the timer among them.
    while (!this.component.timer) {
      await this.settle();
    }
  }

  /** Long enough for a view to come in or go, and for a graph to paint what is new. */
  public async settle(): Promise<void> {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }

  /** The devices of the form are found, and its graph is drawn with them. */
  public async connect(): Promise<void> {
    await this.component.brewBrewingGraphEl.instance();
    await this.settle();
  }

  /** Taps a button of the bar below the form. */
  public async press(action: BrewBarAction): Promise<void> {
    this.component.barPressed(action);
    await this.settle();
  }

  /** A device or the machine ends the brew. */
  public async stopByItself(): Promise<void> {
    this.component.timer.pauseTimer('shot_ended');
    await this.settle();
  }

  /** The user cancels the countdown before the brew saves itself. */
  public async cancelSaving(): Promise<void> {
    this.answerCountdown('cancel');
    await this.settle();
  }

  /** The timer shows another time, as after the shot of a machine was imported. */
  public async setTime(seconds: number): Promise<void> {
    this.component.timer.setTime(seconds);
    this.component.timer.changeEvent();
    await this.settle();
  }

  /** The sensor sends its next readings, in bar. */
  public send(...bars: number[]): void {
    for (const actual of bars) {
      this.sensor.pressureChange.emit({
        actual,
        old: actual,
        date: new Date(),
      });
    }
  }

  public recorded(): number[] {
    return this.component.brewBrewingGraphEl.flow_profile_raw.pressureFlow.map(
      ({ actual_pressure }) => actual_pressure,
    );
  }

  /** Sends readings; the elements whose graph paints them. */
  public async paints(...bars: number[]): Promise<string[]> {
    await this.settle();
    this.cleared.calls.reset();
    this.send(...bars);
    await this.settle();
    const elements = this.cleared.calls
      .all()
      .map(
        ({ object }) =>
          (object as CanvasRenderingContext2D).canvas.closest(
            'brew-flow, brew-brewing-graph',
          )?.localName ?? 'a view that is gone',
      );
    return [...new Set(elements)];
  }

  public async openLiveView(): Promise<void> {
    void this.component.maximizeFlowGraph();
    await this.settle();
  }

  /** Opens the live view, which has come in only once the returned function is called. */
  public openLiveViewSlowly(): () => void {
    let enter: () => void = nothing;
    this.modals.entering = new Promise((resolve) => (enter = resolve));
    void this.component.maximizeFlowGraph();
    return enter;
  }

  public openLargeControls(): Promise<void> {
    void this.component.maximizeControlButtons();
    return this.settle();
  }

  public async leaveLiveView(): Promise<void> {
    await this.modals.dismiss(
      undefined,
      undefined,
      BrewFlowComponent.COMPONENT_ID,
    );
  }

  /** The live view, null while it is closed. */
  public get liveView(): HTMLElement | null {
    return document.querySelector('brew-flow');
  }

  public get largeControls(): HTMLElement | null {
    return document.querySelector('app-brew-maximize-controls');
  }

  /** What the views were opened with, in order. */
  public get opened(): readonly ViewOptions[] {
    return this.modals.opened;
  }

  public get running(): boolean {
    return this.component.timer.isTimerRunning();
  }

  public get seconds(): number {
    return this.component.timer.getSeconds();
  }

  public close(): void {
    this.modals.closeAll();
    this.form?.destroy();
  }

  private get component(): BrewBrewingComponent {
    return this.form.componentInstance;
  }

  /** Timer, graph and bar are real, everything beside them is an empty element. */
  private renderOnlyTheBrew(): void {
    const pipes = [TranslatePipe, BrewFunction, MillFunction, ToFixedPipe];
    const parts: [Type<unknown>, Type<unknown>[]][] = [
      [
        BrewBrewingComponent,
        [
          FormsModule,
          NgTemplateOutlet,
          BrewBrewingGraphComponent,
          BrewTimerComponent,
          TimerComponent,
          NoMachineComponent,
        ],
      ],
      [BrewBrewingGraphComponent, []],
      [BrewFlowComponent, [BrewBarComponent]],
      [BrewMaximizeControlsComponent, []],
    ];
    TestBed.overrideComponent(NoMachineComponent, {
      set: { selector: 'brew-brewing-preparation-device' },
    });
    for (const [component, imports] of parts) {
      TestBed.overrideComponent(component, {
        set: { imports: [...pipes, ...imports], schemas: [NO_ERRORS_SCHEMA] },
      });
    }
  }

  private providers(method: Preparation): (Provider | EnvironmentProviders)[] {
    return [
      ...WITHOUT_A_PART.map((provide) => ({ provide, useValue: {} })),
      provideTranslateService(),
      provideZonelessChangeDetection(),
      ...this.app(),
      ...this.stored(method),
      { provide: ModalController, useValue: this.modals },
      {
        provide: Announcer,
        useValue: { announce: (text: string) => this.announced.push(text) },
      },
      {
        provide: CoffeeBluetoothDevicesService,
        useFactory: (state: DeviceState) => ({
          attachOnEvent: () => EMPTY,
          getScale: () => state.scale(),
          getPressureDevice: () => state.pressureDevice(),
          getTemperatureDevice: () => state.temperatureDevice(),
          getRefractometerDevice: nothing,
          scaleTarget: () => '',
        }),
        deps: [DeviceState],
      },
    ];
  }

  private stored(method: Preparation): Provider[] {
    const none = { entries: signal([]) };
    const settings = { getSettings: () => this.settings };
    // A brew reads them outside the injector.
    spyOn(UISettingsStorage, 'getInstance').and.returnValue(
      settings as UISettingsStorage,
    );
    return [
      { provide: UISettingsStorage, useValue: settings },
      {
        provide: SettingsStore,
        useValue: { settings: signal(this.settings) },
      },
      { provide: PreparationStore, useValue: { entries: signal([method]) } },
      { provide: BeanStore, useValue: none },
      { provide: MillStore, useValue: none },
      { provide: VesselStore, useValue: none },
      { provide: UIWaterStorage, useValue: { getAllEntries: () => [] } },
      { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
    ];
  }

  private app(): Provider[] {
    return [
      { provide: UIHelper, useValue: Object.create(UIHelper.prototype) },
      { provide: ThemeService, useValue: { dark: signal(false) } },
      { provide: ScaleSwitch, useValue: { follow: nothing } },
      { provide: TextToSpeechService, useValue: { end: nothing } },
      { provide: UILog, useValue: { warn: nothing } },
      {
        provide: UIToast,
        useValue: {
          showAutomaticSaveTimer: () =>
            new Promise((resolve) => (this.answerCountdown = resolve)),
        },
      },
      { provide: EventQueueService, useValue: {} },
      {
        provide: UIAlert,
        useValue: { showLoadingSpinner: done, hideLoadingSpinner: done },
      },
      {
        provide: Platform,
        useValue: {
          is: (name: string) => name === 'capacitor',
          platforms: () => ['capacitor'],
          pause: EMPTY,
          resume: EMPTY,
          backButton: { subscribeWithPriority: () => new Subscription() },
        },
      },
    ];
  }
}
