import type { ChartAnnotation } from '../../brew-chart-port';
import { valueBoxes } from '../../inset-axes';
import {
  BrewMarksPlugin,
  placeLines,
  placeMarks,
  shortMarks,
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
    it('puts the label of a moment 6 px right of its line, in the top row', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width);
      expect(mark.x).toBe(60);
      expect(mark.label).toEqual({ x: 66, y: 2, w: 32, h: 15 });
    });

    it('puts it left of its line near the right edge', () => {
      const [mark] = placeMarks([vline(19)], PLOT, toX, toY, width);
      expect(mark.label.x).toBe(200 - 6 - 32);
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
      expect(placed[0].label.x).toBe(76);
      expect(placed[1].label.x).toBe(106);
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
      expect(first.label).toEqual({ x: 22, y: 2, w: 32, h: 15 });
      expect(second.label.x).toBe(96);
    });

    it('keeps a label off the values of the axes, just below them', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width, 1, [
        { x: 20, y: 0, w: 100, h: 15 },
      ]);
      expect(mark.label).toEqual({ x: 66, y: 17, w: 32, h: 15 });
    });

    it('searches the whole height for a place clear of the values', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width, 1, [
        { x: 10, y: 0, w: 200, h: 70 },
      ]);
      expect(mark.label).toEqual({ x: 66, y: 70, w: 32, h: 15 });
    });

    it('leaves a label out rather than cover a value, and keeps its line', () => {
      const placed = placeMarks(
        [
          vline(5),
          { id: 'target', kind: 'hline', y: 25, axisId: 'weight', label: 'S' },
        ],
        PLOT,
        toX,
        toY,
        width,
        1,
        [{ x: 10, y: 0, w: 200, h: 100 }],
      );
      expect(placed.map((p) => [p.mark.id, p.label])).toEqual([
        ['target', undefined],
        ['firstDrip', undefined],
      ]);
      expect(placed[1].line).toBe(60);
      expect(placed[0].y).toBe(50);
    });

    it('leaves out a label wider than the plot', () => {
      const [mark] = placeMarks(
        [vline(5, 'x'.repeat(40))],
        PLOT,
        toX,
        toY,
        width,
      );
      expect(mark.label).toBeUndefined();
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
      // At 10 it runs through the top row; the label goes just below it.
      expect(low.find((p) => p.mark.id === 'firstDrip').label.y).toBe(12);
    });

    it('stands next to its line, also over the inset of the weight values', () => {
      const [mark] = placeMarks(
        [vline(1)],
        { ...PLOT, inset: 20 },
        toX,
        toY,
        width,
      );
      expect(mark.label.x).toBe(26);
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
      expect(drip.label).toEqual({ x: 66, y: 2, w: 32, h: 15 });
      // The tap target reaches from -12.5 to 31.5.
      expect(bloom.label.y).toBe(33.5);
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
      expect(target.label).toEqual({ x: 16, y: 0, w: 32, h: 15 });
      // The moment's label moves below it.
      expect(placed.find((p) => p.mark.id === 'firstDrip').label.y).toBe(17);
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
      expect(mark.label.x).toBe(36);
    });

    it('scales its sizes for a picture at another scale', () => {
      const [mark] = placeMarks([vline(5)], PLOT, toX, toY, width, 2);
      expect(mark.label).toEqual({ x: 72, y: 4, w: 64, h: 30 });
    });
  });

  it('places the lines alone where they lie with their labels', () => {
    const marks: ChartAnnotation[] = [
      vline(5),
      vline(30, 'After the plot'),
      { id: 'bloom', kind: 'range', t: 0, t2: 6, label: 'Pre-infusion' },
      { id: 'bloom', kind: 'range', t: 15, t2: 25, label: 'Past its end' },
      { id: 'target', kind: 'hline', y: 36, axisId: 'weight', label: 'Stop' },
      { id: 'target', kind: 'hline', y: 60, axisId: 'weight', label: 'Above' },
      { id: 'target', kind: 'hline', y: -5, axisId: 'weight', label: 'Below' },
    ];
    const labelled = placeMarks(marks, PLOT, toX, toY, width);
    expect(labelled.length).toBe(4);
    expect(placeLines(marks, PLOT, toX, toY)).toEqual(
      labelled.map(({ mark, x, x2, y, line }) => ({
        mark,
        x,
        x2,
        y,
        ...(line !== undefined && { line }),
      })),
    );
  });

  it('takes the short forms at a large text size, a symbol without text', () => {
    expect(
      shortMarks([
        { ...vline(5, 'First drip time'), symbol: 'drop' },
        {
          id: 'target',
          kind: 'hline',
          y: 36,
          label: 'Stop at weight 36.0 g',
          short: 'Stop 36.0 g',
        },
        { id: 'bloom', kind: 'vline', t: 2, label: 'Bloom' },
      ]).map((m) => m.label),
    ).toEqual(['', 'Stop 36.0 g', 'Bloom']);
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

    it('draws the labels of the live graph without a ground', async () => {
      await chart.mount('live', [['live', 'weight']]);
      rects = 0;
      texts = [];
      chart.renderer.setAnnotations([
        { id: 'bloom', kind: 'range', t: 0, t2: 3, label: 'Pre-infusion' },
        vline(5),
      ]);
      await chart.frame();

      expect(texts).toEqual(jasmine.arrayContaining(['Pre-infusion', 'Drip']));
      // Only the moment and the end of the range.
      expect(rects).toBe(2);
    });

    describe('at the largest text size on a 320 pt phone', () => {
      const MARKS: ChartAnnotation[] = [
        {
          id: 'bloom',
          kind: 'range',
          t: 0,
          // A usual bloom near the start: right of its line the short form
          // does not fit the plot beside the values, so it starts at the range.
          t2: 1,
          label: 'Bloom Time / Pre-infusion',
          short: 'Pre-infusion',
        },
        { ...vline(5, 'First drip time'), symbol: 'drop', tappable: true },
        {
          id: 'target',
          kind: 'hline',
          y: 15,
          axisId: 'weight',
          label: 'Stop at weight 15.0 g',
          short: 'Stop 15.0 g',
        },
      ];
      let fills: number;
      let dropStyles: unknown[];

      async function draw(): Promise<void> {
        fills = 0;
        dropStyles = [];
        spyOn(CanvasRenderingContext2D.prototype, 'fill').and.callFake(
          function (this: CanvasRenderingContext2D, path?: unknown) {
            fills++;
            if (path instanceof Path2D) {
              dropStyles.push(this.fillStyle);
            }
          },
        );
        document.documentElement.style.fontSize = '32px';
        try {
          await chart.mount('detail', [['live', 'weight']]);
          chart.renderer.resize(288, 200);
          texts = [];
          chart.renderer.setAnnotations(MARKS);
          await chart.frame();
        } finally {
          document.documentElement.style.fontSize = '';
        }
      }

      it('draws the short forms and the drop as a symbol', async () => {
        await draw();

        expect(texts).toEqual(
          jasmine.arrayContaining(['Pre-infusion', 'Stop 15.0 g']),
        );
        expect(texts).not.toContain('First drip time');
        expect(texts).not.toContain('Stop at weight 15.0 g');
        // The range and the drop.
        expect(fills).toBe(2);
        expect(chart.renderer.markBox('firstDrip')).not.toBeNull();
      });

      it('keeps the label of a range near the start inside the plot', async () => {
        await draw();
        const { u, marks } = chart.renderer as unknown as {
          u: Parameters<typeof valueBoxes>[0];
          marks: BrewMarksPlugin;
        };
        const ratio = u.ctx.canvas.width / u.width;
        const label = marks.place(u).find((p) => p.mark.id === 'bloom')?.label;

        expect(label).toBeDefined();
        expect(label.x).toBeGreaterThanOrEqual(u.bbox.left / ratio);
        expect(label.x + label.w).toBeLessThanOrEqual(
          (u.bbox.left + u.bbox.width) / ratio,
        );
      });

      it('puts the stop label at the plot edge, as the values stand beside it', async () => {
        await draw();
        const { u, marks } = chart.renderer as unknown as {
          u: Parameters<typeof valueBoxes>[0];
          marks: BrewMarksPlugin;
        };
        const ratio = u.ctx.canvas.width / u.width;
        const stop = marks.place(u).find((p) => p.mark.id === 'target');

        // Beside the plot the gap; before, the width of the weight values too.
        expect(stop?.label?.x).toBeLessThan(u.bbox.left / ratio + 20);
      });

      it('draws the tappable drop in the accent colour', async () => {
        await draw();

        expect(dropStyles).toEqual(['#9e2d45']);
      });

      it('keeps the values of the axes free', async () => {
        await draw();
        // The renderer's own chart and marks, as it drew them.
        const { u, marks } = chart.renderer as unknown as {
          u: Parameters<typeof valueBoxes>[0];
          marks: BrewMarksPlugin;
        };
        const placed = marks.place(u);
        const labels = placed.flatMap((p) => (p.label ? [p.label] : []));
        expect(labels.length).toBeGreaterThan(0);
        for (const label of labels) {
          for (const value of valueBoxes(u)) {
            const apart =
              label.x >= value.x + value.w ||
              value.x >= label.x + label.w ||
              label.y >= value.y + value.h ||
              value.y >= label.y + label.h;
            expect(apart)
              .withContext(JSON.stringify([label, value]))
              .toBeTrue();
          }
        }
      });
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
