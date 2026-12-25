import type { ChartAnnotation } from '../brew-chart-port';
import {
  axisNumber,
  placeNames,
  touchesStop,
  wordY,
  type NamedMark,
  type NameRow,
  type StopLabel,
} from '../outside-labels-rules';

const DRIP: ChartAnnotation = {
  id: 'firstDrip',
  kind: 'vline',
  label: 'First drip',
  short: 'Drip',
  figure: '0:06',
  symbol: 'drop',
};
const BLOOM: ChartAnnotation = {
  id: 'bloom',
  kind: 'vline',
  label: 'Bloom',
  figure: '0:35',
};

/** The unit of the left axis stands from 0 to 30, that of the right one from 200 on. */
const ROW: NameRow = { start: 40, edge: 10, end: 200, gap: 10 };
/** Each letter is 5 wide, and so is the drop. */
const widthOf = (text: string) => Math.max(1, text.length) * 5;

const at = (mark: ChartAnnotation, line: number): NamedMark => ({
  mark,
  line,
  from: line,
});
/** What the row says, and where. */
const said = (marks: readonly NamedMark[], row: Partial<NameRow> = {}) =>
  placeNames(marks, { ...ROW, ...row }, widthOf).map(({ text, x }) => [
    text,
    x,
  ]);

describe('axisNumber', () => {
  it('has three digits at most, as many as have room beside the plot', () => {
    expect([42, 20.5, 4.5, 0].map(axisNumber)).toEqual([42, 20.5, 4.5, 0]);
    expect(axisNumber(61.375)).toBe(61.4);
    expect(axisNumber(1.3125)).toBe(1.31);
  });

  it('rounds nothing before the point', () => {
    expect(axisNumber(1250)).toBe(1250);
    expect(axisNumber(1250.5)).toBe(1251);
    expect(axisNumber(-1250)).toBe(-1250);
  });
});

describe('the stop weight at its line', () => {
  const STOP: StopLabel = { y: 100, size: 10, wordSize: 8 };

  it('has its word below it, and neither covers the other', () => {
    const top = wordY(STOP) - STOP.wordSize / 2;
    expect(top).toBeGreaterThan(STOP.y + STOP.size / 2);
    expect(top).toBeLessThan(STOP.y + STOP.size);
  });

  it('is touched by no number of the axis, nor is its word', () => {
    const touches = (y: number) => touchesStop(y, STOP);
    expect([80, 88].map(touches)).toEqual([false, false]);
    expect([90, 100, 110, 118].map(touches)).toEqual([true, true, true, true]);
    expect([121, 140].map(touches)).toEqual([false, false]);
  });
});

describe('placeNames', () => {
  it('begins each name at its line, with its time', () => {
    expect(said([at(BLOOM, 60)])).toEqual([['Bloom 0:35', 60]]);
    expect(said([at(DRIP, 45), at(BLOOM, 140)])).toEqual([
      ['First drip 0:06', 45],
      ['Bloom 0:35', 140],
    ]);
    expect(said([])).toEqual([]);
  });

  it('says a mark without a time by its name alone', () => {
    const { figure, ...bare } = BLOOM;
    expect(figure).toBeDefined();
    expect(said([at(bare, 60)])).toEqual([['Bloom', 60]]);
  });

  it('keeps a name in the row at either end', () => {
    expect(said([at(BLOOM, 32)])).toEqual([['Bloom 0:35', 40]]);
    expect(said([at(BLOOM, 190)])).toEqual([['Bloom 0:35', 150]]);
  });

  it('moves a name aside for the one before it, and that one back where the row ends', () => {
    expect(said([at(DRIP, 60), at(BLOOM, 70)])).toEqual([
      ['First drip 0:06', 60],
      ['Bloom 0:35', 145],
    ]);
    expect(said([at(DRIP, 100), at(BLOOM, 110)])).toEqual([
      ['First drip 0:06', 65],
      ['Bloom 0:35', 150],
    ]);
  });

  it('says less where the row is short: the short name, then no time, then the drop alone', () => {
    const marks = [at(DRIP, 40), at(BLOOM, 60)];
    const texts = (end: number) => said(marks, { end }).map(([text]) => text);
    expect(texts(175)).toEqual(['First drip 0:06', 'Bloom 0:35']);
    expect(texts(174)).toEqual(['Drip 0:06', 'Bloom 0:35']);
    expect(texts(144)).toEqual(['Drip', 'Bloom']);
    expect(texts(94)).toEqual(['', 'Bloom']);
  });

  it('takes the place of the unit where they would not fit beside it', () => {
    expect(said([at(DRIP, 40), at(BLOOM, 60)], { end: 79 })).toEqual([
      ['Drip', 24],
      ['Bloom', 54],
    ]);
  });

  it('keeps the first drip where only one has room, and none where nothing has', () => {
    expect(said([at(BLOOM, 40), at(DRIP, 60)], { end: 40 })).toEqual([
      ['Drip', 20],
    ]);
    expect(said([at(BLOOM, 12)], { end: 14 })).toEqual([]);
  });

  it('says the same wherever the lines stand, so no name changes while the time axis grows', () => {
    const texts = (scale: number) =>
      said([at(DRIP, 40 + 100 * scale), at(BLOOM, 40 + 130 * scale)]).map(
        ([text]) => text,
      );
    expect(texts(0.2)).toEqual(texts(1));
  });
});
