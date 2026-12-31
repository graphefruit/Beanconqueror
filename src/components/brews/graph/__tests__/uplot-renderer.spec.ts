import type uPlot from 'uplot';

import { Settings } from '../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { contrastRatio } from '../../../../services/graphHelper/line-contrast';
import type { ChartMode } from '../brew-chart-port';
import { FlowSeriesBuffer } from '../flow-series-buffer';
import { GRAPH_FONT_PX } from '../graph-text';
import type {
  UplotOverlayPlugin,
  UplotOverlayState,
} from '../overlays/uplot-plugin';
import {
  customSeriesDef,
  fixedSeriesDef,
  type FixedSeriesId,
  type SeriesDef,
  type SeriesKind,
} from '../series-def';
import {
  axisShown,
  CHART_PALETTE,
  formatSeconds,
  layoutSeries,
  liveTimeRange,
  loadUplot,
  UplotRenderer,
  viewportRange,
  type UplotRendererOptions,
} from '../uplot-renderer';

class FakeFrames {
  private callbacks: FrameRequestCallback[] = [];
  public readonly request = (cb: FrameRequestCallback): number => {
    this.callbacks.push(cb);
    return this.callbacks.length;
  };
  public readonly cancel = (): void => {
    this.callbacks = [];
  };
  public get pending(): number {
    return this.callbacks.length;
  }
  /** Runs the due frame and lets uPlot finish its (microtask) draw. */
  public async run(): Promise<void> {
    const due = this.callbacks;
    this.callbacks = [];
    due.forEach((cb) => cb(performance.now()));
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const COLORS = DEFAULT_GRAPH_COLORS;
const translate = (key: string): string => key;

function defs(kind: SeriesKind, ...ids: FixedSeriesId[]): SeriesDef[] {
  return ids.map((id) => fixedSeriesDef(id, kind, COLORS, translate));
}

function feed(buffer: FlowSeriesBuffer, fromSec: number, toSec: number): void {
  for (let k = Math.round(fromSec * 10); k < toSec * 10; k++) {
    buffer.append('weight', k / 10, k / 10);
  }
  for (let k = Math.round(fromSec * 14); k < toSec * 14; k++) {
    buffer.append('pressure', k / 14, 9);
  }
}

class Probe implements UplotOverlayPlugin {
  public draws = 0;
  public states: UplotOverlayState[] = [];
  public hooks(): uPlot.Plugin {
    return { hooks: { draw: [() => this.draws++] } };
  }
  public apply(state: UplotOverlayState): void {
    this.states.push(state);
  }
  public get last(): UplotOverlayState {
    return this.states[this.states.length - 1];
  }
}

/** Records the theme the overlays had at each draw. */
class ThemeProbe implements UplotOverlayPlugin {
  public dark = false;
  public readonly drawnDark: boolean[] = [];
  public hooks(): uPlot.Plugin {
    return { hooks: { draw: [() => this.drawnDark.push(this.dark)] } };
  }
  public apply(state: UplotOverlayState): void {
    this.dark = state.dark;
  }
}

describe('UplotRenderer', () => {
  let host: HTMLDivElement;
  let frames: FakeFrames;
  let renderer: UplotRenderer;
  let buffer: FlowSeriesBuffer;
  let probe: Probe;

  async function mount(
    mode: ChartMode = 'live',
    dark = false,
    options: UplotRendererOptions = {},
  ): Promise<void> {
    probe = new Probe();
    renderer = new UplotRenderer([probe], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
      ...options,
    });
    await renderer.mount(host, {
      width: 400,
      height: 200,
      dark,
      mode,
      axisSettings: new Settings(),
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    renderer.setSeries(defs('live', 'weight', 'pressure'));
    renderer.attach(buffer);
  }

  const plot = (): uPlot => (renderer as unknown as { u: uPlot }).u;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    frames = new FakeFrames();
    buffer = new FlowSeriesBuffer();
  });

  afterEach(() => {
    renderer?.destroy();
    host.remove();
  });

  it('draws once per frame for many appends and requests no idle frames', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const afterBuild = probe.draws;
    expect(frames.pending).toBe(0);

    feed(buffer, 1, 30);
    expect(probe.draws).toBe(afterBuild);
    expect(frames.pending).toBe(1);
    await frames.run();
    expect(probe.draws).toBe(afterBuild + 1);
    expect(frames.pending).toBe(0);
  });

  it('requests no frames while the live graph is hidden and draws once it has a size', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    renderer.resize(0, 200);
    await frames.run();
    const draws = probe.draws;

    feed(buffer, 1, 2);
    await frames.run();
    expect(frames.pending).toBe(0);
    expect(probe.draws).toBe(draws);

    renderer.resize(400, 200);
    await frames.run();
    expect(probe.draws).toBe(draws + 1);
    expect(plot().width).toBe(400);
  });

