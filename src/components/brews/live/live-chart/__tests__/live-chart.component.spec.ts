import {
  afterEveryRender,
  Component,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../../assets/i18n/de.json';
import en from '../../../../../assets/i18n/en.json';
import type { Suppliers } from '../../../../../brew-session/rules/measure-sources';
import { BrewFlow } from '../../../../../classes/brew/brewFlow';
import { Settings } from '../../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../../interfaces/settings/iSettings';
import { ThemeService } from '../../../../../services/theme/theme.service';
import { UILog } from '../../../../../services/uiLog';
import { BrewUsageStore } from '../../../../../stores/brews/brew-usage.store';
import { SettingsStore } from '../../../../../stores/settings/settings.store';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { NO_SUPPLIERS } from '../../../../../test-utils/no-suppliers';
import { fileTranslator } from '../../../../../test-utils/translator';
import type { ChartAnnotation, Viewport } from '../../../graph/brew-chart-port';
import { FlowSeriesBuffer } from '../../../graph/flow-series-buffer';
import type {
  FixedSeriesId,
  SeriesId,
  SeriesKind,
} from '../../../graph/series-def';
import { loadUplot, UplotRenderer } from '../../../graph/uplot-renderer';
import { liveMarks, type SwitchedLines } from '../live-chart-rules';
import { LiveChartComponent } from '../live-chart.component';
import { columnsOf, watchPainting, type PaintedFrame } from './painted';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
const text = fileTranslator(en);
const method = (style: PREPARATION_STYLE_TYPE, uuid = 'method') => ({
  config: { uuid, unix_timestamp: 0 },
  style_type: style,
});
const by = (some: Partial<Suppliers>): Suppliers => ({
  ...NO_SUPPLIERS,
  ...some,
});
const SCALE = by({ weight: 'scale' });
const SCALE_AND_SENSOR = by({ weight: 'scale', pressure: 'pressureSensor' });
const SANREMO = by({
  pressure: 'machine',
  temperature: 'machine',
  water: 'machine',
});
const BEFORE: Viewport = { mode: 'grow', startSec: 60 };
const running = (nowSec: number): Viewport => ({ ...BEFORE, nowSec });

/** A line in the light mode, as the canvas names its colour; that of the reference is dashed. */
const line = (id: FixedSeriesId, kind: SeriesKind = 'live') => ({
  colour: DEFAULT_GRAPH_COLORS[id].active.light.toLowerCase(),
  dashed: kind === 'reference',
});

@Component({
  template: `
    <div
      [style.width.px]="width()"
      [style.height.px]="300"
      [style.visibility]="seen() ? 'visible' : 'hidden'"
    >
      <app-live-chart
        style="height: 100%"
        [buffer]="buffer()"
        [reference]="reference()"
        [marks]="marks()"
        [viewport]="viewport()"
        [suppliers]="suppliers()"
        [method]="method()"
        [only]="only()"
        [(switched)]="switched"
        [paused]="paused()"
      />
    </div>
  `,
  imports: [LiveChartComponent],
})
class HostComponent {
  public readonly width = signal(390);
  public readonly seen = signal(true);
  public readonly buffer = signal(new FlowSeriesBuffer());
  public readonly reference = signal<FlowSeriesBuffer | null>(null);
  public readonly marks = signal<readonly ChartAnnotation[]>([]);
  public readonly viewport = signal<Viewport>(BEFORE);
  public readonly suppliers = signal(SCALE);
  public readonly method = signal(method(ESPRESSO));
  public readonly only = signal<readonly SeriesId[] | undefined>(undefined);
  public readonly switched = signal<SwitchedLines>(new Map());
  public readonly paused = signal(false);
  public readonly chart = viewChild.required(LiveChartComponent);
}

type HostState = {
  -readonly [K in keyof HostComponent]: HostComponent[K] extends WritableSignal<
    infer T
  >
    ? T
    : never;
};

describe('LiveChartComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let settings: WritableSignal<ISettings>;
  let dark: WritableSignal<boolean>;
  /** The stored brews of each method. */
  let brews: WritableSignal<Record<string, unknown[]>>;
  let frames: PaintedFrame[];
  let logError: jasmine.Spy;

  beforeAll(() => loadUplot());

  beforeEach(() => {
    runFramesAtOnce();
    frames = watchPainting();
    settings = signal(new Settings());
    dark = signal(false);
    brews = signal({});
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: SettingsStore, useValue: { settings } },
        { provide: ThemeService, useValue: { dark } },
        { provide: UILog, useValue: { error: logError } },
        {
          provide: BrewUsageStore,
          useValue: {
            storedBrewsOf: (_key: string, uuid: string) => brews()[uuid] ?? [],
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('de', de);
  });

  /** Lets signals, effects and frames run; a size takes a frame of the screen. */
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 3; turn++) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  async function set(state: Partial<HostState>): Promise<void> {
    for (const [key, value] of Object.entries(state)) {
      (host[key as keyof HostState] as WritableSignal<unknown>).set(value);
    }
    await settle();
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const canvas = () => element().querySelector('canvas');
  const isDrawn = () => canvas() !== null;

  /** Renders the chart and waits until it is drawn, unless it `staysEmpty`. */
  async function create(
    state: Partial<HostState> = {},
    { staysEmpty = false } = {},
  ): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    await set(state);
    const turns = staysEmpty ? 5 : 40;
    for (let turn = 0; turn < turns && !isDrawn(); turn++) {
      await settle();
    }
    expect(isDrawn()).withContext('drawn').toBe(!staysEmpty);
  }

  /** Whether anything is painted at half the height of the plot, at this share of its width. */
  function isPaintedAt(share: number): boolean {
    const plot = element().querySelector<HTMLElement>('.u-over');
    const painted = canvas();
    const ratio = painted.width / painted.offsetWidth;
    const x = (plot.offsetLeft + plot.offsetWidth * share) * ratio;
    const y = (plot.offsetTop + plot.offsetHeight / 2) * ratio;
    return painted
      .getContext('2d')
      .getImageData(Math.round(x), Math.round(y) - 2, 1, 5)
      .data.some(Boolean);
  }

  /** What the last frame has painted. */
  const texts = () => frames.at(-1).texts.map(({ text }) => text);
  const axes = () => columnsOf(frames.at(-1));
  const lines = () => frames.at(-1).lines;

  describe('its first drawing', () => {
    it('has the axes of what the devices send, before the first sample', async () => {
      await create({ suppliers: SCALE_AND_SENSOR });
      expect(axes()).toEqual([
        ['g', '50', '25', '0'],
        ['bar', '9', '4.5', '0'],
      ]);
      expect(texts()).toEqual(jasmine.arrayContaining(['0:00', '1:00']));
    });

    it('has no axis of a weight that nobody sends', async () => {
      await create({ suppliers: by({ pressure: 'pressureSensor' }) });
      expect(axes()).toEqual([['bar', '9', '4.5', '0']]);
    });

    it('has the reference where nothing is measured, with its axes, dashed and in the colours of the lines', async () => {
      const reference = new FlowSeriesBuffer();
      for (const [id, value] of [
        ['weight', 20],
        ['pressure', 9],
      ] as const) {
        reference.append(id, 0, value);
        reference.append(id, 30, value);
      }
      await create({ reference, suppliers: NO_SUPPLIERS });
      expect(lines()).toEqual([
        jasmine.objectContaining({ dashed: false }),
        line('weight', 'reference'),
        line('pressure', 'reference'),
      ]);
      expect(axes().map(([unit]) => unit)).toEqual(['g', 'bar']);
    });

    it('has the line where the brew stops', async () => {
      const stopsAt = { grams: 36, by: 'machine' } as const;
      await create({
        marks: liveMarks(SCALE, { stopsAt }, ESPRESSO, text, 'en'),
      });
      expect(axes()[0]).toEqual(['g', '50', '36', 'Stop', '25', '0']);
    });

    it('comes while nobody sees it, so that it is there at the start', async () => {
      await create({ seen: false });
      expect(axes()[0]).toEqual(['g', '50', '25', '0']);
    });

    it('waits until its place has a size', async () => {
      await create({ width: 0 }, { staysEmpty: true });
      await set({ width: 390 });
      for (let turn = 0; turn < 20 && !isDrawn(); turn++) {
        await settle();
      }
      expect(axes()[0]).toEqual(['g', '50', '25', '0']);
    });

    it('stays away without the library, which the log says', async () => {
      const gone = new Error('no chunk');
      spyOn(UplotRenderer.prototype, 'mount').and.rejectWith(gone);
      await create({}, { staysEmpty: true });
      host.buffer().append('weight', 1, 2);
      await settle();
      expect(logError).toHaveBeenCalledOnceWith(jasmine.any(String), gone);
    });
  });

  describe('a brew', () => {
    /** Two devices that report ten times a second, from `from` to `to`. */
    function measure(from: number, to: number): void {
      const buffer = host.buffer();
      for (let tenth = from * 10; tenth < to * 10; tenth++) {
        buffer.append('realtimeFlow', tenth / 10, 1.5);
        buffer.append('weight', tenth / 10, tenth / 10);
        buffer.append('pressure', tenth / 10, 9);
      }
    }

    it('is drawn on what was there before it, from its start to its end', async () => {
      await create({ suppliers: SCALE_AND_SENSOR });
      const prepared = canvas();

      // As the session does it: another record, and the devices are held.
      host.buffer().clear();
      await set({ suppliers: { ...SCALE_AND_SENSOR }, viewport: running(0) });
      measure(0, 5);
      await set({ viewport: running(5) });
      expect(lines()).toContain(line('weight'));
      host.buffer().addPause({ start: 5, duration: 10 });
      measure(15, 60);
      await set({
        viewport: running(50),
        marks: liveMarks(
          SCALE_AND_SENSOR,
          { firstDrip: { seconds: 6, milliseconds: 0 } },
          ESPRESSO,
          text,
          'en',
        ),
      });
      expect(texts()).toContain('1:15');
      await set({ viewport: { mode: 'fitAll' }, suppliers: NO_SUPPLIERS });
      expect(texts()).toContain('1:00');
      expect(lines()).toContain(line('pressure'));

      expect(canvas()).withContext('built once').toBe(prepared);
    });

    it('costs no render pass for its readings, and one frame for all that came since the last', async () => {
      await create({ suppliers: SCALE_AND_SENSOR });
      let passes = 0;
      TestBed.runInInjectionContext(() => afterEveryRender(() => passes++));
      await settle();
      passes = 0;
      frames.length = 0;

      measure(0, 30);
      await settle();

      expect(frames.length).toBe(1);
      expect(passes).toBe(0);
    });

    it('takes in a device that joins it, and is not built anew', async () => {
      await create();
      const prepared = canvas();
      measure(0, 5);
      host.buffer().append('temperature', 4, 93);
      host.buffer().append('temperature', 5, 93);
      await set({ suppliers: by({ weight: 'scale', temperature: 'machine' }) });
      expect(lines()).toContain(line('temperature'));
      expect(canvas()).toBe(prepared);
    });

    it('is not drawn while the chart rests; one frame then has what came meanwhile', async () => {
      await create();
      await set({ paused: true });
      frames.length = 0;
      measure(0, 100);
      await settle();
      expect(frames.length).toBe(0);

      await set({ paused: false });
      expect(frames.length).toBe(1);
      expect(texts()).toContain('2:05');
    });

    it('has no line where its scale was away', async () => {
      await create();
      for (const second of [0, 15]) {
        host.buffer().append('weight', second, 25);
      }
      host.buffer().gap('weight');
      for (const second of [30, 45]) {
        host.buffer().append('weight', second, 25);
      }
      await settle();
      // The window has a minute, the axis goes up to 50 g.
      expect(isPaintedAt(10 / 60)).toBeTrue();
      expect(isPaintedAt(20 / 60)).toBeFalse();
      expect(isPaintedAt(40 / 60)).toBeTrue();
    });

    it('stays to be seen from a buffer of its own while the next one is awaited, on the same chart', async () => {
      await create();
      const prepared = canvas();
      const session = host.buffer();
      session.append('weight', 0, 0);
      session.append('weight', 30, 36);

      const lastShot = new FlowSeriesBuffer();
      lastShot.append('weight', 0, 0);
      lastShot.append('weight', 30, 36);
      session.clear();
      await set({ buffer: lastShot, viewport: { mode: 'fitAll' } });
      expect(lines()).toContain(line('weight'));
      expect(texts()).toContain('0:30');

      await set({ buffer: session, viewport: BEFORE });
      expect(lines()).not.toContain(line('weight'));
      expect(canvas()).toBe(prepared);
    });

    it('is let go of with the screen', async () => {
      const buffer = new FlowSeriesBuffer();
      const listen = buffer.onChange.bind(buffer);
      let listeners = 0;
      spyOn(buffer, 'onChange').and.callFake((listener) => {
        listeners++;
        const stop = listen(listener);
        return () => {
          listeners--;
          stop();
        };
      });
      await create({ buffer });
      expect(listeners).toBeGreaterThan(0);
      fixture.destroy();
      expect(listeners).toBe(0);
    });
  });

  describe('marks', () => {
    const marksAt = (firstDrip: number) =>
      liveMarks(
        SCALE,
        {
          firstDrip: { seconds: firstDrip, milliseconds: 0 },
          stopsAt: { grams: 36, by: 'webhook' },
        },
        ESPRESSO,
        text,
        'en',
      );

    it('are drawn when they are other ones, not each time the brew is looked at', async () => {
      await create({ marks: marksAt(7) });
      expect(texts()).toContain('First drip 0:07');
      frames.length = 0;
      await set({ marks: marksAt(7) });
      expect(frames.length).toBe(0);
      await set({ marks: marksAt(8) });
      expect(frames.length).toBe(1);
    });

    it('go along when somebody enters another stop weight in the shot, on the same chart', async () => {
      const stopAt = (grams: number) => ({
        marks: liveMarks(
          SCALE,
          { stopsAt: { grams, by: 'machine' } },
          ESPRESSO,
          text,
          'en',
        ),
      });
      await create(stopAt(36));
      const prepared = canvas();
      host.buffer().append('weight', 5, 10);
      await set({ ...stopAt(40.5), viewport: running(5) });
      expect(axes()[0]).toEqual(['g', '50', '40.5', 'Stop', '25', '0']);
      expect(canvas()).toBe(prepared);
    });

    it('are part of its name, as nobody can hear a drawing', async () => {
      await create();
      const name = () =>
        element().querySelector('[role=img]').getAttribute('aria-label');
      expect(name()).toBe(
        'Flow profile graph. Its values are shown as text on this screen.',
      );
      await set({ marks: marksAt(7) });
      expect(name()).toBe(
        'Flow profile graph. Its values are shown as text on this screen. ' +
          'Marked: First drip at 0:07, Stop at weight 36.0 grams, dashed line.',
      );
    });
  });

  describe('its lines', () => {
    const curves = () => host.chart().curves();
    const keys = () => curves().map(({ key }) => key);
    const shown = () =>
      curves()
        .filter(({ visible }) => visible)
        .map(({ key }) => key);
    const toggle = async (key: string) => {
      host.chart().toggleCurve(key);
      await settle();
    };
    const OF_A_SCALE: readonly SeriesId[] = [
      'weight',
      'flowPerSecond',
      'realtimeFlow',
    ];

    it('are those of what the devices send', async () => {
      await create({ suppliers: NO_SUPPLIERS });
      for (const [suppliers, ids] of [
        [NO_SUPPLIERS, []],
        [SCALE, OF_A_SCALE],
        [by({ weight: 'machine' }), OF_A_SCALE],
        [
          by({ weight: 'scale', secondWeight: 'scale' }),
          [...OF_A_SCALE, 'weightSecond', 'realtimeFlowSecond'],
        ],
        [by({ pressure: 'pressureSensor' }), ['pressure']],
        [
          SANREMO,
          [
            'pressure',
            'temperature',
            'waterDispensed',
            'waterDispensedFlowSecond',
          ],
        ],
      ] as const) {
        await set({ suppliers });
        expect(keys()).toEqual([...ids]);
      }
    });

    it('stay when the brew is over and its scale is gone', async () => {
      await create();
      host.buffer().append('weight', 1, 20);
      host.buffer().append('realtimeFlow', 1, 2);
      await set({ suppliers: NO_SUPPLIERS, viewport: { mode: 'fitAll' } });
      expect(keys()).toEqual(['weight', 'realtimeFlow']);
      expect(axes()[0]).toEqual(['g', '50', '25', '0']);
    });

    it('are at first those that the settings show for the style, and the water is hidden', async () => {
      const { graph } = new Settings();
      graph.ESPRESSO.temperature = false;
      settings.update((before) => ({ ...before, graph }));
      const suppliers = { ...SANREMO, weight: 'scale' } as const;
      await create({ suppliers });
      expect(shown()).toEqual([...OF_A_SCALE, 'pressure']);

      await set({ method: method(POUR_OVER) });
      expect(shown()).toEqual([
        'weight',
        'flowPerSecond',
        'pressure',
        'temperature',
      ]);
    });

    it('go and come with that of the reference, and the screen keeps what was switched', async () => {
      const reference = new FlowSeriesBuffer();
      reference.append('weight', 0, 0);
      reference.append('weight', 30, 36);
      const buffer = new FlowSeriesBuffer();
      buffer.append('weight', 0, 0);
      buffer.append('weight', 10, 10);
      await create({ buffer, reference });
      const both = [line('weight', 'reference'), line('weight')];
      expect(lines()).toEqual(jasmine.arrayContaining(both));

      await toggle('weight');
      for (const gone of both) {
        expect(lines()).not.toContain(gone);
      }
      expect([...host.switched()]).toEqual([['weight', false]]);

      await toggle('weight');
      expect(lines()).toEqual(jasmine.arrayContaining(both));
    });

    it('stay as they were switched with another device, after a reset and for a method of another style', async () => {
      await create();
      await toggle('weight');
      const others: SeriesId[] = ['flowPerSecond', 'realtimeFlow'];
      expect(shown()).toEqual(others);

      await set({ suppliers: SCALE_AND_SENSOR });
      expect(shown()).toEqual([...others, 'pressure']);
      host.buffer().clear();
      await settle();
      expect(shown()).toEqual([...others, 'pressure']);
      await set({ method: method(POUR_OVER) });
      expect(shown()).toEqual(['flowPerSecond', 'pressure']);
    });

    it('are also those that an imported shot has measured besides, until it is thrown away', async () => {
      const at = { timestamp: '08:00:01.000', brew_time: '1.0' };
      const flow = Object.assign(new BrewFlow(), {
        pressureFlow: [{ ...at, actual_pressure: 9 }],
        customMetrics: { ph: [{ ...at, value: 6.5 }] },
        customAxes: [
          {
            key: 'ph',
            name: 'pH',
            colorLight: '#123456',
            colorDark: '#abcdef',
          },
        ],
      });
      await create({ suppliers: NO_SUPPLIERS });
      host.buffer().load(flow);
      await settle();
      expect(curves()).toEqual([
        jasmine.objectContaining({ key: 'pressure', custom: false }),
        {
          key: 'custom:ph',
          name: 'pH',
          color: '#123456',
          visible: true,
          custom: true,
        },
      ]);

      await toggle('custom:ph');
      expect(shown()).toEqual(['pressure']);
      host.buffer().clear();
      await settle();
      expect(keys()).toEqual([]);
    });

    it('are the ones alone that a screen without a choice asks for, whatever the settings hide', async () => {
      const values = new Settings();
      values.graph.ESPRESSO.pressure = false;
      settings.set(values);
      await create({
        suppliers: { ...SANREMO, weight: 'scale' },
        only: ['weight', 'pressure'],
        switched: new Map([['weight', false]]),
      });
      expect(shown()).toEqual(['weight', 'pressure']);
      expect(axes().map(([unit]) => unit)).toEqual(['g', 'bar']);
    });

    it('have the colours that the settings have for the mode, and the names of the language', async () => {
      const active = { light: '#112233', dark: '#ddeeff' };
      const compared = { light: '#445566', dark: '#aabbcc' };
      settings.update((before) => ({
        ...before,
        graph_colors: {
          ...before.graph_colors,
          weight: { active, reference: compared },
        },
      }));
      const buffer = new FlowSeriesBuffer();
      buffer.append('weight', 0, 0);
      buffer.append('weight', 10, 10);
      await create({ buffer, reference: buffer });
      const expectWeight = (name: string, mode: 'light' | 'dark') => {
        expect(curves()[0]).toEqual(
          jasmine.objectContaining({ name, color: active[mode] }),
        );
        expect(lines()).toContain({ colour: active[mode], dashed: false });
        expect(lines()).toContain({ colour: compared[mode], dashed: true });
      };
      expectWeight('Weight', 'light');

      dark.set(true);
      TestBed.inject(TranslateService).use('de');
      await settle();
      expectWeight('Gewicht', 'dark');
    });
  });

  describe('its axes', () => {
    const espressos = (...grams: number[]) =>
      grams.map((beverage) => ({ brew_beverage_quantity: beverage }));
    const highest = () => axes().map(([unit, value]) => `${value} ${unit}`);

    it('begin with the ranges that the settings have for the style, and grow with the brew', async () => {
      const { graph_weight: weight, graph_flow: flow } = new Settings();
      weight.ESPRESSO.upper = 44;
      flow.ESPRESSO.upper = 4;
      settings.update((before) => ({
        ...before,
        graph_weight: weight,
        graph_flow: flow,
        graph_pressure: { lower: 0, upper: 12 },
      }));
      await create();
      expect(highest()).toEqual(['44 g', '4 g/s']);
      host.buffer().append('weight', 1, 60);
      await settle();
      expect(highest()).toEqual(['80 g', '4 g/s']);

      await set({
        buffer: new FlowSeriesBuffer(),
        method: method(POUR_OVER),
      });
      expect(highest()).toEqual(['300 g', '20 g/s']);
      await set({ suppliers: SCALE_AND_SENSOR });
      expect(highest()).toEqual(['300 g', '12 bar']);
    });

    it('have their numbers in the language of the app', async () => {
      await create();
      expect(axes()[1]).toEqual(['g/s', '2.5', '1.25', '0']);
      TestBed.inject(TranslateService).use('de');
      await settle();
      expect(axes()[1]).toEqual(['g/s', '2,5', '1,25', '0']);
    });

    it('begin with the weight of the last brews of the method', async () => {
      brews.set({
        method: espressos(30, 34, 36),
        other: [200, 210, 220].map((grams) => ({ brew_quantity: grams })),
      });
      await create();
      expect(highest()[0]).toBe('38 g');
      await set({ method: method(POUR_OVER, 'other') });
      expect(highest()[0]).toBe('232 g');
    });

    it('begin so long that a higher reference lies on them, and the start does not move them', async () => {
      const reference = new FlowSeriesBuffer();
      reference.append('weight', 0, 0);
      reference.append('weight', 30, 57);
      await create();
      expect(highest()).toEqual(['50 g', '2.5 g/s']);
      await set({ reference });
      expect(highest()).toEqual(['60 g', '2.5 g/s']);

      host.buffer().clear();
      await set({ viewport: running(0) });
      host.buffer().append('weight', 0, 0);
      host.buffer().append('weight', 30, 57);
      await settle();
      expect(highest()).toEqual(['60 g', '2.5 g/s']);
    });

    it('do not grow with a line that is hidden, until it is shown', async () => {
      await create({ method: method(POUR_OVER) });
      host.buffer().append('flowPerSecond', 1, 5);
      host.buffer().append('realtimeFlow', 1, 30);
      await settle();
      expect(highest()).toContain('20 g/s');
      host.chart().toggleCurve('realtimeFlow');
      await settle();
      expect(highest()).toContain('45 g/s');
    });

    it('go on with the clock only while no sample comes', async () => {
      await create();
      await set({ viewport: running(50) });
      expect(texts()).toContain('1:03');

      host.buffer().append('weight', 60.4, 30);
      await settle();
      frames.length = 0;
      await set({ viewport: running(61) });
      expect(frames.length).withContext('the samples lead').toBe(0);
      await set({ viewport: running(64) });
      expect(texts()).toContain('1:20');
    });

    it('stay when something is stored in the brew: a setting, the method or another brew with it', async () => {
      await create();
      const prepared = canvas();
      frames.length = 0;
      settings.update((before) => ({
        ...before,
        maximize_hide_value_cards_on_maximize_screen: true,
        // The window comes with the viewport.
        graph_time: {
          ...before.graph_time,
          ESPRESSO: { NORMAL_SCREEN: 40, FULL_SCREEN: 90 },
        },
      }));
      brews.set({ method: espressos(70, 80, 90) });
      await set({ method: method(ESPRESSO) });
      expect(frames.length).toBe(0);
      expect(canvas()).toBe(prepared);
    });

    it('take another size when the phone is turned, and are not built anew', async () => {
      await create();
      const prepared = canvas();
      await set({ width: 700 });
      for (let turn = 0; turn < 20 && prepared.offsetWidth !== 700; turn++) {
        await settle();
      }
      expect(prepared.offsetWidth).toBe(700);
      expect(canvas()).toBe(prepared);
    });
  });
});
