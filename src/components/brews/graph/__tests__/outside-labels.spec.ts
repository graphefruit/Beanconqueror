import type uPlot from 'uplot';

import { Settings } from '../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ChartAnnotation } from '../brew-chart-port';
import { FlowSeriesBuffer } from '../flow-series-buffer';
import { fixedSeriesDef, type FixedSeriesId } from '../series-def';
import {
  loadUplot,
  UplotRenderer,
  type UplotRendererOptions,
} from '../uplot-renderer';

/** What is painted, in canvas pixels; `top` and `bottom` are those of its letters. */
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Text extends Box {
  readonly text: string;
  /** Its letters are pressed together, as it is wider than it may be. */
  readonly isSqueezed: boolean;
}

/**
 * By how much the box of a letter can differ from one system font to the next, in CSS px: the
 * graph writes in that of the device, and every machine that runs this has another one.
 */
const FONT_PX = 1;

const DRIP: ChartAnnotation = {
  id: 'firstDrip',
  kind: 'vline',
  t: 6,
  label: 'Erster Tropfen',
  short: 'Tropfen',
  figure: '0:06',
  symbol: 'drop',
};
const PREINFUSION: ChartAnnotation = {
  id: 'bloom',
  kind: 'range',
  t: 0,
  t2: 5,
  label: 'Preinfusion',
  figure: '0:05',
};
const stopAt = (grams: number): ChartAnnotation => ({
  id: 'target',
  kind: 'hline',
  y: grams,
  axisId: 'weight',
  label: 'Stopp',
  figure: String(grams).replace('.', ','),
});

