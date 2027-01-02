import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  Injector,
  type ComponentRef,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import type {
  BrewSessionDriver,
  BrewSetup,
} from '../../../../../brew-session/__tests__/brew-session-driver';
import { METHOD } from '../../../../../brew-session/__tests__/brew-surroundings';
import {
  PlugStub,
  SanremoStub,
} from '../../../../../brew-session/__tests__/machine-stubs';
import { Move2Stub } from '../../../../../brew-session/__tests__/move2-stub';
import { RecordedScale } from '../../../../../brew-session/__tests__/recorded-devices';
import espresso from '../../../../../brew-session/__tests__/recordings/espresso.json';
import filter from '../../../../../brew-session/__tests__/recordings/filter.json';
import type { WeightStop } from '../../../../../brew-session/brew-session';
import type {
  ConnectedForBrew,
  MeasureSources,
} from '../../../../../brew-session/rules/measure-sources';
import { BrewFlow } from '../../../../../classes/brew/brewFlow';
import { Settings } from '../../../../../classes/settings/settings';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../../../enums/preparations/preparationStyleTypes';
import { chartSuppliers } from '../../../../../stores/brews/live-view-rules';
import { LiveViewHarness } from '../../../../../test-utils/live-view-harness';
import { sourcesWith } from '../../../../../test-utils/sources-with';
import { liveViewport } from '../../../brew-brewing-graph/live-series-state';
import type { ChartAnnotation } from '../../../graph/brew-chart-port';
import type { SeriesId } from '../../../graph/series-def';
import { loadUplot, UplotRenderer } from '../../../graph/uplot-renderer';
import { LIVE_CHART_LOOK, type LiveChartLook } from '../live-chart-look';
import { liveMarks } from '../live-chart-rules';
import { LiveChartComponent } from '../live-chart.component';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
/** Milliseconds of real time in which a chart gets its size and is painted. */
const LONGEST_PAINT_MS = 2000;
/** A whole brew is drawn twice: up to 4.2 s on the machine of the CI, too near to the usual 5 s. */
const LONGEST_BREW_MS = 20_000;

/** How many values of the pixels differ; an empty picture is like no other. */
function differences(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const [one, other] = [a, b].map(
    (canvas) =>
      canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
        .data,
  );
  return one.length === other.length && one.some(Boolean)
    ? one.reduce((sum, value, i) => sum + Number(value !== other[i]), 0)
    : Infinity;
}

/** What a mark says of the brew; the chart names it in other words, around its plot. */
function placeOf({ id, kind, t, t2, y, axisId }: ChartAnnotation) {
  return { id, kind, t, t2, y, axisId };
}

/** A brew of half a minute whose values rise from nothing. */
function risingFlow(): BrewFlow {
  const samples = (value: string, highest: number) =>
    ['08:00:00.000', '08:00:30.000'].map((timestamp, i) => ({
      timestamp,
      brew_time: String(30 * i),
      [value]: highest * i,
    }));
  return Object.assign(new BrewFlow(), {
    weight: samples('actual_weight', 40),
    waterFlow: samples('value', 2),
    realtimeFlow: samples('flow_value', 2.4),
    pressureFlow: samples('actual_pressure', 8),
    temperatureFlow: samples('actual_temperature', 93),
    waterDispensed: samples('actual', 60),
  });
}

const NO_LOOK: LiveChartLook = {};

/**
 * Whole brews in the brew form, whose graph is the one that users know, with
 * the chart beside it on the same samples: without its own look, not one pixel
 * is another one. Once that graph is gone, there is nothing left to compare with.
 */
