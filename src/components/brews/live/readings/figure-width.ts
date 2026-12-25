import type { FigureText } from './reading-place';

/** Of the digits of values (`.bq-figure`), all of one width, in font sizes. */
const DIGIT = 0.507;
const SIGNS: Readonly<Record<string, number>> = {
  '.': 0.242,
  ',': 0.232,
  ':': 0.304,
  '-': 0.364,
  '–': 0.422,
  '\u00a0': 0.2,
};

/** How large the digits behind a time are, as a share of it. */
export const REST_SIZE = 0.5;

/**
 * How wide a number is in the font of values, in font sizes. So a place can be made as wide
 * as the number that is to stand in it, and a number as large as its place allows, without
 * measuring the page while a brew runs.
 */
export function figureWidth({
  text,
  rest = '',
}: Pick<FigureText, 'text' | 'rest'>): number {
  return widthOf(text) + REST_SIZE * widthOf(rest);
}

function widthOf(text: string): number {
  return [...text].reduce((width, sign) => width + (SIGNS[sign] ?? DIGIT), 0);
}
