import type { ChartAnnotation } from '../../brew-chart-port';
import {
  grounds,
  hitMark,
  placeMarks,
  type PlotArea,
} from '../brew-marks-plugin';
import type { UplotOverlayPlugin } from '../uplot-plugin';
import { PluginChart } from './plugin-test-kit';

/** The renderer draws the marks itself; the chart gets no other overlay. */
const NO_OVERLAY: UplotOverlayPlugin = {
  hooks: () => ({ hooks: {} }),
  apply: () => undefined,
};

const PLOT: PlotArea = { left: 10, top: 0, width: 200, height: 100 };
/** 1 s = 10 px from the left of the plot. */
const toX = (t: number): number => PLOT.left + t * 10;
/** 0 g at the bottom, 50 g at the top. */
const toY = (mark: ChartAnnotation): number => 100 - (mark.y ?? 0) * 2;
const width = (text: string): number => text.length * 6;

function vline(t: number, label = 'Drip'): ChartAnnotation {
  return { id: 'firstDrip', kind: 'vline', t, label };
}

describe('brew marks plugin', () => {
  describe('placeMarks', () => {
    it('puts the label of a moment right of its line, in the top row', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width);
      expect(mark.x).toBe(60);
      expect(mark.label).toEqual({ x: 64, y: 2, w: 32, h: 15 });
    });

    it('puts it left of its line near the right edge', () => {
      const [mark] = placeMarks([vline(19)], PLOT, toX, toY, width);
      expect(mark.label.x).toBe(200 - 4 - 32);
    });

    it('puts the label of a range at the line that ends it, and one that would cover it in the next row', () => {
      const placed = placeMarks(
        [
          { id: 'bloom', kind: 'range', t: 0, t2: 6, label: 'Pre-infusion' },
          vline(9),
        ],
        PLOT,
        toX,
        toY,
        width,
      );
      expect(placed.map((p) => p.label.y)).toEqual([2, 19]);
      expect(placed[0].x).toBe(10);
      expect(placed[0].x2).toBe(70);
      expect(placed[0].line).toBe(70);
      expect(placed[0].label.x).toBe(74);
      expect(placed[1].label.x).toBe(104);
    });

    it('keeps a label off the line of another mark', () => {
      const [first, second] = placeMarks(
        [vline(5), { ...vline(8, 'Other'), id: 'bloom' }],
        PLOT,
        toX,
        toY,
        width,
      );
      // Right of its line it would cover the other line at 90.
      expect(first.label).toEqual({ x: 24, y: 2, w: 32, h: 15 });
      expect(second.label.x).toBe(94);
    });

    it('keeps a label off the values of the axes', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width, 1, [
        { x: 20, y: 0, w: 100, h: 15 },
      ]);
      expect(mark.label).toEqual({ x: 64, y: 19, w: 32, h: 15 });
    });

    it('keeps a label off the stop weight line', () => {
      const placed = placeMarks(
        [
          vline(5),
          { id: 'target', kind: 'hline', y: 40, axisId: 'weight', label: 'S' },
        ],
        PLOT,
        toX,
        toY,
        width,
      );
      // The line lies at 20: the top row (2 to 17) is clear of it.
      expect(placed.find((p) => p.mark.id === 'firstDrip').label.y).toBe(2);
      const low = placeMarks(
        [
          vline(5),
          { id: 'target', kind: 'hline', y: 45, axisId: 'weight', label: 'S' },
        ],
        PLOT,
        toX,
        toY,
        width,
      );
      // At 10 it runs through the top row.
      expect(low.find((p) => p.mark.id === 'firstDrip').label.y).toBe(19);
    });

    it('stands next to its line, also over the inset of the weight values', () => {
      const [mark] = placeMarks(
        [vline(1)],
        { ...PLOT, inset: 20 },
        toX,
        toY,
        width,
      );
      expect(mark.label.x).toBe(24);
    });

    it('keeps other labels out of the tap target of a tappable one', () => {
      const placed = placeMarks(
        [
          { id: 'bloom', kind: 'range', t: 0, t2: 3, label: 'Pre-infusion' },
          { ...vline(5), tappable: true },
        ],
        PLOT,
        toX,
        toY,
        width,
      );
      const drip = placed.find((p) => p.mark.id === 'firstDrip');
      const bloom = placed.find((p) => p.mark.id === 'bloom');
      expect(drip.label).toEqual({ x: 64, y: 2, w: 32, h: 15 });
      // The tap target reaches from -12.5 to 31.5.
      expect(bloom.label.y).toBe(36);
    });

    it('puts the stop weight label left above its line, first', () => {
      const placed = placeMarks(
        [
          vline(0.5),
          {
            id: 'target',
            kind: 'hline',
            y: 45,
            axisId: 'weight',
            label: 'Stop',
          },
        ],
        PLOT,
        toX,
        toY,
        width,
      );
      const target = placed.find((p) => p.mark.id === 'target');
      expect(target.y).toBe(10);
      // Above the line, kept inside the plot.
      expect(target.label).toEqual({ x: 14, y: 0, w: 32, h: 15 });
      // The moment's label moves below it.
      expect(placed.find((p) => p.mark.id === 'firstDrip').label.y).toBe(19);
    });

    it('leaves out marks outside the plot and clips a range to it', () => {
      const placed = placeMarks(
        [
          vline(30),
          { id: 'bloom', kind: 'range', t: -2, t2: 3, label: 'Bloom' },
          { id: 'target', kind: 'hline', y: 80, axisId: 'weight', label: 'S' },
        ],
        PLOT,
        toX,
        (mark) => (mark.kind === 'hline' ? null : toY(mark)),
        width,
      );
      expect(placed.map((p) => p.mark.id)).toEqual(['bloom']);
      expect(placed[0].x).toBe(10);
    });

    it('keeps the stop weight label right of the values of the weight axis', () => {
      const [mark] = placeMarks(
        [{ id: 'target', kind: 'hline', y: 25, axisId: 'weight', label: 'S' }],
        { ...PLOT, inset: 20 },
        toX,
        toY,
        width,
      );
      expect(mark.label.x).toBe(34);
    });

    it('scales its sizes for a picture at another scale', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width, 2);
      expect(mark.label).toEqual({ x: 68, y: 4, w: 64, h: 30 });
    });
  });

  it('grounds the labels and a value they partly cover, which is then left out', () => {
    const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width);
    const covered = { x: 90, y: 5, w: 12, h: 11 };
    expect(grounds([mark], [covered, { x: 150, y: 5, w: 12, h: 11 }])).toEqual([
      mark.label,
      covered,
    ]);
  });

  describe('hitMark', () => {
    const placed = placeMarks(
      [{ ...vline(5), tappable: true }, vline(15, 'Other')],
      PLOT,
      toX,
      toY,
      width,
    );

    it('finds a tappable label within a target of 44 by 44', () => {
      expect(hitMark(placed, 80, 9)?.mark.id).toBe('firstDrip');
      // The label is 15 high; the target reaches 44 around its middle.
      expect(hitMark(placed, 80, 30)?.mark.id).toBe('firstDrip');
      expect(hitMark(placed, 80, 40)).toBeNull();
    });

    it('ignores labels that cannot be tapped', () => {
      expect(hitMark(placed, 170, 9)).toBeNull();
    });

    it('leaves the label of another mark to that mark', () => {
      const crowded = [
        { ...placed[0] },
        { ...placed[1], label: { x: 60, y: 20, w: 40, h: 15 } },
      ];
      expect(hitMark(crowded, 80, 25)).toBeNull();
      expect(hitMark(crowded, 80, 9)?.mark.id).toBe('firstDrip');
    });
  });

  describe('on a chart', () => {
    let chart: PluginChart;
    let rects: number;
    let dashes: number[][];
    let texts: string[];

    beforeEach(() => {
      chart = new PluginChart(NO_OVERLAY);
      rects = 0;
      dashes = [];
      texts = [];
      spyOn(CanvasRenderingContext2D.prototype, 'fillRect').and.callFake(() => {
        rects++;
      });
      spyOn(CanvasRenderingContext2D.prototype, 'setLineDash').and.callFake(
        (segments: number[]) => {
          dashes.push(segments);
        },
      );
      spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(
        (text: string) => {
          texts.push(text);
        },
      );
    });

    afterEach(() => chart.destroy());

    it('draws lines as rectangles, only the stop weight dashed, and every label', async () => {
      await chart.mount('detail', [['live', 'weight']]);
      rects = 0;
      dashes = [];
      texts = [];
      chart.renderer.setAnnotations([
        { id: 'bloom', kind: 'range', t: 0, t2: 3, label: 'Pre-infusion' },
        vline(5),
        { id: 'target', kind: 'hline', y: 15, axisId: 'weight', label: 'Stop' },
      ]);
      await chart.frame();

      expect(texts).toEqual(
        jasmine.arrayContaining(['Pre-infusion', 'Drip', 'Stop']),
      );
      // The moment, the end of the range and three label grounds.
      expect(rects).toBe(5);
      expect(dashes.filter((d) => d.length > 0).length).toBe(1);
    });

    it('draws nothing once the marks are gone', async () => {
      await chart.mount('detail', [['live', 'weight']]);
      chart.renderer.setAnnotations([vline(5)]);
      await chart.frame();
      texts = [];
      chart.renderer.setAnnotations([]);
      await chart.frame();
      expect(texts).not.toContain('Drip');
    });
  });
});
