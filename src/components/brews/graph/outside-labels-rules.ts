import type { ChartAnnotation, MarkId } from './brew-chart-port';

/**
 * Where the labels around the plot of a live graph stand and what they say, see
 * OutsideLabels. All lengths in one unit, whichever that is.
 */

const DIGITS = 3;

/**
 * A number of an axis with as many digits as have room beside the plot: 61.4 for 61.375.
 * What stands before the point is never left out.
 */
export function axisNumber(value: number): number {
  const whole = String(Math.trunc(Math.abs(value))).length;
  return Number(value.toPrecision(Math.max(DIGITS, whole)));
}

/** The stop weight beside the plot, a number at its line with a word below it. */
export interface StopLabel {
  /** Middle of the number. */
  readonly y: number;
  /** Text size of the number. */
  readonly size: number;
  readonly wordSize: number;
}

/** Middle of the word. */
export function wordY({ y, size, wordSize }: StopLabel): number {
  return y + (size + wordSize) * 0.56;
}

/** Whether a number of the axis with its middle at `y` would touch the stop weight or its word. */
export function touchesStop(y: number, stop: StopLabel): boolean {
  return y > stop.y - stop.size * 1.1 && y < wordY(stop) + stop.size * 1.05;
}

/** A mark that has its name above the plot. */
export interface NamedMark {
  readonly mark: ChartAnnotation;
  /** Left edge of its line. */
  readonly line: number;
  /** Where the name begins if nothing is in its way: at the line, or where a range begins. */
  readonly from: number;
}

/** The row above the plot in which the names stand. */
export interface NameRow {
  /** Right of the unit of the left axis. */
  readonly start: number;
  /** Where the names begin if they need the place of that unit, too. */
  readonly edge: number;
  readonly end: number;
  /** Between two names. */
  readonly gap: number;
}

export interface PlacedName extends NamedMark {
  /** Empty where only the symbol of the mark is left. */
  readonly text: string;
  readonly x: number;
  readonly width: number;
}

const shortName = ({ label, short = label }: ChartAnnotation): string => short;
const withFigure = (name: string, { figure }: ChartAnnotation): string =>
  figure ? `${name} ${figure}` : name;

/** What a name says, from all of it to what a short row leaves. */
const WORDINGS: readonly ((mark: ChartAnnotation) => string)[] = [
  (mark) => withFigure(mark.label, mark),
  (mark) => withFigure(shortName(mark), mark),
  shortName,
  (mark) => (mark.symbol ? '' : shortName(mark)),
];

/** Who gives way where the row has room for one name alone; its line stays. */
const GIVES_WAY: readonly (MarkId | undefined)[] = [
  undefined,
  'bloom',
  'firstDrip',
];

/**
 * The names of marks above the plot, given from left to right, each at the head of its line.
 * What they say follows from the length of the row and never from where the lines stand: so a
 * name stays the same while the time axis grows, and only moves along with its line.
 *
 * @param widthOf the width of a text, for an empty one that of the symbol
 */
export function placeNames(
  marks: readonly NamedMark[],
  row: NameRow,
  widthOf: (text: string) => number,
): PlacedName[] {
  for (const without of GIVES_WAY) {
    const named = marks.filter(({ mark }) => mark.id !== without);
    for (const start of [row.start, row.edge]) {
      for (const wording of WORDINGS) {
        const names = named.map((at) => {
          const text = wording(at.mark);
          return { ...at, text, width: widthOf(text) };
        });
        const length = names.reduce(
          (sum, { width }) => sum + width + row.gap,
          -row.gap,
        );
        if (length <= row.end - start) {
          return linedUp(names, { ...row, start });
        }
      }
    }
  }
  return [];
}

/** Each name where it begins, moved on by the one before it and back by the end of the row. */
function linedUp(
  names: readonly Omit<PlacedName, 'x'>[],
  { start, end, gap }: NameRow,
): PlacedName[] {
  let free = start;
  const movedOn = names.map((name) => {
    const x = Math.max(name.from, free);
    free = x + name.width + gap;
    return { ...name, x };
  });
  let limit = end;
  return movedOn
    .reverse()
    .map((name) => {
      const x = Math.min(name.x, limit - name.width);
      limit = x - gap;
      return { ...name, x };
    })
    .reverse();
}
