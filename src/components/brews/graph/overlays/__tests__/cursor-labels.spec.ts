import {
  boxLeft,
  contrastText,
  CursorLabelsPlugin,
  fitLabel,
  formatLabel,
  freeSpan,
  labelSide,
  layoutLabels,
  namedLabels,
  nearestSample,
  timeAtPixel,
} from '../cursor-labels';
import { PluginChart } from './plugin-test-kit';

describe('cursor labels', () => {
  describe('nearestSample', () => {
    it('picks the nearer neighbour of a sorted series', () => {
      const xs = [0, 1, 2, 3];
      const ys = [10, 11, 12, 13];
      expect(nearestSample(xs, ys, 1.4)).toBe(1);
      expect(nearestSample(xs, ys, 1.6)).toBe(2);
      expect(nearestSample(xs, ys, 1.5)).toBe(1);
      expect(nearestSample(xs, ys, -5)).toBe(0);
      expect(nearestSample(xs, ys, 99)).toBe(3);
    });

    it('skips NaN samples', () => {
      expect(nearestSample([0, 1, 2], [NaN, NaN, 7], 0)).toBe(2);
      expect(nearestSample([0, 1, 2], [7, NaN, NaN], 2)).toBe(0);
    });

    it('returns -1 without a finite sample', () => {
      expect(nearestSample([], [], 1)).toBe(-1);
      expect(nearestSample([0, 1], [NaN, NaN], 1)).toBe(-1);
    });
  });

  describe('layoutLabels', () => {
    it('keeps far-apart labels at their targets', () => {
      expect(layoutLabels([200, 50], 0, 400)).toEqual([200, 50]);
    });

    it('pushes overlapping labels down by the minimum gap, in input order', () => {
      expect(layoutLabels([110, 100, 105], 0, 400)).toEqual([156, 100, 128]);
    });

    it('packs labels upwards from the bottom edge', () => {
      expect(layoutLabels([390, 395], 0, 380)).toEqual([352, 380]);
    });

    it('moves labels closer together when the plot is too small for the gap', () => {
      expect(layoutLabels([10, 10, 10], 15, 50)).toEqual([15, 32.5, 50]);
      const ys = layoutLabels([0, 10, 20, 30, 40], 18, 150, 44);
      expect(Math.min(...ys)).toBe(18);
      expect(Math.max(...ys)).toBe(150);
    });

    it('handles no labels', () => {
      expect(layoutLabels([], 0, 100)).toEqual([]);
    });
  });

  it('flips labels to the left past 70 % of the plot', () => {
    expect(labelSide(170, 100, 100)).toBe('right');
    expect(labelSide(171, 100, 100)).toBe('left');
  });

  it('chooses black text on light and white text on dark colours', () => {
    expect(contrastText('#ffff00')).toBe('#000000');
    expect(contrastText('#fff')).toBe('#000000');
    expect(contrastText('rgba(20, 20, 20, 0.5)')).toBe('#ffffff');
    expect(contrastText('#123456')).toBe('#ffffff');
    expect(contrastText(undefined)).toBe('#ffffff');
  });

  it('maps a pointer x to a clamped time', () => {
    expect(timeAtPixel(50, 200, 10, 30)).toBe(15);
    expect(timeAtPixel(-20, 200, 10, 30)).toBe(10);
    expect(timeAtPixel(500, 200, 10, 30)).toBe(30);
    expect(timeAtPixel(5, 0, 10, 30)).toBe(10);
  });

  it('formats a label with the unit of its series', () => {
    expect(formatLabel('Weight', 18.26, 'g')).toBe('Weight: 18.3 g');
    expect(formatLabel('TDS', 1, '')).toBe('TDS: 1.0');
    expect(formatLabel('', 36, 'g')).toBe('36.0 g');
  });

  it('names the series at a large text size only where units leave them alike', () => {
    expect(namedLabels(['g', 'g/s', 'bar'], false)).toEqual([true, true, true]);
    expect(namedLabels(['g', 'g/s', 'g/s', ''], true)).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it('keeps a label box inside the plot', () => {
    expect(boxLeft(100, 40, 'right', 0, 300)).toBe(100);
    expect(boxLeft(100, 40, 'left', 0, 300)).toBe(60);
    expect(boxLeft(280, 40, 'right', 0, 300)).toBe(260);
    expect(boxLeft(20, 40, 'left', 10, 300)).toBe(10);
  });

  it('shortens the name of a label that does not fit, then leaves it out', () => {
    const width = (text: string) => text.length * 6;
    expect(fitLabel('Weight', '36.0 g', 200, width)).toBe('Weight: 36.0 g');
    expect(fitLabel('Flow (Realtime)', '3.6 g/s', 96, width)).toBe(
      'Flow (…: 3.6 g/s',
    );
    expect(fitLabel('Flow (Realtime)', '3.6 g/s', 60, width)).toBe('3.6 g/s');
    expect(fitLabel('', '3.6 g/s', 10, width)).toBe('3.6 g/s');
  });

  it('keeps the boxes between the value columns inside the plot', () => {
    const boxes = [
      { x: 2, y: 0, w: 20, h: 10 },
      { x: 270, y: 0, w: 20, h: 10 },
      { x: 250, y: 50, w: 10, h: 10 },
      // Beside the plot: no part of it.
      { x: 305, y: 0, w: 20, h: 10 },
    ];
    expect(freeSpan(boxes, 0, 300, 4)).toEqual({ left: 26, right: 246 });
    expect(freeSpan([], 0, 300, 4)).toEqual({ left: 0, right: 300 });
    // No room left between them: the whole plot.
    expect(
      freeSpan(
        [
          { x: 0, y: 0, w: 160, h: 10 },
          { x: 150, y: 0, w: 150, h: 10 },
        ],
        0,
        300,
        4,
      ),
    ).toEqual({ left: 0, right: 300 });
  });

  describe('on a chart', () => {
    let chart: PluginChart;
    let texts: string[];
    let onCursorDrag: jasmine.Spy;

    beforeEach(() => {
      onCursorDrag = jasmine.createSpy('onCursorDrag');
      chart = new PluginChart(new CursorLabelsPlugin({ onCursorDrag }));
      texts = [];
      spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
        (text: string) => {
          texts.push(text);
        },
      );
    });

    afterEach(() => chart.destroy());

    it('labels the shown live series at the cursor, not the reference', async () => {
      await chart.mount('detail', [
        ['reference', 'weight'],
        ['live', 'weight'],
        ['live', 'pressure'],
      ]);
      texts = [];
      chart.renderer.setCursor(5);
      await chart.frame();

      expect(texts.filter((t) => t.includes(': '))).toEqual([
        'BREW_FLOW_WEIGHT: 10.0 g',
        'BREW_PRESSURE_FLOW: 9.0 bar',
      ]);
    });

    it('covers none of the values with its boxes', async () => {
      const values: { x0: number; x1: number; y: number }[] = [];
      const boxes: { x: number; y: number; w: number; h: number }[] = [];
      (CanvasRenderingContext2D.prototype.fillText as jasmine.Spy).and.callFake(
        function (
          this: CanvasRenderingContext2D,
          text: string,
          x: number,
          y: number,
        ) {
          if (/^\d+$/.test(text)) {
            const w = this.measureText(text).width;
            const x0 = this.textAlign === 'right' ? x - w : x;
            values.push({ x0, x1: x0 + w, y });
          }
        },
      );
      spyOn(CanvasRenderingContext2D.prototype, 'fillRect').and.callFake(
        (x: number, y: number, w: number, h: number) => {
          boxes.push({ x, y, w, h });
        },
      );
      await chart.mount('detail');
      values.length = 0;
      chart.renderer.setCursor(5);
      await chart.frame();

      expect(values.length).toBeGreaterThan(0);
      expect(boxes.length).toBe(2);
      for (const box of boxes) {
        for (const value of values) {
          const apart =
            value.x1 <= box.x ||
            value.x0 >= box.x + box.w ||
            value.y < box.y ||
            value.y > box.y + box.h;
          expect(apart).withContext(JSON.stringify({ box, value })).toBeTrue();
        }
      }
    });

    it('labels a cursor right of 70 % on the left side too', async () => {
      await chart.mount('detail');
      texts = [];
      chart.renderer.setCursor(9);
      await chart.frame();

      expect(texts).toContain('BREW_FLOW_WEIGHT: 18.0 g');
    });

    it('grows with the text size and then shows only the values', async () => {
      const fonts: string[] = [];
      (CanvasRenderingContext2D.prototype.fillText as jasmine.Spy).and.callFake(
        function (this: CanvasRenderingContext2D, text: string) {
          texts.push(text);
          fonts.push(this.font);
        },
      );
      document.documentElement.style.fontSize = '32px';
      try {
        await chart.mount('detail');
        texts = [];
        fonts.length = 0;
        chart.renderer.setCursor(5);
        await chart.frame();
      } finally {
        document.documentElement.style.fontSize = '';
      }

      expect(texts).toEqual(jasmine.arrayContaining(['10.0 g', '9.0 bar']));
      expect(texts.some((t) => t.includes(': '))).toBeFalse();
      const ratio = window.devicePixelRatio || 1;
      expect(fonts[texts.indexOf('10.0 g')]).toContain(`${28 * ratio}px`);
    });

    it('draws nothing without a cursor or outside the time axis', async () => {
      await chart.mount('detail');
      texts = [];
      chart.renderer.setCursor(500);
      await chart.frame();

      expect(texts.filter((t) => t.includes(': '))).toEqual([]);
    });

    it('moves the cursor with a drag in detail mode', async () => {
      await chart.mount('detail');
      const over = chart.over;
      const rect = over.getBoundingClientRect();
      const at = (fraction: number) => rect.left + rect.width * fraction;

      over.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId: 1, clientX: at(0.5) }),
      );
      over.dispatchEvent(
        new PointerEvent('pointermove', { pointerId: 1, clientX: at(0.25) }),
      );
      over.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
      over.dispatchEvent(
        new PointerEvent('pointermove', { pointerId: 1, clientX: at(0.75) }),
      );

      expect(
        onCursorDrag.calls.allArgs().map(([t]) => Math.round(t * 10) / 10),
      ).toEqual([5, 2.5]);
      expect(over.style.touchAction).toBe('pan-y');
    });

    it('leaves the pointer alone outside detail mode', async () => {
      await chart.mount('static');
      chart.over.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId: 1, clientX: 10 }),
      );

      expect(onCursorDrag).not.toHaveBeenCalled();
    });
  });
});
