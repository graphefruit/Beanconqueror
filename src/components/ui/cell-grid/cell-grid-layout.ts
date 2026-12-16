/**
 * The columns of a grid of cells, worked out from its width: no cell is
 * narrower than 7.5 times its text size, nothing is cut. A phone shows two
 * columns at most, a tablet four; at twice the text size there is one.
 */

/** The tracks of the grid: 12 split into 1, 2, 3 or 4 columns, and any short row evenly. */
export const CELL_TRACKS = 12;

/** Narrowest cell, in text sizes. */
const MIN_CELL = 7.5;

/** From this width (CSS px) a grid has room for more than two columns, like Android's sw600dp. */
const WIDE_GRID = 600;

/** From this text size (px of 1em, 16 at 100 %) a grid has one column. */
const ONE_COLUMN_TEXT = 32;

/**
 * The columns for `count` cells in a grid `width` wide at the text size
 * `fontSize`. Where four fit, the columns leave as few gaps in the last
 * row as they can (three cells take three columns, six take three).
 */
export function cellColumns(
  count: number,
  width: number,
  fontSize: number,
): number {
  if (count <= 1 || fontSize >= ONE_COLUMN_TEXT) {
    return 1;
  }
  const most = width >= WIDE_GRID ? 4 : 2;
  const fit = Math.max(
    1,
    Math.min(most, Math.floor(width / (MIN_CELL * fontSize))),
  );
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
      places.push({ span, top: row === 0, start: cell === at });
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