describe('LiveChartComponent without its look beside the graph of the brew form', () => {
  let form: LiveViewHarness;
  let driver: BrewSessionDriver;
  /** What the graphs of the form are given. */
  let given: Record<
    'attach' | 'setAnnotations' | 'setReferences',
    jasmine.Spy<jasmine.Func>
  >;
  let chart: ComponentRef<LiveChartComponent>;
  let place: HTMLElement;
  let style: PREPARATION_STYLE_TYPE;
  /** What the session tells of the brew. */
  let sources: MeasureSources;
  let stopsAt: WeightStop | null;

  const usualTimeout = jasmine.DEFAULT_TIMEOUT_INTERVAL;
  beforeAll(() => {
    jasmine.DEFAULT_TIMEOUT_INTERVAL = LONGEST_BREW_MS;
    return loadUplot();
  });
  afterAll(() => {
    jasmine.DEFAULT_TIMEOUT_INTERVAL = usualTimeout;
  });

  beforeEach(() => {
    form = new LiveViewHarness();
    ({ driver } = form);
    stopsAt = null;
    const { prototype } = UplotRenderer;
    given = {
      attach: spyOn(prototype, 'attach').and.callThrough(),
      setAnnotations: spyOn(prototype, 'setAnnotations').and.callThrough(),
      setReferences: spyOn(prototype, 'setReferences').and.callThrough(),
    };
  });

  afterEach(async () => {
    chart.destroy();
    place.remove();
    expect(await form.close())
      .withContext('gone wrong unseen')
      .toEqual([]);
  });

  const canvasIn = (view: ParentNode): HTMLCanvasElement =>
    view.querySelector('.uplot canvas');
  /** The graph of the live view, or without one that of the form. */
  const known = () =>
    canvasIn(form.liveView ?? document.querySelector('brew-brewing-graph'));
  const own = () => canvasIn(place);
  /** What the graph of the form was given last; it is the first one there is. */
  const lastGiven = (what: keyof typeof given): unknown => {
    const graph = given.attach.calls.first().object as unknown;
    return given[what].calls
      .all()
      .filter(({ object }) => object === graph)
      .at(-1).args[0];
  };

  /** Shows the chart beside the live view; `devices` are those of `setup`. */
  async function open(
    setup: Partial<BrewSetup>,
    devices: Partial<ConnectedForBrew>,
    switched: readonly SeriesId[] = [],
  ): Promise<void> {
    style = setup.style ?? ESPRESSO;
    sources = sourcesWith({ espresso: style === ESPRESSO, ...devices });
    await form.open({ scale: new RecordedScale(), ...setup });
    await form.openLiveView();
    chart = createComponent(LiveChartComponent, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      elementInjector: Injector.create({
        providers: [{ provide: LIVE_CHART_LOOK, useValue: NO_LOOK }],
      }),
    });
    place = chart.location.nativeElement as HTMLElement;
    document.body.append(place);
    TestBed.inject(ApplicationRef).attachView(chart.hostView);
    chart.setInput('method', {
      config: { uuid: METHOD, unix_timestamp: 0 },
      style_type: style,
    });
    chart.setInput('switched', new Map(switched.map((id) => [id, true])));
    chart.setInput('buffer', lastGiven('attach'));
    chart.setInput('reference', lastGiven('setReferences'));
    followBrew(knownMarks());
  }

  const knownMarks = () => lastGiven('setAnnotations') as ChartAnnotation[];

  /** The marks of the brew as a screen on the session has them. */
  function marksOfBrew(): ChartAnnotation[] {
    const { brew } = driver.result();
    const translate = TestBed.inject(TranslateService);
    return liveMarks(
      sources,
      {
        bloom: {
          seconds: brew.coffee_blooming_time,
          milliseconds: brew.coffee_blooming_time_milliseconds,
        },
        firstDrip: {
          seconds: brew.coffee_first_drip_time,
          milliseconds: brew.coffee_first_drip_time_milliseconds,
        },
        stopsAt,
      },
      style,
      (key, params) => translate.instant(key, params) as string,
      'en',
    );
  }

  /** Gives the chart what the brew is at now and the size of the graph beside it. */
  function followBrew(marks: readonly ChartAnnotation[]): void {
    const { brew, settings } = driver.result();
    const { phase } = driver.buttons();
    const timerRunning = phase === 'running';
    chart.setInput('suppliers', chartSuppliers(phase, sources));
    chart.setInput(
      'viewport',
      liveViewport({
        graphTime: settings.graph_time,
        style,
        maximized: form.liveView !== null,
        timerRunning,
        hasSamples: chart.instance.buffer().seriesIds().length > 0,
        timerSec: timerRunning ? brew.brew_time : 0,
      }),
    );
    chart.setInput('marks', marks);
    place.style.width = `${known().offsetWidth}px`;
    place.style.height = `${known().offsetHeight}px`;
    // Texts on a canvas are smoothed as those around it: the card of the form does so
    // once Ionic has loaded it, for whichever spec.
    const smoothing = '-webkit-font-smoothing';
    place.style.setProperty(
      smoothing,
      getComputedStyle(known()).getPropertyValue(smoothing),
    );
  }

  /** As the screen does, the chart hears of the start before anything is measured. */
  async function start(): Promise<void> {
    await driver.press('start');
    followBrew(knownMarks());
  }

  /** Ends the test at the first picture that differs, as each one after it would be waited for again. */
  async function expectSamePicture(moment: string): Promise<void> {
    const marks = knownMarks();
    expect(marksOfBrew().map(placeOf))
      .withContext(`marks ${moment}`)
      .toEqual(marks.map(placeOf));
    const differing = () => (own() ? differences(known(), own()) : Infinity);
    const asked = performance.now();
    do {
      // Again each time: the view beside it can still come in, go or get its size.
      followBrew(marks);
      await form.settle();
    } while (differing() > 0 && performance.now() - asked < LONGEST_PAINT_MS);
    if (differing() > 0) {
      throw new Error(`Another picture ${moment}: ${differing()} differences`);
    }
  }

  it('is the same from before an espresso to its end, over a pause, and is not built anew', async () => {
    await open({}, { scale: true, pressureSensor: true });
    await expectSamePicture('before the start');
    const prepared = own();

    await start();
    await driver.play(espresso, { to: 3000 });
    await expectSamePicture('after 3 s');
    await driver.play(espresso, { from: 3000, to: 24_000 });
    await expectSamePicture('after 24 s');
    await driver.press('finish');
    await expectSamePicture('done, in the form');
    await driver.wait(5000);
    await driver.press('resume');
    await driver.play(espresso, { from: 24_000, to: 27_000 });
    await driver.press('bloom');
    await driver.play(espresso, { from: 27_000, to: 30_000 });
    await expectSamePicture('after a pause, with a mark set since');
    expect(own()).toBe(prepared);
  });

  it('is the same for a Sanremo that stops at a weight, over a reference, with the water switched on', async () => {
    stopsAt = { grams: 36, by: 'machine' };
    await open(
      {
        pressure: undefined,
        machine: new SanremoStub({ stopAtWeight: 36 }),
        compareWith: risingFlow(),
      },
      { machine: PreparationDeviceType.SANREMO_YOU, scale: true },
      ['waterDispensed', 'waterDispensedFlowSecond'],
    );
    await expectSamePicture('before the start');
    const prepared = own();

    await start();
    await driver.play({ readings: espresso.readings }, { to: 20_000 });
    await expectSamePicture('in the shot');
    expect(own()).toBe(prepared);
  });

  it('is the same for a Move 2, whose temperature of the start is a line from before the shot to its end', async () => {
    stopsAt = { grams: 36, by: 'machine' };
    await open(
      { pressure: undefined, machine: new Move2Stub({ stopAtWeight: 36 }) },
      { machine: PreparationDeviceType.MOVE2, scale: true },
    );
    const lines = () => chart.instance.curves().map(({ key }) => key);
    const ready = lines();
    expect(ready).toContain('temperature');
    await expectSamePicture('before the start');

    await start();
    await driver.play({ readings: espresso.readings }, { to: 10_000 });
    await expectSamePicture('in the shot');
    await driver.press('finish');
    await expectSamePicture('done, in the form');
    expect(lines()).toEqual(ready);
  });

  it('is the same for a pour over whose flow is shown with each reading, and in which a webhook is called', async () => {
    const plug = new PlugStub(36);
    plug.install();
    stopsAt = { grams: 36, by: 'webhook' };
    const { graph } = new Settings();
    graph.FILTER.realtime_flow = true;
    await open(
      {
        style: POUR_OVER,
        pressure: undefined,
        settings: { graph, brew_by_weight_webhook: plug.webhook },
      },
      { scale: true },
    );
    await start();
    await driver.play(filter, { to: 30_000 });
    await driver.press('bloom');
    await driver.play(filter, { from: 30_000, to: 90_000 });
    await expectSamePicture('after the bloom');
  });
});
