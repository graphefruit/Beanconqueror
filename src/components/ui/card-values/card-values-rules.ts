/** From here a label and its value no longer fit side by side twice. */
const LIST_FROM_TEXT_SCALE = 2;

/**
 * At 200 % text the values of a card become a list, each label above its
 * value, whatever the width; below that the width of the card alone decides
 * between two and three columns (a container query of 520 px).
 */
export function valuesAsList(textScale: number): boolean {
  return textScale >= LIST_FROM_TEXT_SCALE;
}

/**
 * Which cells span the full width in a grid of `columns`: the wide ones (a
 * long text, the grinder, the water) and a single cell left over in a row,
 * counted anew after each wide cell. Two left over of three columns stay in
 * columns one and two, so the columns line up.
 */
export function fullCells(wide: readonly boolean[], columns: 2 | 3): boolean[] {
  const full = [...wide];
  let run: number[] = [];
  const close = () => {
    if (run.length % columns === 1) {
      full[run[run.length - 1]] = true;
    }
    run = [];
  };
  wide.forEach((isWide, index) => {
    if (isWide) {
      close();
    } else {
      run.push(index);
    }
  });
  close();
  return full;
}

/**
 * `fullCells` among the cells `shown` in a form of the grid; a cell the
 * form leaves out takes no place and spans nothing.
 */
export function fullAmong(
  shown: readonly boolean[],
  wide: readonly boolean[],
  columns: 2 | 3,
): boolean[] {
  const indexes = shown.flatMap((isShown, index) => (isShown ? [index] : []));
  const full = fullCells(
    indexes.map((index) => wide[index]),
    columns,
  );
  const result = shown.map(() => false);
  indexes.forEach((index, at) => (result[index] = full[at]));
  return result;
}

/** The natural widths of the cells against the width of one column. */
export interface CellWidths {
  readonly key: string;
  /** The wider of label and value on one line, in px. */
  readonly natural: number;
}

/**
 * The cells whose label or value does not fit a column of `column` px on
 * one line: they take the full width.
 */
export function tooWide(
  cells: readonly CellWidths[],
  column: number,
): Set<string> {
  return new Set(
    cells.filter((cell) => cell.natural > column + 0.5).map((cell) => cell.key),
  );
}