  it('draws nothing while paused and the current state in one frame once resumed', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const draws = probe.draws;

    renderer.setPaused(true);
    feed(buffer, 1, 5);
    renderer.resize(300, 200);
    await frames.run();
    expect(probe.draws).toBe(draws);
    expect(frames.pending).toBe(0);

    renderer.setPaused(false);
    expect(frames.pending).toBe(1);
    await frames.run();
    expect(probe.draws).toBe(draws + 1);
    expect(plot().width).toBe(300);
    const weight = plot().data[1] as unknown as [Float64Array, Float64Array];
    expect(weight[0].length).toBe(buffer.length('weight'));
    expect(frames.pending).toBe(0);
  });

  it('skips a frame requested just before the pause and draws it once resumed', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const draws = probe.draws;

    feed(buffer, 1, 2);
    expect(frames.pending).toBe(1);
    renderer.setPaused(true);
    await frames.run();
    expect(probe.draws).toBe(draws);

    renderer.setPaused(false);
    await frames.run();
    expect(probe.draws).toBe(draws + 1);
  });

  it('wakes up for a change of the reference buffer', async () => {
    await mount();
    const reference = new FlowSeriesBuffer();
    renderer.setReferences(reference);
    await frames.run();

    reference.append('weight', 0, 1);
    expect(frames.pending).toBe(1);
  });

  it('hides canvas and axes from screen readers and shows no legend', async () => {
    await mount();
    feed(buffer, 0, 2);
    await frames.run();

    const root = host.querySelector('.uplot');
    expect(root?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.u-legend')).toBeNull();
    expect(host.querySelectorAll('canvas').length).toBe(1);
  });

  it('gives every series its own x (mode 2) and hands uPlot only the visible range', async () => {
    await mount();
    renderer.setViewport({ mode: 'range', from: 10, to: 20 });
    feed(buffer, 0, 30);
    await frames.run();

    const u = plot();
    expect(u.data[0]).toBeNull();
    expect(u.scales.x.min).toBe(10);
    expect(u.scales.x.max).toBe(20);
    const weight = u.data[1] as unknown as [Float64Array, Float64Array];
    expect(weight[0].length).toBeLessThan(buffer.length('weight'));
  });

  it('grows the live window from 0 with the brew and counts in m:ss steps', async () => {
    await mount();
    renderer.setViewport({ mode: 'grow', startSec: 20 });
    feed(buffer, 0, 120);
    await frames.run();

    const u = plot();
    const end = buffer.endTime();
    expect(u.scales.x.min).toBe(0);
    expect(u.scales.x.max).toBeCloseTo(end * 1.25, 6);
    // The whole brew stays in the picture.
    const weight = u.data[1] as unknown as [Float64Array, Float64Array];
    expect(weight[0].length).toBe(buffer.length('weight'));
    const splits = (u.axes[0] as unknown as { _splits: number[] })._splits;
    // uPlot's own steps would label 0:20, 0:40 … here.
    expect(splits.every((t) => t % 15 === 0)).toBeTrue();
    // Every axis uses the same font so uPlot's setFontStyle does not switch
    // ctx.font between two different font strings on every frame.
    const xFont = (u.axes[0].font as unknown as [string])[0];
    for (const axis of u.axes.slice(1)) {
      expect((axis.font as unknown as [string])[0]).toBe(xFont);
    }
  });

  it('runs the time axis with the timer while no sample comes, drawing only when it moves', async () => {
    await mount();
    renderer.setViewport({ mode: 'grow', startSec: 20 });
    await frames.run();
    const drawn = probe.draws;

    // Within the first window the axis stands still: no frame per tick.
    renderer.setViewport({ mode: 'grow', startSec: 20, nowSec: 10 });
    expect(frames.pending).toBe(0);

    renderer.setViewport({ mode: 'grow', startSec: 20, nowSec: 40 });
    expect(frames.pending).toBe(1);
    await frames.run();
    expect(probe.draws).toBe(drawn + 1);
    expect(plot().scales.x.max).toBe(50);
  });

  it('grows the live axes with live samples only, starting from the settings', async () => {
    await mount();
    const reference = new FlowSeriesBuffer();
    reference.append('weight', 0, 0);
    reference.append('weight', 100, 500);
    renderer.setSeries([
      ...defs('reference', 'weight'),
      ...defs('live', 'weight', 'pressure'),
    ]);
    renderer.setReferences(reference);
    feed(buffer, 0, 3);
    await frames.run();
    expect(plot().scales.weight.max).toBe(50);
    expect(plot().scales.pressure.max).toBe(9);

    buffer.append('weight', 3, 49.5);
    buffer.append('pressure', 3, 9.5);
    await frames.run();
    expect(plot().scales.weight.max).toBe(70);
    expect(plot().scales.pressure.max).toBe(11);
  });

  describe('a hidden line on an axis that it shares', () => {
    const flowEnd = () => plot().scales.flow.max;

    /** Two flows on one axis, that of each reading hidden, and it peaks at 8 g/s. */
    async function brew(options: UplotRendererOptions = {}): Promise<void> {
      await mount('live', false, options);
      renderer.setSeries(defs('live', 'flowPerSecond', 'realtimeFlow'));
      renderer.setVisible('realtimeFlow', false);
      buffer.append('flowPerSecond', 1, 2);
      buffer.append('realtimeFlow', 1, 8);
      await frames.run();
    }

    it('stretches the axis', async () => {
      await brew();
      expect(flowEnd()).toBe(10);
    });

    it('leaves it alone where the axes grow with what is shown', async () => {
      await brew({ growsWithShown: true });
      expect(flowEnd()).toBe(2.5);
    });

    it('is not cut off once it is shown', async () => {
      await brew({ growsWithShown: true });
      buffer.append('realtimeFlow', 2, 4);
      await frames.run();

      renderer.setVisible('realtimeFlow', true);
      await frames.run();
      expect(flowEnd()).toBe(10);
    });

    it('leaves the axis as long as it has made it when it is hidden only later', async () => {
      await brew({ growsWithShown: true });
      renderer.setVisible('realtimeFlow', true);
      await frames.run();
      renderer.setVisible('realtimeFlow', false);
      buffer.append('realtimeFlow', 2, 30);
      await frames.run();
      expect(flowEnd()).toBe(10);
    });
  });

  describe('a reference that is higher than the axes begin', () => {
    const ends = () =>
      (['weight', 'flow', 'pressure'] as const).map(
        (axisId) => plot().scales[axisId].max,
      );
    const AT_THE_SETTINGS = [50, 2.5, 9];
    const HOLDING = [60, 4, 11];

    /** A shot of half a minute, up to 57 g with 3.1 g/s at 9.2 bar. */
    function shotInto(target: FlowSeriesBuffer): void {
      for (let second = 0; second <= 30; second++) {
        target.append('weight', second, 1.9 * second);
        target.append('flowPerSecond', second, 3.1);
        target.append('pressure', second, 9.2);
      }
    }

    async function compare(options: UplotRendererOptions): Promise<void> {
      await mount('live', false, options);
      const lines = ['weight', 'flowPerSecond', 'pressure'] as const;
      renderer.setSeries([
        ...defs('live', ...lines),
        ...defs('reference', ...lines),
      ]);
      const reference = new FlowSeriesBuffer();
      shotInto(reference);
      renderer.setReferences(reference);
      await frames.run();
    }

    it('is cut off above', async () => {
      await compare({});
      expect(ends()).toEqual(AT_THE_SETTINGS);
    });

    it('lies in the first range in whole where the chart holds it, and neither the start nor a brew like it moves an axis', async () => {
      await compare({ holdsReference: true });
      expect(ends()).toEqual(HOLDING);

      // A recording begins with an empty buffer.
      buffer.clear();
      await frames.run();
      expect(ends()).toEqual(HOLDING);
      shotInto(buffer);
      await frames.run();
      expect(ends()).toEqual(HOLDING);
    });

    it('counts before the start only as long as it is shown', async () => {
      await compare({ holdsReference: true });
      renderer.setVisible('weight', false);
      await frames.run();
      expect(ends()).toEqual([50, 4, 11]);
      renderer.setVisible('weight', true);
      await frames.run();
      expect(ends()).toEqual(HOLDING);
    });

    it('is not cut off either when it is shown in the middle of the brew', async () => {
      await compare({ holdsReference: true });
      renderer.setVisible('weight', false);
      await frames.run();
      buffer.append('weight', 1, 1);
      await frames.run();
      expect(ends()).toEqual([50, 4, 11]);
      renderer.setVisible('weight', true);
      await frames.run();
      expect(ends()).toEqual(HOLDING);
    });

    it('gives the axes back when it is taken away before the start', async () => {
      await compare({ holdsReference: true });
      renderer.setReferences(null);
      await frames.run();
      expect(ends()).toEqual(AT_THE_SETTINGS);
    });
  });

  describe('a line whose device was away', () => {
    /** Whether something is painted at half the height of the plot, in its own scale. */
    const isPaintedAt = (seconds: number): boolean => {
      const u = plot();
      const [x, y] = [
        u.valToPos(seconds, 'x', true),
        u.valToPos(25, 'weight', true),
      ].map(Math.round);
      const { data } = u.ctx.getImageData(x, y - 2, 1, 5);
      return data.some(Boolean);
    };

    /** A cup of 25 g, of which the scale tells from 0 to 10 s and from 20 s on. */
    async function brew(options: UplotRendererOptions = {}): Promise<void> {
      await mount('live', false, options);
      renderer.setSeries(defs('live', 'weight'));
      buffer.append('weight', 0, 25);
      buffer.append('weight', 10, 25);
      buffer.gap('weight');
      await frames.run();
    }

    it('goes on across the gap', async () => {
      await brew();
      buffer.append('weight', 20, 25);
      buffer.append('weight', 30, 25);
      await frames.run();
      expect([5, 15, 25].map(isPaintedAt)).toEqual([true, true, true]);
    });

    it('is left open there where the chart shows gaps, from the last sample to the next', async () => {
      await brew({ showsGaps: true });
      expect([5, 15].map(isPaintedAt)).toEqual([true, false]);

      buffer.append('weight', 20, 25);
      buffer.append('weight', 30, 25);
      await frames.run();
      expect([5, 9, 11, 15, 19, 21, 25].map(isPaintedAt)).toEqual([
        true,
        true,
        false,
        false,
        false,
        true,
        true,
      ]);
    });

    it('ends at a gap as every line ends, at right angles to its way', async () => {
      await mount('live', false, { showsGaps: true });
      renderer.setSeries(defs('live', 'weight'));
      renderer.setViewport({ mode: 'grow', startSec: 60 });
      buffer.append('weight', 0, 0);
      buffer.append('weight', 10, 40);
      await frames.run();
      const u = plot();
      const [x, y] = [
        u.valToPos(10, 'x', true),
        u.valToPos(40, 'weight', true),
      ].map(Math.round);
      // So the corner of a line that rises lies a little beyond its last sample.
      const hasCorner = () => u.ctx.getImageData(x, y, 1, 4).data.some(Boolean);
      expect(hasCorner()).toBeTrue();

      buffer.gap('weight');
      buffer.append('weight', 30, 40);
      buffer.append('weight', 40, 45);
      await frames.run();
      expect(hasCorner()).toBeTrue();
    });

    it('goes on over a pause of the timer, in which its device was there', async () => {
      await mount('live', false, { showsGaps: true });
      renderer.setSeries(defs('live', 'weight'));
      buffer.append('weight', 0, 25);
      buffer.addPause({ start: 1, duration: 18 });
      buffer.append('weight', 20, 25);
      await frames.run();
      expect(isPaintedAt(10)).toBeTrue();
    });
  });

  it('draws reference lines dashed and live lines solid', async () => {
    await mount();
    renderer.setSeries([
      ...defs('reference', 'weight'),
      ...defs('live', 'weight'),
    ]);
    renderer.setReferences(new FlowSeriesBuffer());
    feed(buffer, 0, 1);
    await frames.run();
    expect(plot().series[1].dash?.length).toBe(2);
    expect(plot().series[2].dash).toBeUndefined();
  });

  it('draws a reference with the dash of its own that it has, in CSS pixels', async () => {
    const [line] = defs('reference', 'weight');
    await mount();
    renderer.setSeries([
      { ...line, dash: [12, 3, 2, 3] },
      ...defs('live', 'weight'),
    ]);
    renderer.setReferences(new FlowSeriesBuffer());
    feed(buffer, 0, 1);
    await frames.run();
    const { ctx, series, width } = plot();
    const ratio = ctx.canvas.width / width;
    expect(series[1].dash).toEqual(
      [12, 3, 2, 3].map((length) => length * ratio),
    );
    expect(series[2].dash).toBeUndefined();

    renderer.setSeries([{ ...line, dash: [3, 3] }, ...defs('live', 'weight')]);
    await frames.run();
    expect(plot().series[1].dash)
      .withContext('built anew for another dash')
      .toEqual([3 * ratio, 3 * ratio]);
  });

  it('draws the axis lines solid where a dashed reference is all there is', async () => {
    const line = COLORS.weight.reference.light;
    const dashes = { reference: [] as number[], axes: [] as number[] };
    spyOn(CanvasRenderingContext2D.prototype, 'stroke').and.callFake(function (
      this: CanvasRenderingContext2D,
    ) {
      const drawn = this.strokeStyle === line ? 'reference' : 'axes';
      dashes[drawn].push(this.getLineDash().length);
    });
    const reference = new FlowSeriesBuffer();
    feed(reference, 0, 30);
    await mount();
    renderer.setSeries([
      ...defs('reference', 'weight'),
      ...defs('live', 'weight'),
    ]);
    renderer.setReferences(reference);
    await frames.run();
    dashes.reference = [];
    dashes.axes = [];

    // The frame before has left the dash of its last line on the canvas.
    renderer.setViewport({ mode: 'grow', startSec: 60 });
    await frames.run();
    expect(dashes).toEqual({ reference: [2], axes: [0] });
  });

  it('starts over when the live buffer is cleared', async () => {
    await mount();
    buffer.append('weight', 0, 80);
    await frames.run();
    expect(plot().scales.weight.max).toBe(100);

    buffer.clear();
    buffer.append('weight', 0, 1);
    await frames.run();
    expect(plot().scales.weight.max).toBe(50);
  });

  it('fits a saved brew and its reference in detail mode, without hidden series', async () => {
    await mount('detail');
    const reference = new FlowSeriesBuffer();
    reference.append('weight', 0, 0);
    reference.append('weight', 50, 100);
    renderer.setSeries([
      ...defs('reference', 'weight'),
      ...defs('live', 'weight', 'pressure'),
    ]);
    renderer.setReferences(reference);
    feed(buffer, 0, 10);
    renderer.attach(buffer);
    await frames.run();

    expect(plot().scales.x.max).toBe(50);
    expect(plot().scales.weight.max).toBe(105);
    expect(plot().scales.pressure.max).toBe(10);
    expect(
      plot()
        .series.slice(1)
        .map((s) => s.label),
    ).toEqual(['BREW_FLOW_WEIGHT', 'BREW_FLOW_WEIGHT', 'BREW_PRESSURE_FLOW']);

    renderer.setVisible('weight', false);
    await frames.run();
    expect(plot().series[1].show).toBeFalse();
    expect(plot().series[2].show).toBeFalse();
    expect(plot().axes[1].show).toBeFalse();
    expect(plot().axes[2].show).toBeTrue();
  });

  it('shows the temperature and water axes in the live graph', async () => {
    await mount();
    renderer.setSeries(defs('live', 'weight', 'temperature', 'waterDispensed'));
    buffer.append('weight', 0, 1);
    buffer.append('temperature', 0, 93);
    buffer.append('waterDispensed', 0, 5);
    await frames.run();

    expect(plot().axes[1].show).withContext('weight axis').toBeTrue();
    expect(plot().axes[2].show).withContext('temperature axis').toBeTrue();
    expect(plot().axes[3].show).withContext('water axis').toBeTrue();
    expect(plot().series[3].show).withContext('water line').toBeTrue();
  });

  it('writes the values of an axis in the colour of its first shown series', async () => {
    const styles: string[] = [];
    spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
      function (this: CanvasRenderingContext2D, text: string) {
        if (/^\d+(\.\d+)?$/.test(text)) {
          styles.push((this.fillStyle as string).toLowerCase());
        }
      },
    );
    // The live graph writes its values in text colour; the owner rule is shared.
    await mount('detail');
    renderer.setSeries(
      defs('live', 'weight', 'flowPerSecond', 'waterDispensedFlowSecond'),
    );
    buffer.append('weight', 0, 1);
    buffer.append('flowPerSecond', 0, 1);
    buffer.append('waterDispensedFlowSecond', 0, 3);
    await frames.run();
    const flow = COLORS.flowPerSecond.active.light.toLowerCase();
    const water = COLORS.waterDispensedFlowSecond.active.light.toLowerCase();
    expect(styles).withContext('flow shown').toContain(flow);
    expect(styles).withContext('flow shown').not.toContain(water);

    styles.length = 0;
    renderer.setVisible('weight', false);
    renderer.setVisible('flowPerSecond', false);
    await frames.run();

    expect(plot().axes[2].show).withContext('flow axis').toBeTrue();
    expect(plot().series[2].facets?.[1].scale).toBe('flow');
    expect(plot().series[3].facets?.[1].scale).toBe('flow');
    expect(styles).withContext('only water flow').toContain(flow);
    expect(styles).withContext('only water flow').not.toContain(water);
  });

  it('writes the flow axis of a machine without scale in water flow colour', async () => {
    const styles: string[] = [];
    spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
      function (this: CanvasRenderingContext2D, text: string) {
        if (/^\d+(\.\d+)?$/.test(text)) {
          styles.push((this.fillStyle as string).toLowerCase());
        }
      },
    );
    await mount('detail');
    renderer.setSeries(
      defs('live', 'waterDispensed', 'waterDispensedFlowSecond'),
    );
    buffer.append('waterDispensed', 0, 5);
    buffer.append('waterDispensedFlowSecond', 0, 3);
    await frames.run();

    expect(styles).toContain(
      COLORS.waterDispensedFlowSecond.active.light.toLowerCase(),
    );
    expect(styles).toContain(COLORS.waterDispensed.active.light.toLowerCase());
  });

  /** The texts with a flow unit the live graph writes. */
  function flowHeaders(): string[] {
    const units: string[] = [];
    spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
      (text: string) => {
        if (/ (g|ml)\/s$/.test(text)) {
          units.push(text.split(' ')[1]);
        }
      },
    );
    return units;
  }

  it('names the flow axis in water flow while no scale delivers flow', async () => {
    const units = flowHeaders();
    await mount();
    renderer.setSeries(
      defs('live', 'weight', 'flowPerSecond', 'waterDispensedFlowSecond'),
    );
    renderer.setAwaited(new Set(['waterDispensedFlowSecond']));
    buffer.append('waterDispensedFlowSecond', 0, 3);
    await frames.run();

    expect(units).toContain('ml/s');
    expect(units).not.toContain('g/s');
  });

  it('names the flow axis in flow while the scale has not sent flow yet', async () => {
    const units = flowHeaders();
    await mount();
    renderer.setSeries(
      defs('live', 'weight', 'flowPerSecond', 'waterDispensedFlowSecond'),
    );
    renderer.setAwaited(new Set(['weight', 'flowPerSecond']));
    renderer.setVisible('flowPerSecond', false);
    buffer.append('weight', 0, 1);
    buffer.append('waterDispensedFlowSecond', 0, 3);
    await frames.run();

    expect(plot().series[2].show).withContext('flow line').toBeFalse();
    expect(units).withContext('flow axis keeps flow').toContain('g/s');
    expect(units).not.toContain('ml/s');
  });

  it('redraws in the other theme when the app theme changes', async () => {
    await mount('detail');
    feed(buffer, 0, 2);
    renderer.attach(buffer);
    await frames.run();
    const weight = fixedSeriesDef('weight', 'live', COLORS, translate);
    expect(plot().series[1].stroke).toBeDefined();
    expect(seriesStroke(plot(), 1)).toBe(weight.colour.light);

    renderer.setDark(true);
    await frames.run();

    expect(seriesStroke(plot(), 1)).toBe(weight.colour.dark);
    expect(probe.last.dark).toBeTrue();
    expect(host.querySelectorAll('.uplot').length).toBe(1);
  });

  it('rebuilds once when a custom axis comes in and keeps the data', async () => {
    await mount();
    feed(buffer, 0, 5);
    await frames.run();
    const custom = customSeriesDef(
      {
        key: 'extra',
        name: 'Extra',
        unit: 'u',
        colorLight: '#123456',
        colorDark: '#abcdef',
      },
      'live',
      COLORS,
      translate,
    );
    buffer.append(custom.id, 1, 3);
    renderer.setSeries([...defs('live', 'weight', 'pressure'), custom]);
    await frames.run();

    expect(host.querySelectorAll('.uplot').length).toBe(1);
    expect(Object.keys(plot().scales)).toContain('custom:extra');
    expect(plot().scales.weight.max).toBe(50);
  });

  it('passes overlay state to the plugins before drawing', async () => {
    await mount();
    feed(buffer, 0, 2);
    renderer.setCursor(1.5);
    renderer.setCutMarkers([0.5, 1]);
    renderer.setAnnotations([
      { id: 'firstDrip', kind: 'vline', t: 1, label: 'Drip' },
    ]);
    await frames.run();

    const state = probe.last;
    expect(state.cursor).toBe(1.5);
    expect(state.cut).toEqual([0.5, 1]);
    expect(state.annotations.length).toBe(1);
    expect(state.mode).toBe('live');
    expect(state.scaleOf('pressure')).toBe('pressure');
    expect(state.scaleOf('water')).toBeUndefined();
    expect(state.seriesIndexOf('weight')).toBe(1);
    expect(state.seriesIndexOf('weight', 'reference')).toBeUndefined();
    expect(state.defAt(2)?.id).toBe('pressure');
    expect(state.lastSample('weight')?.t).toBeCloseTo(1.9, 6);
    expect(state.lastSample('temperature')).toBeNull();
  });

  describe('marks', () => {
    const target = (y: number) =>
      ({
        id: 'target',
        kind: 'hline',
        y,
        axisId: 'weight',
        label: 'Stop',
      }) as const;
    const drip = {
      id: 'firstDrip',
      kind: 'vline',
      t: 1,
      label: 'First drip',
      tappable: true,
    } as const;

    it('lets the live weight axis reach the stop weight from the start', async () => {
      await mount();
      renderer.setAnnotations([target(60)]);
      feed(buffer, 0, 1);
      await frames.run();
      expect(plot().scales.weight.max).toBeGreaterThanOrEqual(60);
    });

    it('lets the weight axis of a saved brew reach the stop weight', async () => {
      await mount('detail');
      feed(buffer, 0, 2);
      renderer.setAnnotations([target(36)]);
      await frames.run();
      expect(plot().scales.weight.max).toBeGreaterThanOrEqual(36);
    });

    it('gives the box of a tappable label, at least 44 by 44, and none for others', async () => {
      await mount('detail');
      feed(buffer, 0, 2);
      renderer.setAnnotations([drip, target(30)]);
      await frames.run();

      const box = renderer.markBox('firstDrip');
      expect(box.w).toBeGreaterThanOrEqual(44);
      expect(box.h).toBeGreaterThanOrEqual(44);
      expect(renderer.markBox('target')).toBeNull();
      expect(renderer.markBox('bloom')).toBeNull();
    });

    it('draws a mark after a timer pause where the clock of the graph stands', async () => {
      await mount('detail');
      feed(buffer, 0, 30);
      renderer.setAnnotations([{ ...drip, t: 17 }]);
      await frames.run();
      const unpaused = renderer.markBox('firstDrip');

      buffer.addPause({ start: 10, duration: 5 });
      renderer.setAnnotations([{ ...drip, t: 12 }]);
      await frames.run();
      expect(renderer.markBox('firstDrip')).toEqual(unpaused);
    });

    it('draws the marks of a picture at its scale', async () => {
      await mount('detail');
      feed(buffer, 0, 2);
      renderer.setAnnotations([drip]);
      await frames.run();
      const fonts: string[] = [];
      const fillText = spyOn(
        CanvasRenderingContext2D.prototype,
        'fillText',
      ).and.callFake(function (this: CanvasRenderingContext2D, text: string) {
        if (text === 'First drip') {
          fonts.push(this.font);
        }
      });
      await renderer.exportImage({
        width: 400,
        height: 200,
        theme: 'light',
        transparent: false,
        scale: 6,
      });
      fillText.and.callThrough();
      const px = parseFloat(/([\d.]+)px/.exec(fonts[0])?.[1] ?? '');
      expect(px).toBeCloseTo(GRAPH_FONT_PX * 6, 0);
    });
  });

  it('follows the text size: built with it, and anew when a resize brings another', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    // uPlot keeps the font with its measured sizes.
    const font = (): string => (plot().axes[0].font as unknown as string[])[0];
    expect(font()).toContain(`${GRAPH_FONT_PX}px`);

    document.documentElement.style.fontSize = '32px';
    try {
      const before = plot();
      renderer.resize(300, 120);
      await frames.run();
      expect(plot()).not.toBe(before);
      expect(font()).toContain(`${2 * GRAPH_FONT_PX}px`);
    } finally {
      document.documentElement.style.fontSize = '';
    }
  });

  it('puts the values beside the plot at a large text size, so they cover no line', async () => {
    document.documentElement.style.fontSize = '32px';
    try {
      await mount('detail');
      feed(buffer, 0, 10);
      await frames.run();
      const ratio = plot().ctx.canvas.width / 400;
      const { left, width } = plot().bbox;

      // At the normal size the plot starts 14 px in, under the weight values.
      expect(left / ratio).toBeGreaterThan(2 * GRAPH_FONT_PX);
      expect(400 - (left + width) / ratio).toBeGreaterThan(2 * GRAPH_FONT_PX);
    } finally {
      document.documentElement.style.fontSize = '';
    }
  });

  it('takes another text size when the app resumes at the same size, until destroyed', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const font = (): string => (plot().axes[0].font as unknown as string[])[0];

    document.documentElement.style.fontSize = '32px';
    try {
      document.dispatchEvent(new Event('resume'));
      await frames.run();
      expect(font()).toContain(`${2 * GRAPH_FONT_PX}px`);

      document.documentElement.style.fontSize = '';
      renderer.destroy();
      document.dispatchEvent(new Event('resume'));
      expect(frames.pending).toBe(0);
    } finally {
      document.documentElement.style.fontSize = '';
    }
  });

  it('takes another text size that Android passes on while the app is open, until destroyed', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const font = (): string => (plot().axes[0].font as unknown as string[])[0];

    document.documentElement.style.fontSize = '32px';
    try {
      window.dispatchEvent(new Event('bqandroidtextzoom'));
      await frames.run();
      expect(font()).toContain(`${2 * GRAPH_FONT_PX}px`);

      document.documentElement.style.fontSize = '';
      renderer.destroy();
      window.dispatchEvent(new Event('bqandroidtextzoom'));
      expect(frames.pending).toBe(0);
    } finally {
      document.documentElement.style.fontSize = '';
    }
  });

  it('resizes on the next frame, once for several calls, and waits for a size', async () => {
    await mount();
    feed(buffer, 0, 1);
    await frames.run();
    const setSize = spyOn(plot(), 'setSize').and.callThrough();

    renderer.resize(300, 100);
    renderer.resize(320.6, 160);
    expect(setSize).not.toHaveBeenCalled();
    await frames.run();
    expect(setSize).toHaveBeenCalledOnceWith({ width: 320, height: 160 });
    expect(plot().width).toBe(320);

    renderer.resize(0, 160);
    const draws = probe.draws;
    await frames.run();
    expect(probe.draws).toBe(draws);
  });

  it('draws nothing before it has a size', async () => {
    probe = new Probe();
    renderer = new UplotRenderer([probe], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
    });
    await renderer.mount(host, {
      width: 0,
      height: 150,
      dark: false,
      mode: 'static',
      axisSettings: new Settings(),
    });
    renderer.setSeries(defs('live', 'weight'));
    buffer.append('weight', 0, 1);
    renderer.attach(buffer);
    await frames.run();
    expect(host.querySelector('.uplot')).toBeNull();

    renderer.resize(300, 150);
    await frames.run();
    expect(host.querySelector('.uplot')).not.toBeNull();
    // A saved brew does not keep a frame loop running.
    expect(frames.pending).toBe(0);
  });

  it('keeps a size its container reports while uPlot still loads', async () => {
    renderer = new UplotRenderer([], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
    });
    // Measured while the container was still hidden.
    const mounting = renderer.mount(host, {
      width: 0,
      height: 150,
      dark: false,
      mode: 'live',
      axisSettings: new Settings(),
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    // The container shows up before the library is there.
    renderer.resize(360, 150);
    await mounting;
    renderer.setSeries(defs('live', 'weight'));
    renderer.attach(buffer);
    await frames.run();

    expect(plot()?.width).toBe(360);
  });

  it('shows the weight axis of the live graph before the first sample', async () => {
    await mount();
    await frames.run();

    expect(plot().axes[1].show).withContext('weight axis').toBeTrue();
    expect(plot().axes[2].show).withContext('pressure axis').toBeFalse();
    expect(plot().scales.weight.max).toBe(
      new Settings().graph_weight.ESPRESSO.upper,
    );
  });

  it('shows the axes of the series the devices deliver before the first sample', async () => {
    await mount();
    renderer.setSeries(defs('live', 'weight', 'flowPerSecond', 'pressure'));
    renderer.setAwaited(new Set(['weight', 'flowPerSecond']));
    await frames.run();

    expect(plot().axes[1].show).withContext('weight axis').toBeTrue();
    expect(plot().axes[2].show).withContext('flow axis').toBeTrue();
    expect(plot().axes[3].show).withContext('pressure axis').toBeFalse();

    renderer.setVisible('flowPerSecond', false);
    await frames.run();
    expect(plot().axes[2].show).withContext('hidden flow').toBeFalse();
  });

  it('shows the temperature axis of a connected sensor before the first sample', async () => {
    await mount();
    renderer.setSeries(defs('live', 'weight', 'temperature'));
    renderer.setAwaited(new Set(['weight', 'temperature']));
    await frames.run();

    expect(plot().axes[2].show).withContext('temperature axis').toBeTrue();

    renderer.setVisible('temperature', false);
    await frames.run();
    expect(plot().axes[2].show).withContext('hidden temperature').toBeFalse();
  });

  it('shows the axis of a reference line whose value no device delivers', async () => {
    const reference = new FlowSeriesBuffer();
    reference.append('pressure', 0, 9);
    reference.append('pressure', 1, 9);
    await mount();
    renderer.setSeries([
      ...defs('live', 'weight', 'pressure'),
      ...defs('reference', 'pressure'),
    ]);
    renderer.setAwaited(new Set(['weight']));
    renderer.setReferences(reference);
    await frames.run();
    expect(plot().axes[2].show).withContext('pressure axis').toBeTrue();

    renderer.setVisible('pressure', false);
    await frames.run();
    expect(plot().axes[2].show).withContext('hidden pressure').toBeFalse();
  });

  it('shows no axis of a saved brew without data', async () => {
    await mount('detail');
    await frames.run();

    expect(plot().axes[1].show).toBeFalse();
  });

  it('writes the axis values readable on a halo of the ground they stand on', async () => {
    const texts: { text: string; style: string }[] = [];
    const halos: string[] = [];
    spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
      function (this: CanvasRenderingContext2D, text: string) {
        texts.push({ text, style: this.fillStyle as string });
      },
    );
    spyOn(CanvasRenderingContext2D.prototype, 'strokeText').and.callFake(
      function (this: CanvasRenderingContext2D) {
        halos.push(this.strokeStyle as string);
      },
    );
    for (const [dark, ground] of [
      [false, '#ead9c4'],
      [true, '#211914'],
    ] as const) {
      host.style.backgroundColor = ground;
      texts.length = 0;
      halos.length = 0;
      buffer = new FlowSeriesBuffer();
      await mount('detail', dark);
      feed(buffer, 0, 2);
      await frames.run();

      // A saved brew of 2 s has halves on its weight axis.
      const values = texts.filter((t) => /^[\d.,]+$/.test(t.text));
      expect(values.length).withContext(ground).toBeGreaterThan(4);
      for (const { text, style } of values) {
        expect(contrastRatio(style, ground))
          .withContext(`${text} in ${style} on ${ground}`)
          .toBeGreaterThanOrEqual(4.5);
      }
      expect(halos.length).withContext(ground).toBe(values.length);
      expect(halos.every((h) => h === ground))
        .withContext(halos.join())
        .toBeTrue();
      renderer.destroy();
    }
  });

  it('draws base lines instead of a grid, with or without weight', async () => {
    await mount('detail');
    feed(buffer, 0, 2);
    await frames.run();
    const noGrid = (): boolean[] =>
      plot().axes.map((a) => a.grid?.show === true);

    expect(noGrid()).toEqual([false, false, false]);
    expect(plot().hooks.drawAxes?.length).withContext('base lines').toBe(1);

    renderer.setVisible('weight', false);
    await frames.run();

    expect(plot().axes[1].show).withContext('weight axis').toBeFalse();
    expect(noGrid()).toEqual([false, false, false]);
  });

  it('shows the pressure axis of the live graph before the first sample with weight hidden', async () => {
    await mount();
    renderer.setVisible('weight', false);
    await frames.run();

    expect(plot().axes[2].show).withContext('pressure axis').toBeTrue();
  });

  describe('axes of the live graph', () => {
    interface Text {
      text: string;
      x: number;
      y: number;
      width: number;
      align: CanvasTextAlign;
      style: string;
    }
    let texts: Text[];
    let lines: string[];

    beforeEach(() => {
      texts = [];
      lines = [];
      spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
        function (this: CanvasRenderingContext2D, text: string, x, y) {
          texts.push({
            text,
            x,
            y,
            width: this.measureText(text).width,
            align: this.textAlign,
            style: this.fillStyle as string,
          });
        },
      );
      spyOn(CanvasRenderingContext2D.prototype, 'stroke').and.callFake(
        function (this: CanvasRenderingContext2D) {
          lines.push(this.strokeStyle as string);
        },
      );
    });

    async function brew(dark = false): Promise<void> {
      await mount('live', dark);
      renderer.setSeries(
        defs('live', 'weight', 'flowPerSecond', 'pressure', 'temperature'),
      );
      feed(buffer, 0, 10);
      buffer.append('flowPerSecond', 0, 1);
      buffer.append('temperature', 0, 93);
      await frames.run();
      // The first frame shows the axes and draws again; a sample draws once.
      buffer.append('weight', 10, 10);
      texts = [];
      await frames.run();
    }

    const time = (): Text[] => texts.filter((t) => /^\d+:\d\d$/.test(t.text));
    const units = (): Text[] => texts.filter((t) => / (g|bar)$/.test(t.text));

    it('writes two axes, their highest values with the unit in a row above the plot at the margin', async () => {
      await brew();
      const u = plot();
      const ratio = u.ctx.canvas.width / 400;
      const pressureMax = u.scales.pressure.max ?? NaN;

      expect(units().map((t) => t.text)).toEqual([
        `${u.scales.weight.max} g`,
        `${pressureMax} bar`,
      ]);
      const [weight, pressure] = units();
      expect(weight.align).toBe('left');
      expect(weight.x).toBe(16 * ratio);
      expect(pressure.align).toBe('right');
      expect(pressure.x).toBe(u.ctx.canvas.width - 16 * ratio);
      expect(weight.y).toBeLessThan(u.bbox.top);
      // Flow and temperature have curves but no values.
      const values = texts.filter((t) => /^[\d.,]+$/.test(t.text));
      const number = (v: number): string =>
        new Intl.NumberFormat(navigator.language).format(v);
      expect(values.map((t) => t.text)).toEqual([
        '0',
        number((u.scales.weight.max ?? NaN) / 2),
        '0',
        number(pressureMax / 2),
      ]);
    });

    it('writes the middle and zero values beside the plot, never over a line', async () => {
      await brew();
      const { left, width } = plot().bbox;
      const values = texts.filter((t) => /^[\d.,]+$/.test(t.text));

      for (const v of values.slice(0, 2)) {
        expect(v.align).toBe('right');
        expect(v.x).toBeLessThan(left);
      }
      for (const v of values.slice(2)) {
        expect(v.align).toBe('left');
        expect(v.x).toBeGreaterThan(left + width);
      }
    });

    it('cuts off no middle value of an axis that has grown, at a larger text size either', async () => {
      document.documentElement.style.fontSize = '22px';
      try {
        await brew();
        buffer.append('weight', 11, 49.3);
        texts = [];
        await frames.run();

        expect(units()[0].text).toBe('70 g');
        const middle = texts.filter((t) => /^[\d.,]+$/.test(t.text))[1];
        expect(middle.text).toBe('35');
        expect(middle.x - middle.width).toBeGreaterThan(0);
      } finally {
        document.documentElement.style.fontSize = '';
      }
    });

    it('aligns the highest values with the page gutter of a tablet', async () => {
      host.style.setProperty('--bq-gutter', '24px');
      await brew();
      const u = plot();
      const ratio = u.ctx.canvas.width / 400;
      const [weight, pressure] = units();

      expect(weight.x).toBe(24 * ratio);
      expect(pressure.x).toBe(u.ctx.canvas.width - 24 * ratio);
      expect(u.bbox.left).toBe(Math.round((24 + 32) * ratio));
    });

    it('names start and end of the time axis inside the plot width', async () => {
      await brew();
      const u = plot();
      const { left, top, width, height } = u.bbox;

      expect(time().map((t) => [t.text, t.align, t.x])).toEqual([
        ['0:00', 'left', left],
        [formatSeconds(u.scales.x.max ?? NaN), 'right', left + width],
      ]);
      expect(time()[0].y).toBeGreaterThan(top + height);
      expect(time()[0].y).toBeLessThan(u.ctx.canvas.height);
    });

    it('writes only the highest values at a large text size, the lines take the width', async () => {
      document.documentElement.style.fontSize = '32px';
      try {
        await brew();
        const ratio = plot().ctx.canvas.width / 400;

        expect(units().length).toBe(2);
        expect(texts.filter((t) => /^[\d.,]+$/.test(t.text))).toEqual([]);
        expect(plot().bbox.left).toBe(Math.round(16 * ratio));
      } finally {
        document.documentElement.style.fontSize = '';
      }
    });

    for (const [dark, text, line] of [
      [false, '#4a382c', 'rgba(33, 25, 20, 0.28)'],
      [true, '#e1d1bf', 'rgba(234, 217, 196, 0.35)'],
    ] as const) {
      it(`writes values and time in the secondary text, the base line in the strong line (${dark ? 'dark' : 'light'})`, async () => {
        await brew(dark);

        const written = texts.filter((t) => /\d/.test(t.text));
        expect(written.length).toBeGreaterThan(5);
        for (const t of written) {
          expect(t.style).withContext(t.text).toBe(text);
        }
        expect(lines).toContain(line);
      });
    }

    it('leaves the highest weight out at a large text size while the stop weight stands there', async () => {
      document.documentElement.style.fontSize = '32px';
      try {
        await mount();
        renderer.setAnnotations([
          {
            id: 'target',
            kind: 'hline',
            y: 36,
            axisId: 'weight',
            label: 'Stop',
          },
        ]);
        feed(buffer, 0, 10);
        await frames.run();
        buffer.append('weight', 10, 10);
        texts = [];
        await frames.run();

        expect(units().map((t) => t.text)).toEqual([
          `${plot().scales.pressure.max} bar`,
        ]);
      } finally {
        document.documentElement.style.fontSize = '';
      }
    });

    it('keeps the highest weight at a normal text size beside the stop weight', async () => {
      await mount();
      renderer.setAnnotations([
        { id: 'target', kind: 'hline', y: 36, axisId: 'weight', label: 'Stop' },
      ]);
      feed(buffer, 0, 10);
      await frames.run();
      buffer.append('weight', 10, 10);
      texts = [];
      await frames.run();

      expect(units().map((t) => t.text)).toEqual([
        `${plot().scales.weight.max} g`,
        `${plot().scales.pressure.max} bar`,
      ]);
    });

    it('keeps the axes of a saved brew inside the plot', async () => {
      await mount('detail');
      feed(buffer, 0, 10);
      texts = [];
      await frames.run();

      expect(units()).toEqual([]);
      expect(time().length).toBeGreaterThan(2);
    });
  });

  it('exports a PNG data URL at its own size, scale and theme', async () => {
    await mount('static');
    feed(buffer, 0, 2);
    renderer.attach(buffer);
    await frames.run();

    const url = await renderer.exportImage({
      width: 150,
      height: 75,
      theme: 'dark',
      ink: '#123456',
      transparent: false,
      scale: 2,
    });

    expect(url.startsWith('data:image/png;base64,')).toBeTrue();
    const image = await decode(url);
    expect(image.width).toBe(300);
    expect(image.height).toBe(150);
    expect(pixel(image, 1, 1)).toEqual(rgb(CHART_PALETTE.dark.background));
    const clear = await decode(
      await renderer.exportImage({
        width: 150,
        height: 75,
        theme: 'light',
        transparent: true,
        scale: 1,
      }),
    );
    expect(pixel(clear, 1, 1)[3]).toBe(0);
    expect(document.querySelectorAll('.uplot').length).toBe(1);
  });

  it('draws ground, axes and their text in the ink given into the picture', async () => {
    await mount('static');
    feed(buffer, 0, 30);
    renderer.attach(buffer);
    await frames.run();

    const image = await decode(
      await renderer.exportImage({
        width: 300,
        height: 150,
        theme: 'light',
        ink: '#ff00ff',
        transparent: false,
        scale: 3,
      }),
    );

    expect(image.width).toBe(900);
    expect(image.height).toBe(450);
    expect(pixel(image, 1, 1)).toEqual(rgb(CHART_PALETTE.light.background));
    // uPlot draws its axes on the canvas, so the time labels at the bottom are in the picture.
    const strip = pixels(image, 0, image.height - 28 * 3, image.width, 28 * 3);
    expect(strip.filter(([r, g, b]) => r > 180 && g < 90 && b > 180).length)
      .withContext('ink pixels of the time axis')
      .toBeGreaterThan(50);
  });

  it('draws the lines of a picture in its theme, not in the app theme', async () => {
    await mount('static', false);
    renderer.setSeries(
      defs('live', 'weight').map((def) => ({
        ...def,
        colour: { light: '#ff0000', dark: '#00ff00' },
      })),
    );
    feed(buffer, 0, 30);
    renderer.attach(buffer);
    await frames.run();

    const image = await decode(
      await renderer.exportImage({
        width: 300,
        height: 150,
        theme: 'dark',
        transparent: true,
        scale: 1,
      }),
    );

    const all = pixels(image, 0, 0, image.width, image.height);
    const green = all.filter(([r, g, b]) => g > 200 && r < 60 && b < 60);
    const red = all.filter(([r, g, b]) => r > 200 && g < 60 && b < 60);
    expect(green.length).withContext('dark line pixels').toBeGreaterThan(50);
    expect(red.length).withContext('light line pixels').toBe(0);
  });

  it('draws the overlays of a picture in its theme, the graph keeps the app theme', async () => {
    const theme = new ThemeProbe();
    renderer = new UplotRenderer([theme], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
    });
    await renderer.mount(host, {
      width: 300,
      height: 150,
      dark: false,
      mode: 'static',
      axisSettings: new Settings(),
    });
    renderer.setSeries(defs('live', 'weight'));
    feed(buffer, 0, 2);
    renderer.attach(buffer);
    await frames.run();
    expect(theme.drawnDark).not.toContain(true);
    const before = theme.drawnDark.length;

    await renderer.exportImage({
      width: 150,
      height: 75,
      theme: 'dark',
      transparent: true,
      scale: 1,
    });

    const picture = theme.drawnDark.slice(before);
    expect(picture.length).toBeGreaterThan(0);
    expect(picture.every(Boolean)).toBeTrue();
    expect(theme.dark).toBeFalse();
  });

  /** Mounts three lines with their own axes; the reach is the rightmost x of the red weight line. */
  async function mountThreeAxes(
    mode: ChartMode,
  ): Promise<() => Promise<number>> {
    await mount(mode);
    renderer.setSeries(
      // Only the weight line is red; the other axes draw their ticks in their own colour.
      defs('live', 'weight', 'temperature', 'waterDispensed').map((def) => {
        const colour = def.id === 'weight' ? '#ff0000' : '#00ff00';
        return { ...def, colour: { light: colour, dark: colour } };
      }),
    );
    for (let k = 0; k < 300; k++) {
      buffer.append('weight', k / 10, 10);
      buffer.append('temperature', k / 10, 93);
      buffer.append('waterDispensed', k / 10, k);
    }
    renderer.attach(buffer);
    await frames.run();
    return async (): Promise<number> => {
      const image = await decode(
        await renderer.exportImage({
          width: 300,
          height: 150,
          theme: 'light',
          ink: '#0000ff',
          transparent: true,
          scale: 1,
        }),
      );
      let right = -1;
      pixels(image, 0, 0, image.width, image.height).forEach(([r, g, b], i) => {
        if (r > 200 && g < 60 && b < 60) {
          right = Math.max(right, i % image.width);
        }
      });
      return right;
    };
  }

  it('draws the value axes inside the plot, so the lines get the whole width', async () => {
    const rightmostLine = await mountThreeAxes('static');

    // Two axes of 36 px beside the plot used to stop the lines at 300 - 72.
    expect(await rightmostLine()).toBeGreaterThan(300 - 36);
    expect(plot().axes.map((axis) => axis.show)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('keeps the plot in place when an axis shows up after the first frame', async () => {
    await mount();
    renderer.setSeries(defs('live', 'weight', 'flowPerSecond', 'pressure'));
    await frames.run();
    const empty = { ...plot().bbox };

    buffer.append('weight', 0, 1);
    buffer.append('flowPerSecond', 0, 1);
    await frames.run();

    // A right axis that came in later used to stand where the hidden ones had kept room.
    expect(plot().axes[2].show).toBeTrue();
    expect(plot().bbox).toEqual(empty);
    const ratio = plot().ctx.canvas.width / 400;
    // The room beside the plot stands from the start, axis or not.
    expect(plot().bbox.left).toBe(Math.round(48 * ratio));
    expect(plot().bbox.left + plot().bbox.width).toBe(Math.round(348 * ratio));
  });

  it('exports a live graph in one ink without temperature and water axes', async () => {
    const rightmostLine = await mountThreeAxes('live');

    expect(await rightmostLine()).toBeGreaterThan(300 - 36);
  });

  it('keeps temperature and water bare in a picture with one ink colour', async () => {
    await mountThreeAxes('static');

    const image = await decode(
      await renderer.exportImage({
        width: 300,
        height: 150,
        theme: 'light',
        ink: '#0000ff',
        transparent: true,
        scale: 1,
      }),
    );

    // Above the time axis only right value columns could be blue; four
    // columns in one ink could not be told apart.
    const ink = pixels(image, 150, 0, 150, 150 - 17 - GRAPH_FONT_PX).filter(
      ([r, g, b, a]) => a > 0 && b > 180 && r < 90 && g < 90,
    );
    expect(ink.length).toBe(0);
  });

  it('refuses to export without series', async () => {
    renderer = new UplotRenderer([], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
    });
    await expectAsync(
      renderer.exportImage({
        width: 1,
        height: 1,
        theme: 'light',
        transparent: true,
        scale: 1,
      }),
    ).toBeRejectedWithError(/nothing to export/);
  });

  it('stops scheduling frames and removes the chart on destroy', async () => {
    await mount();
    feed(buffer, 0, 2);
    await frames.run();

    renderer.destroy();
    expect(frames.pending).toBe(0);
    expect(host.querySelector('.uplot')).toBeNull();
    renderer.setCursor(1);
    feed(buffer, 2, 3);
    expect(frames.pending).toBe(0);
  });

  it('does not wake up for a growing buffer outside live mode', async () => {
    await mount('detail');
    feed(buffer, 0, 1);
    await frames.run();
    await frames.run();
    expect(frames.pending).toBe(0);

    feed(buffer, 1, 2);
    expect(frames.pending).toBe(0);
  });

  it('does not build after a destroy that came before the library', async () => {
    renderer = new UplotRenderer([], {
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
    });
    const mounting = renderer.mount(host, {
      width: 100,
      height: 100,
      dark: false,
      mode: 'static',
      axisSettings: new Settings(),
    });
    renderer.destroy();
    await mounting;
    expect(frames.pending).toBe(0);
  });

  it('loads uPlot once', async () => {
    expect(await loadUplot()).toBe(await loadUplot());
  });

  describe('pure helpers', () => {
    it('formats seconds as m:ss', () => {
      expect(formatSeconds(0)).toBe('0:00');
      expect(formatSeconds(9.6)).toBe('0:10');
      expect(formatSeconds(125)).toBe('2:05');
      expect(formatSeconds(-1)).toBe('0:00');
    });

    it('computes the visible time range', () => {
      expect(viewportRange({ mode: 'fitAll' }, 30)).toEqual([0, 30]);
      expect(viewportRange({ mode: 'fitAll' }, 0)).toEqual([0, 1]);
      expect(viewportRange({ mode: 'range', from: 2, to: 5 }, 30)).toEqual([
        2, 5,
      ]);
      expect(viewportRange({ mode: 'range', from: 2, to: 2 }, 30)).toEqual([
        2, 2.001,
      ]);
      expect(viewportRange({ mode: 'grow', startSec: 20 }, 30)).toEqual([
        0, 37.5,
      ]);
      // The timer carries the axis past the last sample.
      expect(
        viewportRange({ mode: 'grow', startSec: 20, nowSec: 40 }, 30),
      ).toEqual([0, 50]);
      expect(
        viewportRange({ mode: 'grow', startSec: 20, nowSec: 10 }, 30),
      ).toEqual([0, 37.5]);
    });

    it('starts the live window with its length and then grows it with the brew', () => {
      expect(liveTimeRange(0, 20)).toEqual([0, 20]);
      expect(liveTimeRange(16, 20)).toEqual([0, 20]);
      expect(liveTimeRange(30, 20)).toEqual([0, 37.5]);
      expect(liveTimeRange(360, 20)).toEqual([0, 450]);
      // A long start window keeps still until the brew comes near its end.
      expect(liveTimeRange(200, 300)).toEqual([0, 300]);
      expect(liveTimeRange(-3, 20)).toEqual([0, 20]);
      expect(liveTimeRange(Number.NaN, 20)).toEqual([0, 20]);
      expect(liveTimeRange(5, 0)).toEqual([0, 20]);
      expect(liveTimeRange(5, Number.NaN)).toEqual([0, 20]);
    });

    it('draws references first and orders the axes by the live series', () => {
      const layout = layoutSeries([
        ...defs('live', 'pressure', 'weight'),
        ...defs('reference', 'weight', 'temperature'),
      ]);
      expect(layout.drawn.map((d) => `${d.kind}:${d.id}`)).toEqual([
        'reference:weight',
        'reference:temperature',
        'live:pressure',
        'live:weight',
      ]);
      expect(layout.axes).toEqual(['pressure', 'weight', 'temperature']);
    });

    it('keeps temperature and water bare only in one ink', () => {
      expect(axisShown('weight', true)).toBeTrue();
      expect(axisShown('temperature', true)).toBeFalse();
      expect(axisShown('water', true)).toBeFalse();
      expect(axisShown('temperature', false)).toBeTrue();
      expect(axisShown('water', false)).toBeTrue();
    });
  });
});

function seriesStroke(u: uPlot, index: number): unknown {
  const stroke = u.series[index].stroke;
  return typeof stroke === 'function' ? stroke(u, index) : stroke;
}

function decode(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function pixel(image: HTMLImageElement, x: number, y: number): number[] {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

function pixels(
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): number[][] {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(x, y, width, height).data;
  const result: number[][] = [];
  for (let i = 0; i < data.length; i += 4) {
    result.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
  }
  return result;
}

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255);
}
