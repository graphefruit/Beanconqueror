import type uPlot from 'uplot';

import {
  columnGap,
  groundOf,
  insetAxesPlugin,
  insetColumns,
  insetRank,
  insetSide,
  labelY,
  valueBoxes,
} from '../inset-axes';

interface Call {
  op: 'stroke' | 'fill' | 'image';
  text: string;
  x: number;
  y: number;
  style: string;
  baseline: string;
}

/** A chart as the draw hook sees it: 200 × 100 CSS px at pixel ratio 2. */
function fakeChart(shown: Record<number, boolean>): {
  u: uPlot;
  calls: Call[];
  lines: number[][][];
  images: { image: CanvasImageSource; area: number[] }[];
  measured: string[];
  ctx: { font: string };
} {
  const measured: string[] = [];
  const calls: Call[] = [];
  const lines: number[][][] = [];
  const images: { image: CanvasImageSource; area: number[] }[] = [];
  const ctx = {
    canvas: { width: 400, height: 340 },
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineJoin: 'miter',
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    save: () => undefined,
    restore: () => undefined,
    setLineDash: () => undefined,
    // Every character 6 canvas px wide.
    measureText: (text: string) => {
      measured.push(text);
      return { width: text.length * 6 };
    },
    beginPath: () => lines.push([]),
    moveTo: (x: number, y: number) => lines[lines.length - 1].push([x, y]),
    lineTo: (x: number, y: number) => lines[lines.length - 1].push([x, y]),
    stroke() {
      lines[lines.length - 1].push([this.lineWidth, NaN]);
      calls.push({
        op: 'stroke',
        text: '',
        x: NaN,
        y: NaN,
        style: this.strokeStyle,
        baseline: '',
      });
    },
    strokeText(text: string, x: number, y: number) {
      calls.push({
        op: 'stroke',
        text,
        x,
        y,
        style: this.strokeStyle,
        baseline: this.textBaseline,
      });
    },
    fillText(text: string, x: number, y: number) {
      calls.push({
        op: 'fill',
        text,
        x,
        y,
        style: this.fillStyle,
        baseline: this.textBaseline,
      });
    },
    drawImage(image: CanvasImageSource, ...area: number[]) {
      images.push({ image, area });
      calls.push({
        op: 'image',
        text: '',
        x: NaN,
        y: NaN,
        style: '',
        baseline: '',
      });
    },
  };
  const u = {
    ctx,
    width: 200,
    bbox: { left: 20, top: 10, width: 360, height: 160 },
    axes: [0, 1, 2, 3, 4].map((i) => ({
      show: shown[i] ?? true,
    })),
    scales: {
      weight: { min: 0, max: 100 },
      flow: { min: 0, max: 10 },
      pressure: { min: 0, max: 12 },
      temperature: { min: 0, max: 100 },
    },
    // Value v of any scale at 170 - v canvas px.
    valToPos: (v: number) => 170 - v,
  } as unknown as uPlot;
  return { u, calls, lines, images, measured, ctx };
}

function pluginWith(
  halo: string | null = '#ffffff',
  fontPx = 11,
  outside = false,
  live = false,
) {
  return insetAxesPlugin({
    axes: [
      { index: 1, axisId: 'weight', colour: () => '#aa0000' },
      { index: 2, axisId: 'pressure', colour: () => '#00aa00' },
      { index: 3, axisId: 'flow', colour: () => '#0000aa' },
      { index: 4, axisId: 'temperature', colour: () => '#aaaa00' },
    ],
    halo,
    baseline: '#767676',
    font: 'sans-serif',
    fontPx,
    format: (v) => String(v),
    k: 1,
    outside,
    live,
  });
}

