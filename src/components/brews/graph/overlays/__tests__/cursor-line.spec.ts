import { CHART_PALETTE } from '../../uplot-renderer';
import { CursorLinePlugin, nearestSample, timeAtPixel } from '../cursor-line';
import { PluginChart } from './plugin-test-kit';

describe('cursor line', () => {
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

  it('maps a pointer x to a clamped time', () => {
    expect(timeAtPixel(50, 200, 10, 30)).toBe(15);
    expect(timeAtPixel(-20, 200, 10, 30)).toBe(10);
    expect(timeAtPixel(500, 200, 10, 30)).toBe(30);
    expect(timeAtPixel(5, 0, 10, 30)).toBe(10);
  });

  describe('on a chart', () => {
    let chart: PluginChart;
    let onCursorDrag: jasmine.Spy;
    let onLineEnds: jasmine.Spy;

    beforeEach(() => {
      onCursorDrag = jasmine.createSpy('onCursorDrag');
      onLineEnds = jasmine.createSpy('onLineEnds');
      chart = new PluginChart(
        new CursorLinePlugin({ onCursorDrag, onLineEnds }),
      );
    });

    afterEach(() => chart.destroy());

    it('draws the cursor in the colour of the axis text, in both themes', async () => {
      const strokes: string[] = [];
      spyOn(CanvasRenderingContext2D.prototype, 'stroke').and.callFake(
        function (this: CanvasRenderingContext2D) {
          strokes.push(this.strokeStyle as string);
        },
      );
      await chart.mount('detail');
      strokes.length = 0;
      chart.renderer.setCursor(5);
      await chart.frame();
      expect(strokes).toContain(CHART_PALETTE.light.text);
      chart.destroy();

      chart = new PluginChart(new CursorLinePlugin());
      await chart.mount('detail', undefined, true);
      strokes.length = 0;
      chart.renderer.setCursor(5);
      await chart.frame();
      expect(strokes).toContain(CHART_PALETTE.dark.text);
    });

    it('draws nothing without a cursor or outside the time axis', async () => {
      const strokes = spyOn(CanvasRenderingContext2D.prototype, 'stroke');
      await chart.mount('detail');
      const drawn = (): string[] =>
        strokes.calls
          .all()
          .map(
            (call) =>
              (call.object as CanvasRenderingContext2D).strokeStyle as string,
          )
          .filter((style) => style === CHART_PALETTE.light.text);
      strokes.calls.reset();
      chart.renderer.setCursor(500);
      await chart.frame();
      expect(drawn()).toEqual([]);
      chart.renderer.setCursor(null);
      await chart.frame();
      expect(drawn()).toEqual([]);
    });

    it('reports where the shown live lines end, once per change', async () => {
      await chart.mount('detail', [
        ['reference', 'weight'],
        ['live', 'weight'],
        ['live', 'pressure'],
      ]);
      expect(onLineEnds).toHaveBeenCalledTimes(1);
      const ends = onLineEnds.calls.mostRecent().args[0] as Map<string, number>;
      expect([...ends.keys()]).toEqual(['weight', 'pressure']);
      const box = chart.host.getBoundingClientRect();
      for (const y of ends.values()) {
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(box.height);
      }

      chart.renderer.setCursor(5);
      await chart.frame();
      expect(onLineEnds).toHaveBeenCalledTimes(1);

      chart.renderer.setVisible('pressure', false);
      await chart.frame();
      expect([...onLineEnds.calls.mostRecent().args[0].keys()]).toEqual([
        'weight',
      ]);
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