const touch = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('OutsideLabels', () => {
  let host: HTMLElement;
  let renderer: UplotRenderer;
  let buffer: FlowSeriesBuffer;
  let texts: Text[];
  let rects: Box[];
  let frame: FrameRequestCallback | undefined;

  beforeAll(() => loadUplot());

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    buffer = new FlowSeriesBuffer();
    const { prototype } = CanvasRenderingContext2D;
    spyOn(prototype, 'fillText').and.callFake(function (
      this: CanvasRenderingContext2D,
      text: string,
      x: number,
      y: number,
      room = Infinity,
    ) {
      const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } =
        this.measureText(text);
      const drawn = Math.min(width, room);
      const left = this.textAlign === 'right' ? x - drawn : x;
      texts.push({
        text,
        left,
        right: left + drawn,
        top: y - actualBoundingBoxAscent,
        bottom: y + actualBoundingBoxDescent,
        isSqueezed: drawn < width,
      });
    });
    spyOn(prototype, 'fillRect').and.callFake((x, y, width, height) =>
      rects.push({ left: x, right: x + width, top: y, bottom: y + height }),
    );
  });

  afterEach(() => {
    renderer.destroy();
    host.remove();
    document.documentElement.style.fontSize = '';
  });

  const plot = (): uPlot => (renderer as unknown as { u: uPlot }).u;
  const area = (): Box => {
    const { left, top, width, height } = plot().bbox;
    return { left, top, right: left + width, bottom: top + height };
  };
  const ratio = (): number => plot().ctx.canvas.width / plot().width;
  const written = () => texts.map(({ text }) => text);
  const find = (text: string): Text => texts.find((one) => one.text === text);
  const middle = ({ top, bottom }: Box): number => (top + bottom) / 2;

  /** Draws the next frame and notes down what that alone has painted. */
  async function draw(): Promise<void> {
    texts = [];
    rects = [];
    const due = frame;
    frame = undefined;
    due?.(0);
    await Promise.resolve();
  }

  interface Look extends UplotRendererOptions {
    readonly width?: number;
    readonly height?: number;
    /** The text size of the user, 1 at first. */
    readonly text?: number;
    /** The gutter of the page in CSS px. */
    readonly gutter?: number;
    /** Where the settings begin and end the weight. */
    readonly weight?: Settings['graph_weight']['ESPRESSO'];
    readonly ids?: readonly FixedSeriesId[];
    readonly marks?: readonly ChartAnnotation[];
  }

  /** The graph of an espresso with these lines before its first sample. */
  async function open({
    width = 390,
    height = 492,
    text = 1,
    gutter = 16,
    weight = { lower: 0, upper: 50 },
    ids = ['weight', 'pressure'],
    marks = [],
    ...options
  }: Look = {}): Promise<void> {
    document.documentElement.style.fontSize = `${16 * text}px`;
    host.style.setProperty('--bq-gutter', `${gutter}px`);
    const axisSettings = new Settings();
    axisSettings.graph_weight.ESPRESSO = weight;
    renderer = new UplotRenderer([], {
      labelsOutside: true,
      language: () => 'de',
      requestFrame: (callback) => {
        frame = callback;
        return 1;
      },
      cancelFrame: () => (frame = undefined),
      ...options,
    });
    await renderer.mount(host, {
      width,
      height,
      dark: false,
      mode: 'live',
      axisSettings,
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    renderer.setSeries(
      ids.map((id) =>
        fixedSeriesDef(id, 'live', DEFAULT_GRAPH_COLORS, (key) => key),
      ),
    );
    renderer.setAwaited(new Set(ids));
    renderer.attach(buffer);
    renderer.setViewport({ mode: 'grow', startSec: 60 });
    renderer.setAnnotations(marks);
    await draw();
    // The first frame finds out which axes there are, the next one draws once.
    renderer.setAnnotations(marks);
    await draw();
  }

  async function weigh(seconds: number, grams: number): Promise<void> {
    buffer.append('weight', seconds, grams);
    buffer.append('pressure', seconds, 9);
    await draw();
  }

  describe('of the axes', () => {
    it('stand beside the plot, each number at its height and the units in a row above', async () => {
      await open();
      expect(written()).toEqual(
        jasmine.arrayWithExactContents([
          ...['g', '50', '25', '0'],
          ...['bar', '9', '4,5', '0'],
          ...['0:00', '1:00'],
        ]),
      );
      const { left, right, top } = area();
      for (const [text, axisId, value] of [
        ['50', 'weight', 50],
        ['25', 'weight', 25],
        ['9', 'pressure', 9],
        ['4,5', 'pressure', 4.5],
      ] as const) {
        expect(middle(find(text)))
          .withContext(text)
          .toBeCloseTo(plot().valToPos(value, axisId, true), -1);
      }
      for (const text of ['g', '50', '25']) {
        expect(find(text).right).withContext(text).toBeLessThan(left);
      }
      for (const text of ['bar', '9', '4,5']) {
        expect(find(text).left).withContext(text).toBeGreaterThan(right);
      }
      expect(find('g').bottom).toBeLessThan(find('50').top);
      expect(find('bar').bottom).toBeLessThan(top);
    });

    it('have the decimal sign of the app and three digits at most', async () => {
      await open({ language: () => 'en', ids: ['weight', 'flowPerSecond'] });
      expect(written()).toEqual(
        jasmine.arrayContaining(['g/s', '2.5', '1.25']),
      );
      buffer.append('flowPerSecond', 1, 2.3);
      buffer.append('weight', 1, 1);
      await draw();
      expect(written()).toEqual(jasmine.arrayContaining(['3', '1.5']));
    });

    it('take no more room than those of a graph that has them in a row', async () => {
      await open({ labelsOutside: false });
      const before = area();
      renderer.destroy();
      await open();
      expect(area()).toEqual(before);
    });

    it('leave the plot in its place while the numbers get another digit', async () => {
      await open();
      const before = area();
      await weigh(1, 9);
      await weigh(10, 120);
      expect(written()).toContain('160');
      expect(area()).toEqual(before);
    });

    for (const [gutter, edge] of [
      [16, 4],
      [0, 0],
    ] as const) {
      it(`squeeze a number of a kilogram rather than cut it off (gutter ${gutter})`, async () => {
        await open({ text: 2, width: 320, gutter });
        await weigh(1, 900);
        const { left, isSqueezed } = find('1.200');
        expect(isSqueezed).toBeTrue();
        expect(left).toBe(edge * ratio());
      });
    }

    it('have their whole room on the right as well in a place without a gutter', async () => {
      await open({ text: 1.3, gutter: 0, ids: ['weight', 'flowPerSecond'] });
      expect(find('1,25').isSqueezed).toBeFalse();
    });

    it('are the highest ones alone at a large text size, that of the right axis with its unit', async () => {
      await open({ text: 2, width: 320, height: 300 });
      expect(written()).toEqual(
        jasmine.arrayWithExactContents(['g', '50', '9 bar', '0:00', '1:00']),
      );
      expect(find('g').bottom).toBeLessThan(find('50').top);
      expect(area().right).toBe((320 - 16) * ratio());
    });

    it('take no room on the left at a large text size where nobody weighs', async () => {
      await open({ text: 2, width: 320, ids: ['pressure'] });
      expect(area().left).toBe(16 * ratio());
      expect(written()).toEqual(
        jasmine.arrayWithExactContents(['9 bar', '0:00', '1:00']),
      );
    });

    it('align with the gutter of a wider page', async () => {
      await open();
      const phone = area();
      renderer.destroy();
      await open({ gutter: 24 });
      expect(area().left - phone.left).toBe(8 * ratio());
      expect(phone.right - area().right).toBe(8 * ratio());
    });
  });

  describe('of the stop weight', () => {
    it('is a number at its line with the word below it, both beside the plot', async () => {
      await open({ marks: [stopAt(36)] });
      const line = plot().valToPos(36, 'weight', true);
      expect(middle(find('36'))).toBeCloseTo(line, -1);
      expect(find('Stopp').top).toBeGreaterThan(find('36').bottom);
      expect(find('Stopp').right).toBeLessThan(area().left);
    });

    it('takes the place of a number of the axis that would touch it', async () => {
      await open({ marks: [stopAt(36)] });
      expect(written()).toEqual(jasmine.arrayContaining(['50', '36', '25']));
      renderer.setAnnotations([stopAt(48.5)]);
      await draw();
      expect(written()).toContain('48,5');
      expect(written()).not.toContain('50');
    });

    it('goes along when somebody enters another one in the shot, and the plot stays', async () => {
      await open({ marks: [stopAt(36)] });
      await weigh(5, 10);
      const [before, canvas] = [area(), host.querySelector('canvas')];
      const from = middle(find('36'));
      renderer.setAnnotations([stopAt(42.5)]);
      await draw();
      expect(written()).not.toContain('36');
      expect(middle(find('42,5'))).toBeLessThan(from);
      expect(area()).toEqual(before);
      expect(host.querySelector('canvas')).toBe(canvas);
    });

    it('gets the room for its word when it comes only in the shot, on the same canvas', async () => {
      await open();
      const [before, canvas] = [area(), host.querySelector('canvas')];
      renderer.setAnnotations([stopAt(36)]);
      await draw();
      expect(area().left).toBeGreaterThan(before.left);
      expect(find('Stopp').left).toBeGreaterThanOrEqual(16 * ratio());
      expect(host.querySelector('canvas')).toBe(canvas);

      renderer.setAnnotations([]);
      await draw();
      expect(area()).toEqual(before);
    });

    it('names its unit where the user has switched off the weight', async () => {
      await open({ marks: [stopAt(36)] });
      renderer.setVisible('weight', false);
      await draw();
      expect(written()).toContain('36 g');
      expect(written()).not.toContain('g');
    });

    it('has room for that unit at a large text size, too', async () => {
      await open({ text: 2, width: 320, marks: [stopAt(40.5)] });
      renderer.setVisible('weight', false);
      await draw();
      const { left, isSqueezed } = find('40,5 g');
      expect(isSqueezed).toBeFalse();
      expect(left).toBeGreaterThanOrEqual(16 * ratio());
    });

    it('is left out like its line where the settings begin the weight above it', async () => {
      await open({ weight: { lower: 37, upper: 70 } });
      const without = [written(), area()];
      expect(written()).toContain('37');
      renderer.setAnnotations([stopAt(36)]);
      await draw();
      expect([written(), area()]).toEqual(without);

      renderer.setAnnotations([stopAt(37)]);
      await draw();
      expect(written()).toEqual(jasmine.arrayContaining(['37', 'Stopp']));
    });
  });

  describe('of the marks', () => {
    it('stand above the plot, at the head of a line that reaches up to them', async () => {
      await open({ marks: [DRIP] });
      const name = find('Erster Tropfen 0:06');
      const line = plot().valToPos(6, 'x', true);
      const { top } = area();
      expect(name.bottom).toBeLessThan(top);
      expect(name.left).toBeCloseTo(line, -1);
      const head = rects.find((rect) => rect.bottom <= Math.ceil(top));
      expect(Math.abs((head.left + head.right) / 2 - line)).toBeLessThan(2);
      expect(head.top - name.bottom).toBeLessThan(4 * ratio());
      expect(head.top).toBeGreaterThanOrEqual(name.bottom);
    });

    it('begin at the start of a range, whose line is its end', async () => {
      await open({ marks: [{ ...PREINFUSION, t2: 30, figure: '0:30' }] });
      const { left } = find('Preinfusion 0:30');
      expect(left - area().left).toBeLessThan(10 * ratio());
    });

    it('are led to by a line with a bend where they had to make room', async () => {
      await open({ marks: [PREINFUSION, DRIP] });
      const [first, second] = [
        find('Preinfusion 0:05'),
        find('Erster Tropfen 0:06'),
      ];
      expect(second.left).toBeGreaterThan(first.right);
      const above = rects.filter(({ bottom }) => bottom <= area().top + 1);
      const reaches = (name: Text) =>
        above.some(
          ({ left, right, top }) =>
            left >= name.left - 1 &&
            right <= name.right + 1 &&
            top - name.bottom < (4 + FONT_PX) * ratio(),
        );
      expect([first, second].map(reaches)).toEqual([true, true]);
    });

    it('stand in the order of their lines, whichever is given first', async () => {
      const bloom: ChartAnnotation = {
        id: 'bloom',
        kind: 'vline',
        t: 12,
        label: 'Blooming',
        figure: '0:12',
      };
      await open({ marks: [bloom, DRIP] });
      expect(find('Erster Tropfen 0:06').right).toBeLessThan(
        find('Blooming 0:12').left,
      );
    });

    it('keep their words while the time axis grows, and only move with their lines', async () => {
      await open({ marks: [DRIP] });
      const name = 'Erster Tropfen 0:06';
      const { left } = find(name);
      await weigh(200, 30);
      expect(find(name).left).toBeLessThan(left);
      expect(find(name).left).toBeGreaterThan(area().left);
    });

    it('are left out as long as their time is not in the window', async () => {
      await open({ marks: [{ ...DRIP, t: 61, figure: '1:01' }] });
      expect(written()).not.toContain('Erster Tropfen 1:01');
      await weigh(70, 30);
      expect(written()).toContain('Erster Tropfen 1:01');
    });

    it('stand at their place after a pause of the timer, with the time that the timer had', async () => {
      buffer.addPause({ start: 3, duration: 20 });
      await open({ marks: [DRIP] });
      expect(find('Erster Tropfen 0:06').left).toBeCloseTo(
        plot().valToPos(26, 'x', true),
        -1,
      );
    });

    it('are shorter at a large text size, and a drop where no word has room', async () => {
      const drawn = spyOn(
        CanvasRenderingContext2D.prototype,
        'fill',
      ).and.callThrough();
      const drops = () =>
        drawn.calls.allArgs().filter(([path]) => path instanceof Path2D).length;
      await open({ text: 2, width: 320, marks: [DRIP] });
      expect(written()).toContain('Tropfen');
      expect(drops()).toBe(0);

      renderer.setAnnotations([PREINFUSION, DRIP]);
      drawn.calls.reset();
      await draw();
      expect(written()).toContain('Preinfusion');
      expect(written()).not.toContain('Tropfen');
      expect(drops()).toBe(1);
    });

    it('stay where they are at a large text size while the right axis gets another digit', async () => {
      await open({ text: 2, marks: [{ ...DRIP, t: 58, figure: '0:58' }] });
      const { left } = find('Tropfen 0:58');
      buffer.append('pressure', 1, 9.5);
      await draw();
      expect(written()).toContain('11 bar');
      expect(find('Tropfen 0:58').left).toBeCloseTo(left, 5);
    });

    it('are in the plot of a picture for others, as in any other', async () => {
      await open({ marks: [DRIP] });
      texts = [];
      await renderer.exportImage({
        width: 300,
        height: 200,
        theme: 'light',
        transparent: false,
        scale: 1,
      });
      expect(written()).toContain('Erster Tropfen');
    });
  });

  // Where a label could lie on a line or on another one, or have too little room: at each size,
  // with each set of marks, on a page with its gutter and in a place that needs none.
  for (const [width, height, text, gutter] of [
    [390, 492, 1, 16],
    [320, 300, 1, 12],
    [390, 400, 1.3, 16],
    [320, 260, 2, 12],
    [844, 330, 1, 16],
    [600, 330, 1, 0],
    [600, 330, 1.3, 0],
    [320, 260, 2, 0],
  ] as const) {
    it(`leaves the plot to the lines and covers nothing (${width} × ${height}, text ${text}, gutter ${gutter})`, async () => {
      const cases = [[], [DRIP], [PREINFUSION], [PREINFUSION, DRIP]].flatMap(
        (marks) =>
          [undefined, 2, 24, 36, 48.5, 60].map((grams) =>
            grams === undefined ? marks : [...marks, stopAt(grams)],
          ),
      );
      await open({ width, height, text, gutter });
      const { width: right, height: bottom } = plot().ctx.canvas;
      const over = FONT_PX * ratio();
      const canvas: Box = {
        left: -over,
        top: -over,
        right: right + over,
        bottom: bottom + over,
      };
      const found: string[] = [];
      for (const marks of cases) {
        renderer.setAnnotations(marks);
        for (const seconds of [1, 24, 200]) {
          await weigh(seconds, seconds / 5);
        }
        const state = marks.map(({ label, figure }) => `${label} ${figure}`);
        texts.forEach((one, i) => {
          if (touch(one, area())) {
            found.push(`${one.text} lies in the plot: ${state.join()}`);
          }
          if (
            one.left < canvas.left ||
            one.right > canvas.right ||
            one.top < canvas.top ||
            one.bottom > canvas.bottom
          ) {
            found.push(`${one.text} is cut off: ${state.join()}`);
          }
          if (one.isSqueezed) {
            found.push(`${one.text} is squeezed: ${state.join()}`);
          }
          for (const other of texts.slice(i + 1)) {
            if (touch(one, other)) {
              found.push(`${one.text} on ${other.text}: ${state.join()}`);
            }
          }
        });
      }
      expect(found).toEqual([]);
    });
  }
});
