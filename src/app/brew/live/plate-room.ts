/** Where the numbers of a live view stand. */
export interface PlateRoom {
  /** The chart is beside them, so there is no height for a second row of values. */
  readonly isBesideChart: boolean;
  /** Of one row, in px. */
  readonly width: number;
  /** Of the text there, in px. */
  readonly fontSize: number;
}

/** So many font sizes four of the smaller values take side by side, and three of them. */
const WIDTH_OF_FOUR = 20.4;
const WIDTH_OF_THREE = 14;

/** How many of the smaller values find room, see livePlate(). */
export function roomForValues({
  isBesideChart,
  width,
  fontSize,
}: PlateRoom): number {
  const inFontSizes = width / fontSize;
  if (!isBesideChart || inFontSizes >= WIDTH_OF_FOUR) {
    return 4;
  }
  return inFontSizes >= WIDTH_OF_THREE ? 3 : 2;
}