function drawWith(
  shown: Record<number, boolean> = {},
  halo: string | null = '#ffffff',
): Call[] {
  const { plugin, values } = pluginWith(halo);
  const { u, calls } = fakeChart({ 4: false, ...shown });
  expect(values(u, [0, 50, 100], 1, 0, 0)).toEqual([null, null, null]);
  values(u, [0, 6, 12], 2, 0, 0);
  values(u, [0, 5], 3, 0, 0);
  const draw = plugin.hooks.draw as (u: uPlot) => void;
  draw(u);
  return calls;
}

describe('inset axes', () => {
  it('puts weight left and the other axes right, flow at the edge', () => {
    expect(insetSide('weight')).toBe('left');
    expect(insetSide('flow')).toBe('right');
    expect(insetSide('custom:x')).toBe('right');
    expect(
      (['custom:x', 'water', 'temperature', 'pressure', 'flow'] as const)
        .slice()
        .sort((a, b) => insetRank(a) - insetRank(b)),
    ).toEqual(['flow', 'pressure', 'temperature', 'water', 'custom:x']);
  });

  it('lines the columns up from the edge inwards', () => {
    expect(insetColumns([20, 10, 30], 300, 'right', 1, 6)).toEqual([
      296, 270, 254,
    ]);
    expect(insetColumns([20, 10], 14, 'left', 1, 6)).toEqual([18, 44]);
    // An exported picture scales the gaps.
    expect(insetColumns([60, 30], 900, 'right', 3, 6)).toEqual([888, 810]);
    expect(insetColumns([20, 10], 300, 'right', 1, 12)).toEqual([296, 264]);
    expect(insetColumns([], 300, 'right', 1, 6)).toEqual([]);
  });

  it('widens the gap between columns with a large text only', () => {
    expect(columnGap(11)).toBe(6);
    expect(columnGap(14)).toBe(6);
    expect(columnGap(28)).toBe(12);
  });

  it('stands beside the plot at a large text size, with two columns on the right at most', () => {
    const { plugin, values, size } = pluginWith('#ffffff', 28, true);
    const { u, calls } = fakeChart({});
    values(u, [0, 50, 100], 1, 0, 0);
    values(u, [0, 6, 12], 2, 0, 0);
    values(u, [0, 5], 3, 0, 0);
    values(u, [0, 50, 100], 4, 0, 0);
    const sizes = [1, 2, 3, 4].map((i) => size(u, [], i));
    (plugin.hooks.draw as (u: uPlot) => void)(u);

    const fills = calls.filter((c) => c.op === 'fill');
    const column = (style: string): number[] => [
      ...new Set(fills.filter((c) => c.style === style).map((c) => c.x)),
    ];
    // Ratio 2: the edge 8 px out, the gap 2 × 12 px; weight right-aligned
    // left of the plot, flow and pressure left-aligned right of it.
    expect(column('#aa0000')).toEqual([20 - 8]);
    expect(column('#0000aa')).toEqual([380 + 8]);
    expect(column('#00aa00')).toEqual([380 + 8 + 6 + 24]);
    // A third column on the right would squeeze the lines.
    expect(column('#aaaa00')).toEqual([]);
    // Each axis takes its widest value and its gaps in CSS px, the third none.
    expect(sizes).toEqual([9 + 4 + 12, 6 + 12, 3 + 4 + 12, 0]);
    // No value lies on the plot.
    expect(
      valueBoxes(u).every((b) => b.x + b.w <= 10 || b.x >= 190),
    ).toBeTrue();
  });

  it('keeps the room of its widest value, so the live plot does not jump back', () => {
    const { values, size } = pluginWith('#ffffff', 28, true);
    const { u } = fakeChart({});
    values(u, [0, 50, 100], 1, 0, 0);
    const wide = size(u, [], 1);
    values(u, [0, 5], 1, 0, 0);

    expect(size(u, [], 1)).toBe(wide);
  });

  it('keeps room for three digits of a live weight from the start, so the plot does not jump once', () => {
    const live = pluginWith('#ffffff', 28, true, true);
    const { u } = fakeChart({});
    live.values(u, [0, 20, 40], 1, 0, 0);
    live.values(u, [0, 6, 12], 2, 0, 0);
    const stored = pluginWith('#ffffff', 28, true);
    stored.values(u, [0, 20, 40], 1, 0, 0);

    // "100" is 18 canvas px at ratio 2, "40" only 12.
    expect(live.size(u, [], 1)).toBe(9 + 4 + 12);
    expect(stored.size(u, [], 1)).toBe(6 + 4 + 12);
    // Pressure, here the first right column, does not count up during a brew.
    expect(live.size(u, [], 2)).toBe(6 + 4 + 12);
  });

  it('measures its room anew in another font, as before the canvas has its size', () => {
    const { values, size } = pluginWith('#ffffff', 28, true);
    const { u } = fakeChart({});
    // Pixel ratio 1 until the canvas is sized.
    (u as unknown as { width: number }).width = 400;
    values(u, [0, 50, 100], 1, 0, 0);
    size(u, [], 1);
    (u as unknown as { width: number }).width = 200;
    values(u, [0, 5], 1, 0, 0);

    expect(size(u, [], 1)).toBe(3 + 4 + 12);
  });

  it('takes no room beside the plot at a normal text size', () => {
    const { values, size } = pluginWith();
    const { u } = fakeChart({});
    values(u, [0, 50, 100], 1, 0, 0);

    expect(size(u, [], 1)).toBe(0);
  });

  it('centres a value on its height, inside the plot', () => {
    const plot = { top: 10, bottom: 170 };
    expect(labelY(100, plot, 11)).toBe(100);
    expect(labelY(12, plot, 11)).toBe(15.5);
    expect(labelY(170, plot, 22)).toBe(159);
  });

  it('finds the first ground behind the chart', () => {
    const card = document.createElement('div');
    card.style.backgroundColor = '#2a211a';
    const clear = document.createElement('div');
    const host = document.createElement('div');
    card.appendChild(clear).appendChild(host);
    document.body.appendChild(card);
    try {
      expect(groundOf(host)).toBe('rgb(42, 33, 26)');
      card.style.backgroundColor = 'rgba(0, 0, 0, 0)';
      document.body.style.backgroundColor = 'transparent';
      document.documentElement.style.backgroundColor = 'transparent';
      expect(groundOf(host)).toBeNull();
    } finally {
      card.remove();
      document.body.style.backgroundColor = '';
      document.documentElement.style.backgroundColor = '';
    }
  });

  it('finds the ground ion-content paints inside its shadow root', () => {
    const content = document.createElement('div');
    const painted = document.createElement('div');
    painted.id = 'background-content';
    painted.style.backgroundColor = '#ffffff';
    content.attachShadow({ mode: 'open' }).appendChild(painted);
    const host = content.appendChild(document.createElement('div'));
    const page = document.createElement('div');
    page.style.backgroundColor = '#ead9c4';
    page.appendChild(content);
    document.body.appendChild(page);
    try {
      expect(groundOf(host)).toBe('rgb(255, 255, 255)');
    } finally {
      page.remove();
    }
  });

  it('draws the values of the shown axes in their colour on a halo of the ground', () => {
    const calls = drawWith();

    const fills = calls.filter((c) => c.op === 'fill');
    // The halo keeps a line that runs under a value from striking it through.
    const strokes = calls.filter((c) => c.op === 'stroke');
    expect(strokes.length).toBe(fills.length);
    expect(strokes.every((c) => c.style === '#ffffff')).toBeTrue();
    const column = (style: string): number[] => [
      ...new Set(fills.filter((c) => c.style === style).map((c) => c.x)),
    ];
    // Ratio 2: the edge 8 px in; flow ('5' 6 px wide) at the edge, pressure 12 px further.
    expect(column('#aa0000')).toEqual([28]);
    expect(column('#0000aa')).toEqual([372]);
    expect(column('#00aa00')).toEqual([372 - 6 - 12]);
    // A value stands centred on the height it marks.
    const twelve = fills.find((c) => c.text === '12');
    expect(twelve?.y).toBe(170 - 12);
    expect(twelve?.baseline).toBe('middle');
    // Its 0 stays half a line inside the plot's bottom.
    expect(fills.find((c) => c.text === '0' && c.style === '#00aa00')?.y).toBe(
      170 - 11,
    );
    const weight = fills.find((c) => c.text === '50' && c.style === '#aa0000');
    expect(weight?.y).toBe(170 - 50);
    expect(weight?.baseline).toBe('middle');
  });

  it('draws no halo on a clear picture', () => {
    const calls = drawWith({}, null);

    expect(calls.some((c) => c.op === 'stroke')).toBeFalse();
    expect(calls.length).toBe(3 + 3 + 2);
  });

  it('draws the x and y base lines just outside the bottom and left plot edge', () => {
    const { plugin } = pluginWith();
    // Hidden axes keep the base lines.
    const { u, calls, lines } = fakeChart({ 1: false, 2: false, 3: false });
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);

    // Ratio 2: two canvas px wide, centred one px outside the edges.
    expect(lines).toEqual([
      [
        [19, 10],
        [19, 171],
        [380, 171],
        [2, NaN],
      ],
    ]);
    expect(calls.map((c) => c.style)).toEqual(['#767676']);
  });

  it('leaves out a hidden axis and gives its column to the next', () => {
    const calls = drawWith({ 3: false });

    expect(calls.some((c) => c.style === '#0000aa')).toBeFalse();
    const pressure = calls.filter(
      (c) => c.op === 'fill' && c.style === '#00aa00',
    );
    expect(pressure.length).toBe(3);
    expect(pressure.every((c) => c.x === 372)).toBeTrue();
  });

  it('draws a few values as text in every frame, also when they stay the same', () => {
    // A picture of them, put on the canvas each frame, cost an older phone's
    // WebView more than the texts.
    const { plugin, values } = pluginWith();
    const { u, calls } = fakeChart({});
    const draw = plugin.hooks.draw as (u: uPlot) => void;
    for (let frame = 0; frame < 3; frame++) {
      values(u, [0, 50, 100], 1, 0, 0);
      values(u, [0, 6, 12], 2, 0, 0);
      values(u, [0, 5], 3, 0, 0);
      draw(u);
    }

    const texts = (op: Call['op']) =>
      calls.filter((c) => c.op === op).map((c) => c.text);
    const once = ['0', '50', '100', '0', '6', '12', '0', '5'];
    expect(texts('fill').sort()).toEqual([...once, ...once, ...once].sort());
    expect(texts('stroke').length).toBe(3 * once.length);
  });

  it('draws the values in the text size it is given', () => {
    const { plugin, values } = pluginWith('#ffffff', 22);
    const { u, calls, ctx } = fakeChart({});
    values(u, [0, 50, 100], 1, 0, 0);
    (plugin.hooks.draw as (u: uPlot) => void)(u);

    // Ratio 2: 44 canvas px; the 0 stays half a line inside the plot.
    expect(ctx.font).toBe('44px sans-serif');
    expect(calls.find((c) => c.op === 'fill' && c.text === '0')?.y).toBe(
      170 - 22,
    );
    expect(valueBoxes(u).map((b) => b.h)).toEqual([22, 22, 22]);
  });

  it('measures each text once, not in every frame', () => {
    const { plugin, values } = pluginWith();
    const { u, measured } = fakeChart({});
    const draw = plugin.hooks.draw as (u: uPlot) => void;
    for (let frame = 0; frame < 3; frame++) {
      values(u, [0, 50, 100], 1, 0, 0);
      values(u, [0, 6, 12], 2, 0, 0);
      values(u, [0, 5], 3, 0, 0);
      draw(u);
    }

    expect(measured.sort()).toEqual(['0', '100', '12', '5', '50', '6']);
  });

  describe('many values that stay as they are', () => {
    const steps = (count: number, step: number) =>
      Array.from({ length: count }, (_, i) => i * step);
    // 20 + 15 + 10 values, as many as the maximized live graph shows.
    const WEIGHT = steps(20, 5);
    const PRESSURE = steps(15, 1);
    const FLOW = steps(10, 1);

    function drawSeveral(times: number) {
      const { plugin, values } = pluginWith();
      const chart = fakeChart({});
      const draw = plugin.hooks.draw as (u: uPlot) => void;
      const frame = (weight: number[]) => {
        values(chart.u, weight, 1, 0, 0);
        values(chart.u, PRESSURE, 2, 0, 0);
        values(chart.u, FLOW, 3, 0, 0);
        draw(chart.u);
      };
      for (let i = 0; i < times; i++) {
        frame(WEIGHT);
      }
      return { ...chart, frame };
    }

    it('come from a picture of the strips along the plot edges from the second frame on', () => {
      const { calls, images, frame } = drawSeveral(1);
      const direct = calls.length;
      expect(direct).toBe(2 * 45);

      frame(WEIGHT);
      frame(WEIGHT);

      expect(calls.slice(direct).every((c) => c.op === 'image')).toBeTrue();
      // The picture takes the widths measured in the first frame, in the same
      // font (6 px a character). Columns stand 8 px from the edge and 12 px
      // apart; the halo takes 4 px past the innermost one. The strips span the
      // canvas height.
      const widest = (vs: number[]) =>
        Math.max(...vs.map((v) => String(v).length * 6));
      const leftEnd = Math.ceil(20 + 8 + widest(WEIGHT) + 4);
      const rightStart = Math.floor(
        380 - (8 + widest(FLOW) + 12 + widest(PRESSURE) + 4),
      );
      const strip = (x: number, w: number) => [x, 0, w, 340, x, 0, w, 340];
      const strips = [
        strip(20, leftEnd - 20),
        strip(rightStart, 400 - rightStart),
      ];
      expect(images.map((i) => i.area)).toEqual([...strips, ...strips]);
      // One picture, as large as the chart's canvas.
      expect(new Set(images.map((i) => i.image)).size).toBe(1);
      const picture = images[0].image as HTMLCanvasElement;
      expect([picture.width, picture.height]).toEqual([400, 340]);
    });

    it('beside the plot come from the strips between plot and canvas edges', () => {
      const { plugin, values } = pluginWith('#ffffff', 28, true);
      const { u, images } = fakeChart({});
      const draw = plugin.hooks.draw as (u: uPlot) => void;
      for (let frame = 0; frame < 2; frame++) {
        values(u, WEIGHT, 1, 0, 0);
        values(u, PRESSURE, 2, 0, 0);
        values(u, FLOW, 3, 0, 0);
        draw(u);
      }

      const strip = (x: number, w: number) => [x, 0, w, 340, x, 0, w, 340];
      expect(images.map((i) => i.area)).toEqual([strip(0, 20), strip(380, 20)]);
    });

    for (const [count, pictured] of [
      [39, false],
      [40, true],
    ] as const) {
      it(`come from a picture only from 40 of them on (${count})`, () => {
        const { plugin, values } = pluginWith();
        const { u, calls } = fakeChart({});
        const draw = plugin.hooks.draw as (u: uPlot) => void;
        for (let frame = 0; frame < 3; frame++) {
          values(u, WEIGHT, 1, 0, 0);
          values(u, PRESSURE, 2, 0, 0);
          values(u, steps(count - 35, 1), 3, 0, 0);
          draw(u);
        }

        // Two strips in each frame after the first.
        expect(calls.filter((c) => c.op === 'image').length).toBe(
          pictured ? 4 : 0,
        );
        expect(calls.filter((c) => c.op === 'fill').length).toBe(
          pictured ? count : 3 * count,
        );
      });
    }

    it('are drawn anew as soon as one changes', () => {
      const { calls, frame } = drawSeveral(3);
      const before = calls.length;

      frame(steps(20, 4));

      const fresh = calls.slice(before);
      expect(fresh.some((c) => c.op === 'image')).toBeFalse();
      expect(fresh.find((c) => c.op === 'fill' && c.text === '76')?.y).toBe(
        170 - 76,
      );
    });

    for (const [theme, groundColour] of [
      ['light', '#ffffff'],
      ['dark', '#1e1e1e'],
    ]) {
      it(`look the same from the picture as drawn directly (${theme})`, () => {
        const canvasOf = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 400;
          canvas.height = 340;
          return canvas;
        };
        // The lines below the values, as uPlot draws them before the values,
        // on a clear canvas: the ground is the card behind it.
        const ground = (ctx: CanvasRenderingContext2D) => {
          ctx.clearRect(0, 0, 400, 340);
          ctx.strokeStyle = '#2b6cb0';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(400, 340);
          ctx.stroke();
        };
        const chartOn = (canvas: HTMLCanvasElement) => {
          const { u } = fakeChart({});
          return { ...u, ctx: canvas.getContext('2d') } as unknown as uPlot;
        };
        // What the eye sees: the canvas laid over its ground.
        const onGround = (rgba: Uint8ClampedArray) => {
          const probe = document.createElement('canvas').getContext('2d');
          probe.fillStyle = groundColour;
          probe.fillRect(0, 0, 1, 1);
          const below = probe.getImageData(0, 0, 1, 1).data;
          return rgba.map((v, i) => {
            const channel = i % 4;
            const alpha = rgba[i - channel + 3] / 255;
            return channel === 3
              ? 255
              : v * alpha + below[channel] * (1 - alpha);
          });
        };
        const frames = (canvas: HTMLCanvasElement, count: number) => {
          const { plugin, values } = pluginWith(groundColour);
          const u = chartOn(canvas);
          const draw = plugin.hooks.draw as (u: uPlot) => void;
          for (let i = 0; i < count; i++) {
            values(u, WEIGHT, 1, 0, 0);
            values(u, PRESSURE, 2, 0, 0);
            values(u, FLOW, 3, 0, 0);
            ground(u.ctx);
            draw(u);
          }
          return onGround(u.ctx.getImageData(0, 0, 400, 340).data);
        };

        const direct = frames(canvasOf(), 1);
        const pictured = frames(canvasOf(), 3);

        let largest = 0;
        for (let i = 0; i < direct.length; i++) {
          largest = Math.max(largest, Math.abs(direct[i] - pictured[i]));
        }
        // Rounding on the soft edges of the halo at most.
        expect(largest).toBeLessThanOrEqual(2);
        // Values were drawn: the picture is not just the ground and the line.
        const plain = canvasOf().getContext('2d');
        ground(plain);
        const empty = onGround(plain.getImageData(0, 0, 400, 340).data);
        expect(direct.some((v, i) => v !== empty[i])).toBeTrue();
      });
    }
  });

  it('tells where its values stand in CSS pixels, so the marks keep clear of them', () => {
    const { plugin, values } = pluginWith();
    const { u } = fakeChart({});
    values(u, [0, 50, 100], 1, 0, 0);
    values(u, [0, 6, 12], 2, 0, 0);
    values(u, [0, 5], 3, 0, 0);
    expect(valueBoxes(u)).toEqual([]);
    (plugin.hooks.draw as (u: uPlot) => void)(u);

    const boxes = valueBoxes(u);
    expect(boxes.length).toBe(8);
    // '50' of the weight, left-aligned 8 canvas px in, 11 high around 60.
    expect(boxes).toContain({ x: 14, y: 54.5, w: 6, h: 11 });
    // '5' of the flow, right-aligned at the edge, kept inside the plot.
    expect(boxes).toContain({ x: 183, y: 74, w: 3, h: 11 });
  });
});
