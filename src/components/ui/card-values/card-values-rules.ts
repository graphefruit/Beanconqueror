/** Columns of the values of a list card: a list, a phone, a wide card. */
export type CardColumns = 1 | 2 | 3;

/** A tablet or a phone turned sideways. */
const THREE_COLUMNS_FROM_PX = 520;
/** From here a label and its value no longer fit side by side twice. */
const LIST_FROM_TEXT_SCALE = 2;

/**
 * The columns by the measured width of the card in px, not by the text
 * size, so a phone at 130 % keeps two; at 200 % text the values become a
 * list, each label above its value. Two before the card is measured.
 */
export function cardColumns(widthPx: number, textScale: number): CardColumns {
  if (textScale >= LIST_FROM_TEXT_SCALE) {
    return 1;
  }
  return widthPx >= THREE_COLUMNS_FROM_PX ? 3 : 2;
}

/**
 * Which cells span the full width: the wide ones (a long text, the grinder,
 * the water) and a single cell left over in a row, counted anew after each
 * wide cell. Two left over of three columns stay in columns one and two, so
 * the columns line up.
 */
export function fullCells(
  wide: readonly boolean[],
  columns: CardColumns,
): boolean[] {
  const full = [...wide];
  if (columns === 1) {
    return full;
  }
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

/** A number as shown and its unit, which is set smaller. */
export interface ValueParts {
  readonly figure: string;
  readonly unit: string;
}

// Digits with their signs and group spaces ("1 000", "20,4", "1:16", "8/10",
// "★ 4,5", "–"), then at most one word as the unit ("g", "°C", "Tage").
const NUMBER_VALUE =
  /^((?:★[ \u00a0])?[\d–-][\d.,:/–\- \u00a0\u202f]*?)(?:[ \u00a0\u202f](\S+))?$/u;

/**
 * A value that is a number, parted from its unit; undefined for a text
 * (a grinder, a country), which is set in the size of running text.
 */
export function valueParts(shown: string): ValueParts | undefined {
  const match = NUMBER_VALUE.exec(shown.trim());
  if (!match) {
    return undefined;
  }
  const unit = match[2] ?? '';
  if (/^\d/u.test(unit)) {
    return { figure: shown.trim(), unit: '' };
  }
  return { figure: match[1].trim(), unit };
}
