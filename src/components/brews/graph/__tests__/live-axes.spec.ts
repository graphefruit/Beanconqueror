import type uPlot from 'uplot';

import {
  liveAxesPlugin,
  liveAxisPicks,
  liveHeaderHeight,
  liveSidePadding,
  liveSplits,
  liveTimeHeight,
} from '../live-axes';

/**
 * The axis lines a chart of 200 CSS px at pixel ratio 2 gets, its plot from
 * 30 to 190 canvas px high and from 48 to 348 wide; axis 2 shown or not.
 */
function axisLines(right: boolean): number[][][] {
  const lines: number[][][] = [];
  const ctx = {
    canvas: { width: 400, height: 240 },
    lineWidth: 1,
    strokeStyle: '',
    save: () => undefined,
    restore: () => undefined,
    setLineDash: () => undefined,
    beginPath: () => lines.push([]),
    moveTo: (x: number, y: number) => lines[lines.length - 1].push([x, y]),
    lineTo: (x: number, y: number) => lines[lines.length - 1].push([x, y]),
    stroke() {
      lines[lines.length - 1].push([this.lineWidth, NaN]);
    },
  };
  const u = {
    ctx,
    width: 200,
    bbox: { left: 48, top: 30, width: 300, height: 160 },
    axes: [{ show: true }, { show: true }, { show: right }],
    scales: { weight: { min: 0, max: 50 }, pressure: { min: 0, max: 9 } },
  } as unknown as uPlot;
  const { plugin, values } = liveAxesPlugin({
    axes: [
      { index: 1, axisId: 'weight', unit: () => 'g' },
      { index: 2, axisId: 'pressure', unit: () => 'bar' },
    ],
    text: '#000',
    baseline: '#767676',
    font: 'sans-serif',
    fontPx: 14,
    margin: 16,
    format: String,
    formatTime: String,
    short: false,
    target: () => false,
  });
  values(u, [0, 25, 50], 1, 0, 0);
  values(u, [0, 4.5, 9], 2, 0, 0);
  (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
  return lines;
}

describe('live axes', () => {
  it('draws the value axis from the top of the plot down to the base line', () => {
    // Two canvas px wide, centred one px outside the plot.
    expect(axisLines(false)).toEqual([
      [
        [47, 30],
        [47, 191],
        [348, 191],
        [2, NaN],
      ],
    ]);
  });

  it('draws a second value axis at the right edge while one shows there', () => {
    expect(axisLines(true)).toEqual([
      [
        [47, 30],
        [47, 191],
        [349, 191],
        [349, 30],
        [2, NaN],
      ],
    ]);
  });

  it('writes weight on the left and one other axis on the right, pressure first', () => {
    expect(
      liveAxisPicks(['weight', 'flow', 'pressure', 'temperature']),
    ).toEqual({ left: 'weight', right: 'pressure' });
    expect(liveAxisPicks(['weight', 'temperature', 'flow'])).toEqual({
      left: 'weight',
      right: 'flow',
    });
    expect(liveAxisPicks(['custom:a', 'water'])).toEqual({ right: 'water' });
    expect(liveAxisPicks(['weight'])).toEqual({ left: 'weight' });
    expect(liveAxisPicks([])).toEqual({});
  });

  it('marks zero, middle and highest value', () => {
    expect(liveSplits(0, 50)).toEqual([0, 25, 50]);
    expect(liveSplits(0, 9)).toEqual([0, 4.5, 9]);
  });

  it('keeps the room of the concept frame around the plot', () => {
    expect(liveSidePadding('left', false)).toBe(48);
    expect(liveSidePadding('right', false)).toBe(52);
    expect(liveSidePadding('left', true)).toBe(16);
    expect(liveSidePadding('right', true)).toBe(16);
    expect(liveHeaderHeight(14)).toBeCloseTo(26.2, 6);
    expect(liveTimeHeight(14)).toBeCloseTo(24.2, 6);
  });
});
