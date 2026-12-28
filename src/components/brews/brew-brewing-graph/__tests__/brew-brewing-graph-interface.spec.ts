import { ChangeDetectorRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { LoadedShot, Shot } from '../../../../brew-session/brew-session';
import type { MachineListener } from '../../../../brew-session/machines/brew-machine';
import { SanremoBrewMachine } from '../../../../brew-session/machines/sanremo';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Settings } from '../../../../classes/settings/settings';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import {
  FakePressure,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import type { Viewport } from '../../graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import type { SeriesDef } from '../../graph/series-def';
import { UplotRenderer } from '../../graph/uplot-renderer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** A brew file with a custom metric whose axis hides it at first. */
function flowWithMetric(): BrewFlow {
  const flow = new BrewFlow();
  flow.weight = [
    {
      timestamp: '08:00:00.000',
      brew_time: '0.0',
      actual_weight: 0,
      old_weight: 0,
      actual_smoothed_weight: 0,
      old_smoothed_weight: 0,
      calculated_real_flow: 0,
      not_mutated_weight: 0,
    },
    {
      timestamp: '08:00:01.000',
      brew_time: '1.0',
      actual_weight: 2.5,
      old_weight: 0,
      actual_smoothed_weight: 2.4,
      old_smoothed_weight: 0,
      calculated_real_flow: 0,
      not_mutated_weight: 2.6,
    },
  ];
  flow.customMetrics = {
    boiler: [{ timestamp: '08:00:00.500', brew_time: '0.5', value: 92 }],
  };
  flow.customAxes = [
    {
      key: 'boiler',
      name: 'Boiler',
      unit: '°C',
      colorLight: '#00aa00',
      colorDark: '#00ff00',
      hiddenDefault: true,
    },
  ];
  return flow;
}

/** A Meticulous shot stored before its samples had brew times. */
function legacyMeticulousFlow(): BrewFlow {
  const flow = MeticulousDevice.returnBrewFlowForShotData(
    [100, 1350, 30125].map((time, index) => ({
      time,
      shot: { weight: index * 12, pressure: 9, gravimetric_flow: 2 },
    })),
  );
  for (const samples of [flow.weight, flow.pressureFlow, flow.realtimeFlow]) {
    samples.forEach((sample) => (sample.brew_time = ''));
  }
  return flow;
}

const STORED_GRAPH = 'brews/brew-1_flow_profile.json';

/**
 * The maximized view, the barista page and the brew forms only talk to the
 * live graph through this interface; the chart behind it is the uPlot port.
 */
describe('BrewBrewingGraphComponent interface for its hosts', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  /** A device has connected or is gone. */
  let bluetooth$: Subject<CoffeeBluetoothServiceEvent>;
  let settings: Settings;
  let dark: ReturnType<typeof signal<boolean>>;
  let container: HTMLDivElement;
  let plot: HTMLDivElement;
  let port: {
    mount: jasmine.Spy;
    setSeries: jasmine.Spy;
    attach: jasmine.Spy;
    setReferences: jasmine.Spy;
    setVisible: jasmine.Spy;
    setViewport: jasmine.Spy;
    setDark: jasmine.Spy;
    resize: jasmine.Spy;
    setPaused: jasmine.Spy;
    destroy: jasmine.Spy;
  };
  let readInternalJSONFile: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let hideLoadingSpinner: jasmine.Spy;
  let modalResult: unknown;
  let storedBrews: Record<string, Brew>;
  /** The stored brews of the preparation method of the form. */
  let methodBrews: unknown[];

  function internals(): Record<string, unknown> {
    return component as unknown as Record<string, unknown>;
  }

  const lastDefs = (): SeriesDef[] =>
    port.setSeries.calls.mostRecent().args[0] as SeriesDef[];
  const attached = (): FlowSeriesBuffer =>
    port.attach.calls.mostRecent().args[0] as FlowSeriesBuffer;
  const lastViewport = (): Viewport =>
    port.setViewport.calls.mostRecent().args[0] as Viewport;

  /** The brew runs and its clock with it, as the timer of the form starts both. */
  async function start(): Promise<void> {
    settings.bluetooth_scale_maximize_on_start_timer = false;
    await hand.run.start('button');
  }

  /** Lets the chart library load and the renderer take the series. */
  async function draw(): Promise<void> {
    component.redrawGraph();
    await new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(() => {
    hand = new SessionByHand();
    bluetooth$ = new Subject();
    settings = new Settings();
    dark = signal(false);
    readInternalJSONFile = jasmine.createSpy('readInternalJSONFile');
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    hideLoadingSpinner = jasmine
      .createSpy('hideLoadingSpinner')
      .and.resolveTo();
    modalResult = undefined;
    storedBrews = {};
    methodBrews = [];
    const preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;

    const stubs = [
      TextToSpeechService,
      UIGraphStorage,
      UIPreparationHelper,
      UIPreparationStorage,
    ].map((provide) => ({ provide, useValue: {} }));
    TestBed.configureTestingModule({
      providers: [
        ...stubs,
        {
          provide: ChangeDetectorRef,
          useValue: { markForCheck: () => undefined },
        },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner,
          },
        },
        {
          provide: UIBrewStorage,
          useValue: { getEntryByUUID: (uuid: string) => storedBrews[uuid] },
        },
        {
          provide: ModalController,
          useValue: {
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () => Promise.resolve({ data: modalResult }),
              }),
          },
        },
        { provide: Platform, useValue: { is: () => true } },
        { provide: ThemeService, useValue: { dark } },
        {
          provide: BrewUsageStore,
          useValue: { storedBrewsOf: () => methodBrews },
        },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: DeviceState, useFactory: () => hand.devices },
        { provide: UIFileHelper, useValue: { readInternalJSONFile } },
        { provide: UIHelper, useValue: {} },
        { provide: UILog, useValue: { error: () => undefined } },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => hand.devices.scale(),
            attachOnEvent: () => bluetooth$,
          },
        },
      ],
    });

    port = {
      mount: spyOn(UplotRenderer.prototype, 'mount').and.resolveTo(),
      setSeries: spyOn(UplotRenderer.prototype, 'setSeries'),
      attach: spyOn(UplotRenderer.prototype, 'attach'),
      setReferences: spyOn(UplotRenderer.prototype, 'setReferences'),
      setVisible: spyOn(UplotRenderer.prototype, 'setVisible'),
      setViewport: spyOn(UplotRenderer.prototype, 'setViewport'),
      setDark: spyOn(UplotRenderer.prototype, 'setDark'),
      resize: spyOn(UplotRenderer.prototype, 'resize'),
      setPaused: spyOn(UplotRenderer.prototype, 'setPaused'),
      destroy: spyOn(UplotRenderer.prototype, 'destroy'),
    };

    component = TestBed.runInInjectionContext(
      () => new BrewBrewingGraphComponent(),
    );
    container = document.createElement('div');
    plot = document.createElement('div');
    container.append(plot);
    document.body.append(container);
    const data = new Brew();
    data.config.uuid = 'brew-1';
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    Object.assign(internals(), {
      canvaContainer: { nativeElement: container },
      profileDiv: { nativeElement: plot },
      data,
      session: () => hand.run,
      chart: () => hand.chart,
      machine: () => hand.machine,
      brewComponent: {
        maximizeFlowGraphIsShown: false,
        rearmFirstDrip: () => undefined,
        choosenPreparation: preparation,
      },
    });
    component.ngOnInit();
  });

  afterEach(() => {
    component.ngOnDestroy();
    hand.run.dispose();
    container.remove();
  });

  /** As the form shows one that is imported. */
  function showShot(shot: LoadedShot): void {
    hand.run.load(shot);
    component.shotLoaded();
  }

  describe('seriesState', () => {
    it('is empty until the graph is set up', () => {
      expect(component.seriesState()).toEqual({ custom: {} });
    });

    it('names and colours every series from the settings, hiding what they hide', async () => {
      settings.graph.ESPRESSO.calc_flow = false;
      showShot({ measured: {}, flow: flowWithMetric() });

      await draw();
      const state = component.seriesState();

      expect(state.weight).toEqual({
        visible: true,
        color: settings.graph_colors.weight.active.light,
        name: 'BREW_FLOW_WEIGHT',
      });
      expect(state.calc_flow.visible).toBeFalse();
      expect(state.custom['boiler']).toEqual({
        visible: false,
        color: '#00aa00',
        name: 'Boiler',
      });
      expect(port.setVisible).toHaveBeenCalledWith('flowPerSecond', false);
      expect(port.setVisible).toHaveBeenCalledWith('custom:boiler', false);
    });

    it('follows a chip toggle and hides the line with its reference', async () => {
      await draw();

      component.toggleChartLines('weight');
      component.toggleChartLines('boiler');

      expect(component.seriesState().weight.visible).toBeFalse();
      expect(port.setVisible).toHaveBeenCalledWith('weight', false);
      expect(port.setVisible.calls.mostRecent().args).toEqual([
        'custom:boiler',
        false,
      ]);

      component.toggleChartLines('weight');
      expect(component.seriesState().weight.visible).toBeTrue();
      expect(port.setVisible.calls.mostRecent().args).toEqual(['weight', true]);
    });

    it('takes the colours of the theme when the theme changes', async () => {
      await draw();

      dark.set(true);
      TestBed.tick();

      expect(component.seriesState().weight.color).toBe(
        settings.graph_colors.weight.active.dark,
      );
      expect(port.setDark).toHaveBeenCalledWith(true);
    });
  });

  describe('readings', () => {
    it('keeps a reading that came before the graph was set up', async () => {
      const sensor = new FakePressure();
      hand.devices.setPressureDevice(sensor);
      await start();
      sensor.pressureChange.emit({ actual: 9, old: 0, date: new Date() });

      await draw();

      expect(component.flow_profile_raw.pressureFlow.length).toBe(1);
      expect(Array.from(attached().view('pressure').y)).toEqual([9]);
      // The form offers the download while the brew is still running.
      expect(hand.run.hasData()).toBeTrue();
    });

    it('hands them on for the maximized view, each time all that somebody sends', async () => {
      const [sensor, scale] = [new FakePressure(), new SayingScale()];
      hand.devices.setPressureDevice(sensor);
      hand.connect(scale);
      const shown: LiveReading[] = [];
      component.readings$.subscribe((reading) => shown.push(reading));
      await start();

      sensor.pressureChange.emit({ actual: 8.5, old: 0, date: new Date() });
      scale.weigh(18.34);
      sensor.pressureChange.emit({ actual: 9, old: 8.5, date: new Date() });

      expect(shown).toEqual([
        { pressure: 8.5 },
        { weight: 18.3, flow: 0, pressure: 8.5 },
        { weight: 18.3, flow: 0, pressure: 9 },
      ]);
    });

    it('draws an imported shot in place of what was drawn', async () => {
      await draw();

      const shot = flowWithMetric();
      showShot({ measured: {}, flow: shot });

      expect(component.flow_profile_raw).toBe(shot);
      expect(Array.from(attached().view('weight').y)).toEqual([0, 2.5]);
      expect(attached().has('custom:boiler')).toBeTrue();
      expect(lastDefs().map((d) => d.id)).toContain('custom:boiler');
    });

    it('draws the chosen reference under the live lines, without the second scale', async () => {
      const reference = flowWithMetric();
      reference.weightSecond = reference.weight;
      component.reference_profile_raw = reference;

      await draw();

      const references = lastDefs().filter((d) => d.kind === 'reference');
      expect(references.map((d) => d.id)).toEqual(['weight']);
      expect(port.setReferences.calls.mostRecent().args[0]).not.toBeNull();
    });

    it('draws no reference when none is chosen', async () => {
      await draw();

      expect(port.setReferences.calls.mostRecent().args[0]).toBeNull();
    });
  });

  describe('time range', () => {
    it('starts with the time of the brew form until something was recorded', async () => {
      await draw();

      expect(lastViewport()).toEqual({
        mode: 'grow',
        startSec: settings.graph_time.ESPRESSO.NORMAL_SCREEN,
      });
    });

    it('starts the weight from the last brews of the method and the time from the setting', async () => {
      methodBrews = [30, 36, 40].map((time, index) => ({
        config: { unix_timestamp: index },
        brew_time: time,
        brew_beverage_quantity: time + 2,
      }));

      await draw();

      expect(lastViewport()).toEqual({
        mode: 'grow',
        startSec: settings.graph_time.ESPRESSO.NORMAL_SCREEN,
      });
      const mounted = port.mount.calls.mostRecent().args[1] as {
        axisSettings: Settings;
      };
      expect(mounted.axisSettings.graph_weight.ESPRESSO).toEqual({
        lower: settings.graph_weight.ESPRESSO.lower,
        upper: 42,
      });
      expect(mounted.axisSettings.graph_flow).toEqual(settings.graph_flow);
    });

    it('shows the whole brew once the timer is paused, without any device', async () => {
      showShot({
        measured: {},
        stoppedBy: 'button',
        flow: flowWithMetric(),
      });
      await draw();
      hand.run.resume('button');
      expect(lastViewport().mode).toBe('grow');

      hand.run.stop('button');

      expect(lastViewport()).toEqual({ mode: 'fitAll' });
    });

    it('shows a stored brew whole while the timer stands', async () => {
      showShot({ measured: {}, flow: flowWithMetric() });

      await draw();

      expect(lastViewport()).toEqual({ mode: 'fitAll' });
    });
  });

  describe('editing', () => {
    beforeEach(() => {
      component.isEdit = true;
      component.data.flow_profile = STORED_GRAPH;
    });

    for (const [name, stored] of [
      ['a brew with custom metrics', flowWithMetric()],
      ['a legacy Meticulous shot', legacyMeticulousFlow()],
    ] as const) {
      it(`saves ${name} unchanged after showing it`, async () => {
        const file = JSON.stringify(stored);
        readInternalJSONFile.and.callFake(() =>
          Promise.resolve(JSON.parse(file) as BrewFlow),
        );

        await component.readFlowProfile();
        await draw();
        component.toggleChartLines('weight');
        component.updateChart();

        expect(readInternalJSONFile).toHaveBeenCalledWith(STORED_GRAPH);
        expect(attached().length('weight')).toBe(stored.weight.length);
        expect(JSON.stringify(component.flow_profile_raw)).toBe(file);
      });
    }

    it('reports the curve of the stored brew once it is read', async () => {
      readInternalJSONFile.and.resolveTo(flowWithMetric());
      expect(hand.run.hasData()).toBeFalse();

      await component.readFlowProfile();

      expect(hand.run.hasData()).toBeTrue();
    });

    for (const file of [STORED_GRAPH, '']) {
      it(`is of a brew that is over, ${file ? 'with' : 'also without'} a graph, and has the time of its field by then`, async () => {
        const { data } = component;
        Object.assign(data, { flow_profile: file, brew_time: 30 });
        readInternalJSONFile.and.resolveTo(flowWithMetric());

        const isRead = component.readFlowProfile();
        if (file) {
          data.brew_time = 25;
        }
        await isRead;

        expect(hand.run.state()).toEqual({
          phase: 'done',
          shot: jasmine.objectContaining({
            measured: {
              time: { seconds: file ? 25 : 30, milliseconds: 0 },
            },
            stoppedBy: null,
          }) as unknown as Shot,
        });
      });
    }
  });

  it('reports a stored graph that cannot be read and keeps it out of the save', async () => {
    readInternalJSONFile.and.rejectWith(new Error('not found'));
    component.isEdit = true;
    component.data.flow_profile = STORED_GRAPH;

    await component.readFlowProfile();

    expect(showInfoToast).toHaveBeenCalledOnceWith('BREW_GRAPH_NOT_READ');
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
    expect(hand.run.hasData()).toBeFalse();
  });

  describe('reference', () => {
    function referenceBrew(): Brew {
      const brew = new Brew();
      brew.config.uuid = 'ref-1';
      brew.flow_profile = 'brews/ref-1_flow_profile.json';
      return brew;
    }

    it('draws the chosen brew as reference', async () => {
      const file = flowWithMetric();
      readInternalJSONFile.and.resolveTo(file);
      modalResult = { brew: referenceBrew() };
      await draw();

      await component.chooseGraphToSetAsReference();

      expect(readInternalJSONFile).toHaveBeenCalledWith(
        'brews/ref-1_flow_profile.json',
      );
      expect(component.reference_profile_raw).toBe(file);
      expect(internals()['data']).toEqual(
        jasmine.objectContaining({
          reference_flow_profile: jasmine.objectContaining({
            type: REFERENCE_GRAPH_TYPE.BREW,
            uuid: 'ref-1',
          }),
        }),
      );
      expect(port.setReferences.calls.mostRecent().args[0]).not.toBeNull();
    });

    it('reports a chosen reference that cannot be read and keeps the current one', async () => {
      const current = flowWithMetric();
      component.reference_profile_raw = current;
      const data = internals()['data'] as Brew;
      data.reference_flow_profile.type = REFERENCE_GRAPH_TYPE.BREW;
      data.reference_flow_profile.uuid = 'old';
      const link = data.reference_flow_profile;
      readInternalJSONFile.and.rejectWith(new Error('not found'));
      modalResult = { brew: referenceBrew() };

      await component.chooseGraphToSetAsReference();

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'REFERENCE_GRAPH_NOT_READ',
      );
      expect(component.reference_profile_raw).toBe(current);
      expect(data.reference_flow_profile).toBe(link);
      expect(data.reference_flow_profile).toEqual(
        jasmine.objectContaining({
          type: REFERENCE_GRAPH_TYPE.BREW,
          uuid: 'old',
        }),
      );
    });

    it('reports the reference of an edited brew when its brew was deleted', async () => {
      const data = internals()['data'] as Brew;
      data.flow_profile = 'brews/brew-1_flow_profile.json';
      data.reference_flow_profile.type = REFERENCE_GRAPH_TYPE.BREW;
      data.reference_flow_profile.uuid = 'deleted';
      readInternalJSONFile.and.resolveTo(flowWithMetric());
      component.isEdit = true;

      await component.instance();

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'REFERENCE_GRAPH_NOT_READ',
      );
      expect(component.reference_profile_raw).toEqual(new BrewFlow());
      expect(component.flow_profile_raw.weight.length).toBe(2);
    });
  });

  describe('size', () => {
    it('resizes the drawn graph and keeps the height in its own container', async () => {
      await draw();

      component.resize(320, 180);
      expect(port.resize).toHaveBeenCalledWith(320, 180);

      spyOnProperty(container, 'offsetWidth').and.returnValue(300);
      component.onOrientationChange();
      expect(port.resize).toHaveBeenCalledWith(300, 150);
    });

    it('does nothing before the graph is drawn', () => {
      component.resize(320, 180);

      expect(port.resize).not.toHaveBeenCalled();
    });
  });

  describe('maximized view', () => {
    let host: HTMLDivElement;

    beforeEach(() => {
      host = document.createElement('div');
    });

    /** The calls the renderer of the maximized view got. */
    function maximizedCalls(spy: jasmine.Spy): unknown[][] {
      const own = port.mount.calls
        .all()
        .find((call) => call.args[0] === host)?.object;
      return spy.calls
        .all()
        .filter((call) => call.object === own)
        .map((call) => call.args as unknown[]);
    }

    it('draws a second graph from the same buffer and keeps the graph of the form in place', async () => {
      showShot({ measured: {}, flow: flowWithMetric() });
      await draw();
      const formBuffer = attached();

      await component.showMaximized(host, 800, 400);

      expect(port.mount).toHaveBeenCalledWith(
        host,
        jasmine.objectContaining({ mode: 'live', width: 800, height: 400 }),
      );
      expect(maximizedCalls(port.attach)).toEqual([[formBuffer]]);
      expect(plot.parentElement).toBe(container);
    });

    it('starts with the maximized time there and with the time of the form in the form', async () => {
      showShot({ measured: {}, flow: flowWithMetric() });
      await draw();
      await component.showMaximized(host, 800, 400);
      hand.run.clock.start();
      port.setViewport.calls.reset();

      component.updateChart();

      const windows = port.setViewport.calls
        .all()
        .map(
          (call) => (call.args[0] as Viewport & { startSec: number }).startSec,
        );
      expect(windows).toEqual([
        settings.graph_time.ESPRESSO.NORMAL_SCREEN,
        settings.graph_time.ESPRESSO.FULL_SCREEN,
      ]);
    });

    it('hides a line in both graphs', async () => {
      await draw();
      await component.showMaximized(host, 800, 400);

      component.toggleChartLines('weight');

      expect(maximizedCalls(port.setVisible)).toContain(['weight', false]);
      expect(
        port.setVisible.calls
          .all()
          .filter((call) => call.args[0] === 'weight' && !call.args[1]),
      ).toHaveSize(2);
    });

    it('sizes only the maximized graph and lets go of it when closed', async () => {
      await draw();
      await component.showMaximized(host, 800, 400);
      port.resize.calls.reset();

      component.resizeMaximized(900, 500);
      expect(port.resize).toHaveBeenCalledOnceWith(900, 500);
      expect(maximizedCalls(port.resize)).toEqual([[900, 500]]);

      component.closeMaximized();
      expect(maximizedCalls(port.destroy)).toEqual([[]]);
      component.resizeMaximized(1000, 600);
      expect(port.resize).toHaveBeenCalledTimes(1);
    });

    /** The pauses and resumptions the renderer of the form got. */
    function formPauses(): unknown[][] {
      const form = port.mount.calls
        .all()
        .find((call) => call.args[0] === plot)?.object;
      return port.setPaused.calls
        .all()
        .filter((call) => call.object === form)
        .map((call) => call.args as unknown[]);
    }

    it('pauses the hidden graph of the form while maximized and resumes it when closed', async () => {
      await draw();
      await component.showMaximized(host, 800, 400);
      expect(formPauses().at(-1)).toEqual([true]);

      component.closeMaximized();
      expect(formPauses().at(-1)).toEqual([false]);
    });

    it('leaves the covered tiles of the form alone while maximized and brings them up to date when closed', async () => {
      const pressure = document.createElement('span');
      const temperature = document.createElement('span');
      Object.assign(internals(), {
        pressureEl: { nativeElement: pressure },
        temperatureEl: { nativeElement: temperature },
      });
      const sensor = new FakePressure();
      const thermometer = new FakeThermometer();
      hand.devices.setPressureDevice(sensor);
      hand.devices.setTemperatureDevice(thermometer);
      const press = (actual: number) =>
        sensor.pressureChange.emit({ actual, old: 0, date: new Date() });
      await start();
      await draw();
      press(1);
      await component.showMaximized(host, 800, 400);

      press(8.5);
      thermometer.temperatureChange.emit({
        actual: 92,
        old: 0,
        date: new Date(),
      });
      press(9);
      expect(pressure.textContent).toBe('1 bar');
      expect(temperature.textContent).toBe('');

      component.closeMaximized();
      expect(pressure.textContent).toBe('9 bar');
      expect(temperature.textContent).toBe('92 °C');
    });

    it('keeps the graph of the form drawing when the maximized graph does not come', async () => {
      await draw();
      port.mount.and.rejectWith(new Error('offline'));
      await component.showMaximized(host, 800, 400);
      expect(formPauses()).not.toContain([true]);

      let loaded: () => void = () => undefined;
      port.mount.and.returnValue(
        new Promise<void>((resolve) => (loaded = resolve)),
      );
      const shown = component.showMaximized(host, 800, 400);
      component.closeMaximized();
      loaded();
      await shown;
      expect(formPauses()).not.toContain([true]);
    });

    it('lets go of a graph closed before its library loaded', async () => {
      let loaded: () => void = () => undefined;
      await draw();
      port.mount.and.returnValue(
        new Promise<void>((resolve) => (loaded = resolve)),
      );
      const shown = component.showMaximized(host, 800, 400);
      component.closeMaximized();
      loaded();
      await shown;

      port.setSeries.calls.reset();
      component.redrawGraph();
      expect(port.setSeries).toHaveBeenCalledTimes(1);
    });

    it('works on without the maximized graph when the library cannot load', async () => {
      await draw();
      port.mount.and.rejectWith(new Error('offline'));

      await component.showMaximized(host, 800, 400);
      port.resize.calls.reset();
      component.resizeMaximized(900, 500);

      expect(port.resize).not.toHaveBeenCalled();
    });
  });

  it('reports the box of its container', () => {
    spyOnProperty(container, 'offsetTop').and.returnValue(42);
    spyOnProperty(container, 'offsetWidth').and.returnValue(300);

    expect(component.graphBox()).toEqual({ top: 42, width: 300 });
  });

  it('tells the barista page when its graph is opened', () => {
    const tiles = document.createElement('div');
    const graph = document.createElement('div');
    Object.assign(internals(), {
      baristamode: true,
      tileContainerEl: { nativeElement: tiles },
      graphContainerEl: { nativeElement: graph },
    });
    const shown = jasmine.createSpy('baristaGraphShown').and.callFake(() => {
      // Sized only once the graph takes room on the page.
      expect(graph.style.display).toBe('block');
    });
    component.baristaGraphShown.subscribe(shown);

    component.toggleGraphOnBaristaMode();
    component.toggleGraphOnBaristaMode();

    expect(shown).toHaveBeenCalledTimes(1);
    expect(graph.style.display).toBe('none');
  });

  describe('once it is gone, while its brew goes on', () => {
    const { SANREMO_YOU } = PreparationDeviceType;

    it('hears nothing more of the scale, of readings, of devices and of the parts of the brew', async () => {
      const [scale, sensor] = [new SayingScale(), new FakePressure()];
      const tile = document.createElement('span');
      const reached: string[] = [];
      hand.connect(scale);
      hand.devices.setPressureDevice(sensor);
      Object.assign(internals(), {
        pressureEl: { nativeElement: tile },
        brewComponent: {
          rearmFirstDrip: () => undefined,
          checkChanges: () => reached.push('checked'),
        },
      });
      spyOn(hand.run, 'stop').and.callFake((cause) => reached.push(cause));
      await start();
      const allHappens = (bar: number) => {
        scale.pressButton(SCALE_TIMER_COMMAND.STOP);
        sensor.pressureChange.emit({ actual: bar, old: 0, date: new Date() });
        bluetooth$.next(CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE);
      };
      allHappens(8);
      expect(reached).toEqual(['scaleButton', 'checked']);
      expect(tile.textContent).toBe('8 bar');

      component.ngOnDestroy();
      reached.length = 0;
      allHappens(9);

      expect(reached).toEqual([]);
      expect(tile.textContent).toBe('8 bar');
      expect(hand.run.readings.latest().pressure).toBe(9);
      expect(component.flow_profile_raw.pressureFlow.length).toBe(2);
    });

    it('takes the message away with which it covers the app until the shot shows', async () => {
      let machine: MachineListener;
      spyOn(SanremoBrewMachine.prototype, 'start').and.resolveTo();
      spyOn(SanremoBrewMachine.prototype, 'listen').and.callFake((listener) => {
        machine = listener;
        return () => undefined;
      });
      hand.connectMachine({
        type: SANREMO_YOU,
        connected: true,
        driver: {
          hasStatus: () => true,
          getShotReference: () => ({ kind: 'unknown' }),
        },
        params: { selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING },
      });
      await start();
      machine.awaitsShot('soon');
      expect(hideLoadingSpinner).not.toHaveBeenCalled();

      component.ngOnDestroy();
      await Promise.resolve();

      expect(hideLoadingSpinner).toHaveBeenCalledTimes(1);
    });
  });

  it('mounts the chart once and lets go of it when destroyed', async () => {
    spyOn(component, 'destroy').and.stub();
    await draw();
    await draw();

    component.ngOnDestroy();

    expect(port.mount).toHaveBeenCalledOnceWith(
      plot,
      jasmine.objectContaining({ mode: 'live', height: 150 }),
    );
    expect(port.destroy).toHaveBeenCalledTimes(1);
  });

  it('works on without a graph when the chart library cannot load', async () => {
    port.mount.and.rejectWith(new Error('offline'));

    await draw();
    component.resize(320, 180);

    expect(port.resize).not.toHaveBeenCalled();
    expect(component.seriesState().weight.visible).toBeTrue();
  });
});
