import { clockText } from '../../../stores/core/clock-text';
import { numberText } from '../../../stores/core/number-text';
import type { FlowSeriesBuffer } from './flow-series-buffer';
import { nearestSample } from './overlays/cursor-line';
import { seriesColour, type SeriesDef, type SeriesId } from './series-def';

/** A brew longer than this moves its cursor by five seconds, a shorter one by one. */
export const LONG_BREW_SEC = 90;
/** Spacing of labels laid out apart. */
export const LABEL_MIN_GAP = 28;

/** Seconds the keys and the − and + of the large graph move its cursor. */
export function cursorStep(endSec: number): 1 | 5 {
  return endSec > LONG_BREW_SEC ? 5 : 1;
}

/** The cursor `direction` steps on from `sec`, in tenths, within [0, end]. */
export function steppedCursor(
  sec: number,
  direction: 1 | -1,
  step: number,
  endSec: number,
): number {
  const next = Math.min(endSec, Math.max(0, sec + direction * step));
  return Math.round(next * 10) / 10;
}

/**
 * The time at the cursor as a clock: "0:19,3" on a graph shorter than a
 * minute, in whole seconds ("4:35") on a longer one.
 */
export function cursorClock(
  sec: number,
  endSec: number,
  language: string,
): string {
  if (endSec >= 60) {
    return clockText(sec);
  }
  const tenths = Math.round(Math.max(0, sec) * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  const text = numberText(rest, language, { min: 1, max: 1 });
  return `${minutes}:${rest < 10 ? '0' : ''}${text}`;
}

/** One series in the values bar of the large graph. */
export interface ReadoutValue {
  readonly id: SeriesId;
  readonly label: string;
  readonly colour: string;
  /** "18,5 g". */
  readonly value: string;
  /** The value of the reference at the same time, where it has the series. */
  readonly reference: string | undefined;
}

/** The value of `id` in `buffer` nearest to `time`, with its unit. */
function valueAt(
  buffer: FlowSeriesBuffer | null,
  id: SeriesId,
  time: number,
  unit: string,
  language: string,
): string | undefined {
  if (!buffer?.has(id)) {
    return undefined;
  }
  const { t, y } = buffer.view(id);
  const i = nearestSample(t, y, time);
  if (i < 0) {
    return undefined;
  }
  const number = numberText(y[i], language, { min: 1, max: 1 });
  return unit ? `${number} ${unit}` : number;
}

/**
 * What the values bar shows at `time`: each shown live series in `shown`
 * with its value and that of its reference, in the order of `shown`.
 */
export function readoutAt(
  time: number,
  live: FlowSeriesBuffer,
  reference: FlowSeriesBuffer | null,
  shown: readonly SeriesDef[],
  dark: boolean,
  language: string,
): ReadoutValue[] {
  const values: ReadoutValue[] = [];
  for (const def of shown) {
    const value =
      def.kind === 'live'
        ? valueAt(live, def.id, time, def.unit, language)
        : undefined;
    if (value !== undefined) {
      values.push({
        id: def.id,
        label: def.label,
        colour: seriesColour(def, dark),
        value,
        reference: valueAt(reference, def.id, time, def.unit, language),
      });
    }
  }
  return values;
}

/** The table of the values of a stored graph, for screen readers. */
export interface ValueTable {
  /** Seconds between the rows: 1, or 10 on a long brew. */
  readonly step: 1 | 10;
  /** The names of the shown live series, the heads of the columns. */
  readonly heads: readonly string[];
  readonly rows: readonly {
    readonly time: string;
    readonly values: readonly string[];
  }[];
}

/**
 * The values of each shown live series from 0 to the end of `live`, one
 * row a second, every ten on a brew longer than `LONG_BREW_SEC`; a series
 * without a value at a time has "–" there.
 */
export function valueTable(
  live: FlowSeriesBuffer,
  shown: readonly SeriesDef[],
  language: string,
): ValueTable {
  const series = shown.filter((def) => def.kind === 'live');
  const end = live.endTime();
  const step = end > LONG_BREW_SEC ? 10 : 1;
  const rows = [];
  for (let time = 0; time <= end + 1e-6; time += step) {
    rows.push({
      time: clockText(time),
      values: series.map(
        (def) => valueAt(live, def.id, time, def.unit, language) ?? '–',
      ),
    });
  }
  return { step, heads: series.map((def) => def.label), rows };
}

/**
 * Label centres (same order as `targets`) at least `gap` apart, pushed
 * into [top, bottom]; closer together where the room is too small for that gap.
 */
export function layoutLabels(
  targets: readonly number[],
  top: number,
  bottom: number,
  gap = LABEL_MIN_GAP,
): number[] {
  const minGap =
    targets.length > 1
      ? Math.min(gap, (bottom - top) / (targets.length - 1))
      : gap;
  const order = targets
    .map((_, i) => i)
    .sort((a, b) => targets[a] - targets[b]);
  const ys = order.map((i) => targets[i]);
  const n = ys.length;
  for (let i = 1; i < n; i++) {
    ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
  }
  if (n > 0 && ys[n - 1] > bottom) {
    ys[n - 1] = bottom;
    for (let i = n - 2; i >= 0; i--) {
      ys[i] = Math.min(ys[i], ys[i + 1] - minGap);
    }
  }
  if (n > 0 && ys[0] < top) {
    ys[0] = top;
    for (let i = 1; i < n; i++) {
      ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
    }
  }
  const result = new Array<number>(n);
  order.forEach((original, sorted) => (result[original] = ys[sorted]));
  return result;
}

/** A name of a line, at the height where the line ends. */
export interface LineEndName<T> {
  readonly id: T;
  readonly label: string;
  /** Top of the name in px from the top of the chart. */
  readonly top: number;
}

/**
 * The names of the lines that end in `ends` (y in px), each `rowHeight` high,
 * centred on the end of its line where they do not overlap, all inside a
 * chart `height` high. Names without a line end are left out.
 */
export function lineEndNames<T>(
  names: readonly { id: T; label: string }[],
  ends: ReadonlyMap<T, number>,
  height: number,
  rowHeight: number,
): LineEndName<T>[] {
  const drawn = names.filter((name) => ends.has(name.id));
  const centres = layoutLabels(
    drawn.map((name) => ends.get(name.id)),
    rowHeight / 2,
    height - rowHeight / 2,
    rowHeight,
  );
  return drawn.map((name, i) => ({
    id: name.id,
    label: name.label,
    top: centres[i] - rowHeight / 2,
  }));
}
