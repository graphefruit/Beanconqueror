/**
 * The columns of a grid of cells, worked out from its width: a phone shows
 * two, a tablet up to four, no cell narrower than 7.5 times its text size;
 * at large text there is one. Nothing is cut.
 */

/** The tracks of the grid: 12 split into 1, 2, 3 or 4 columns, and any short row evenly. */
export const CELL_TRACKS = 12;

/** Narrowest cell, in text sizes. */
const MIN_CELL = 7.5;

/** From this width (CSS px) a grid has room for more than two columns, like Android's sw600dp. */
const WIDE_GRID = 600;

/** From this text size (px of 1em, 16 at 100 %) everything stacks. */
const LARGE_TEXT = 32;

/** On a screen narrower than this (a 320 pt phone), everything stacks from 130 %. */
export const NARROW_SCREEN = 360;
const NARROW_LARGE_TEXT = 1.3 * 16;

/**
 * Whether the text is large enough for every form row to stack, label over
 * value, and every grid to have one column: from 200 %, on a 320 pt phone
 * from 130 %.
 */
export function largeText(screenWidth: number, fontSize: number): boolean {
  // A text size measures a hair below its step (130 % as 20.797 px).
  return (
    fontSize >= LARGE_TEXT - 0.5 ||
    (screenWidth < NARROW_SCREEN && fontSize >= NARROW_LARGE_TEXT - 0.5)
  );
}

/**
 * The columns for `count` cells in a grid `width` wide at the text size
 * `fontSize`. Where four fit, the columns leave as few gaps in the last
 * row as they can (three cells take three columns, six take three).
 * `max` keeps pairs together, e.g. a time beside its temperature.
 */
export function cellColumns(
  count: number,
  width: number,
  fontSize: number,
  screenWidth = Number.POSITIVE_INFINITY,
  max = 4,
): number {
  if (count <= 1 || largeText(screenWidth, fontSize)) {
    return 1;
  }
  // A phone keeps two columns until the text is large; a cell too narrow
  // for its label or word is measured and takes a row of its own.
  const fit =
    width >= WIDE_GRID
      ? Math.max(2, Math.min(max, Math.floor(width / (MIN_CELL * fontSize))))
      : 2;
  if (count <= fit) {
    return count;
  }
  let columns = fit;
  let gaps = Number.POSITIVE_INFINITY;
  for (let tried = fit; tried >= 2; tried--) {
    const empty = (tried - (count % tried)) % tried;
    if (empty < gaps) {
      gaps = empty;
      columns = tried;
    }
  }
  return columns;
}

/** Where a cell stands in the grid. */
export interface CellPlace {
  /** Tracks of CELL_TRACKS it spans. */
  readonly span: number;
  /** In the first row: no line above it. */
  readonly top: boolean;
  /** At the start of its row: its line starts at the text edge. */
  readonly start: boolean;
  /** At the end of its row: no line after it. */
  readonly end: boolean;
}

/**
 * The places of cells in rows of `columns`. A wide cell takes a row of its
 * own and ends the row before it; the cells of a short row share its width
 * evenly. The order stays as given, which is the reading order.
 */
export function cellPlaces(
  wide: readonly boolean[],
  columns: number,
): CellPlace[] {
  const places: CellPlace[] = [];
  let row = 0;
  let at = 0;
  while (at < wide.length) {
    const end = wide[at] ? at + 1 : rowEnd(wide, at, columns);
    const span = CELL_TRACKS / (end - at);
    for (let cell = at; cell < end; cell++) {
      places.push({
        span,
        top: row === 0,
        start: cell === at,
        end: cell === end - 1,
      });
    }
    row++;
    at = end;
  }
  return places;
}

function rowEnd(
  wide: readonly boolean[],
  start: number,
  columns: number,
): number {
  let end = start;
  while (end < wide.length && end - start < columns && !wide[end]) {
    end++;
  }
  return end;
}
