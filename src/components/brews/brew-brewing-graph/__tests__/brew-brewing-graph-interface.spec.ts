import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type {
  BrewEvent,
  LoadedShot,
} from '../../../../brew-session/brew-session';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Settings } from '../../../../classes/settings/settings';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import {
  FakePressure,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import type { Viewport } from '../../graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import type { SeriesDef } from '../../graph/series-def';
import { UplotRenderer } from '../../graph/uplot-renderer';
import { ReferenceChoiceSheetComponent } from '../../reference-choice/reference-choice-sheet.component';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { flowWithMetric } from './flow-with-metric';
import { configureGraph, espressoOf, graphOn } from './graph-on';

/**
 * The maximized view, the barista page and the brew forms only talk to the
 * live graph through this interface; the chart behind it is the uPlot port.
 */
describe('BrewBrewingGraphComponent interface for its hosts', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let dark: ReturnType<typeof signal<boolean>>;
  let fixture: ComponentFixture<BrewBrewingGraphComponent>;
  let data: Brew;
  let container: HTMLElement;
  let plot: HTMLElement;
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
  let showErrorToast: jasmine.Spy;
  let modalResult: unknown;
  let storedBrews: Record<string, Brew>;
  /** The stored brews of the preparation method of the form. */
  let methodBrews: unknown[];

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
    settings = new Settings();
    dark = signal(false);
    readInternalJSONFile = jasmine.createSpy('readInternalJSONFile');
    showErrorToast = jasmine.createSpy('showErrorToast').and.resolveTo();
    modalResult = undefined;
    storedBrews = {};
    methodBrews = [];
    configureGraph(
      () => hand,
      [
        { provide: UIToast, useValue: { showErrorToast } },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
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
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: UIFileHelper, useValue: { readInternalJSONFile } },
      ],
    );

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

    data = espressoOf();
    data.config.uuid = 'brew-1';
    fixture = graphOn(hand, { data });
    component = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;
    container = element.querySelector('.graph-host');
    plot = container.querySelector('[role=img]');
  });

  afterEach(() => hand.run.dispose());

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
      expect(state.custom.boiler).toEqual({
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

    it('is set anew with each step of the brew, and leaves the curves of an imported shot behind', () => {
      const tell = (event: BrewEvent) => {
        port.setViewport.calls.reset();
        hand.run.progress.tell(event);
        return port.setViewport.calls.count();
      };
      const chips = () => component.liveChips().map(({ key }) => key);
      const forgetsImport = (event: BrewEvent) => {
        showShot({ measured: {}, flow: flowWithMetric() });
        expect(chips()).toContain('weight');
        const count = tell(event);
        expect(chips()).not.toContain('weight');
        return count;
      };
      expect(forgetsImport({ kind: 'countsAnew' })).toBe(1);
      forgetsImport({ kind: 'reset' });
      expect(tell({ kind: 'waiting', for: 'machine' })).toBe(1);
      expect(tell({ kind: 'waiting', for: 'scale' })).toBe(0);
      expect(tell({ kind: 'started', by: 'button' })).toBe(1);
      expect(tell({ kind: 'resumed' })).toBe(1);
    });

    it('shows a stored brew whole while the timer stands', async () => {
      showShot({ measured: {}, flow: flowWithMetric() });

      await draw();

      expect(lastViewport()).toEqual({ mode: 'fitAll' });
    });
  });

  describe('reference', () => {
    function referenceBrew(): Brew {
      const brew = new Brew();
      brew.config.uuid = 'ref-1';
      brew.flow_profile = 'brews/ref-1_flow_profile.json';
      return brew;
    }

    /** The choice of a reference closes with `brew`, stored as it is. */
    function chooseReference(brew: Brew): void {
      storedBrews[brew.config.uuid] = brew;
      spyOn(ReferenceChoiceSheetComponent, 'open').and.resolveTo({
        role: 'chosen',
        key: `brew:${brew.config.uuid}`,
        name: '',
      });
    }

    it('draws the chosen brew as reference', async () => {
      const file = flowWithMetric();
      readInternalJSONFile.and.resolveTo(file);
      chooseReference(referenceBrew());
      await draw();

      await component.chooseGraphToSetAsReference();

      expect(readInternalJSONFile).toHaveBeenCalledWith(
        'brews/ref-1_flow_profile.json',
      );
      expect(component.reference_profile_raw).toBe(file);
      expect(data).toEqual(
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
      data.reference_flow_profile.type = REFERENCE_GRAPH_TYPE.BREW;
      data.reference_flow_profile.uuid = 'old';
      const link = data.reference_flow_profile;
      readInternalJSONFile.and.rejectWith(new Error('not found'));
      chooseReference(referenceBrew());

      await component.chooseGraphToSetAsReference();

      expect(showErrorToast).toHaveBeenCalledOnceWith(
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

    it('reports the reference of an edited brew when the brew of that was deleted', async () => {
      data.reference_flow_profile.type = REFERENCE_GRAPH_TYPE.BREW;
      data.reference_flow_profile.uuid = 'deleted';

      await component.readReference();

      expect(showErrorToast).toHaveBeenCalledOnceWith(
        'REFERENCE_GRAPH_NOT_READ',
      );
      expect(component.reference_profile_raw).toEqual(new BrewFlow());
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
      const sensor = new FakePressure();
      const thermometer = new FakeThermometer();
      hand.devices.setPressureDevice(sensor);
      hand.devices.setTemperatureDevice(thermometer);
      fixture.detectChanges();
      const { nativeElement: pressure } = component.pressureEl;
      const { nativeElement: temperature } = component.temperatureEl;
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
      expect(temperature.textContent).toBe('? °C');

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

  it('forgets the weight that it has shown, for the live view as well', async () => {
    const scale = new SayingScale();
    hand.connect(scale);
    fixture.detectChanges();
    const shown: LiveReading[] = [];
    component.readings$.subscribe((reading) => shown.push(reading));
    await start();
    scale.weigh(14.5);
    const { nativeElement: tile } = component.smartScaleWeightEl;
    expect(tile.textContent).toBe('14.5 g');

    component.forgetWeight();
    expect(tile.textContent).toBe('? g');
    expect(shown.at(-1)).toEqual({ weight: undefined, flow: undefined });
  });

  it('writes no weight where a page does not show it', async () => {
    const scale = new SayingScale();
    hand.connect(scale);
    fixture.componentRef.setInput('shown', false);
    fixture.detectChanges();
    await start();
    scale.weigh(14.5);
    expect(component.smartScaleWeightEl.nativeElement.textContent).toBe('? g');
  });

  it('hears nothing more of a brew that goes on once it is gone', async () => {
    const sensor = new FakePressure();
    hand.devices.setPressureDevice(sensor);
    fixture.detectChanges();
    const { nativeElement: tile } = component.pressureEl;
    await start();
    const press = (actual: number) =>
      sensor.pressureChange.emit({ actual, old: 0, date: new Date() });
    press(8);
    expect(tile.textContent).toBe('8 bar');

    fixture.destroy();
    port.setViewport.calls.reset();
    press(9);
    hand.run.stop('button');
    expect(tile.textContent).toBe('8 bar');
    expect(port.setViewport).not.toHaveBeenCalled();
    expect(hand.run.readings.latest().pressure).toBe(9);
  });

  it('mounts the chart once and lets go of it when destroyed', async () => {
    await draw();
    await draw();

    fixture.destroy();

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
