/** Rounding of the browser's measures, far below what moves a part. */
const EPSILON = 0.01;

/** How tight the line below the title is: short forms, then parts left out. */
export type SublineFit = 'all' | 'short' | 'yield';

/** A part of the line as measured: its natural width, and of its short form. */
export interface SublinePartWidth {
  readonly long: number;
  /** The width with its short form; the long one where it has none. */
  readonly short: number;
  readonly yields: boolean;
}

/**
 * The lines the parts take in a line of `width`, each part a box that wraps
 * as a whole; a part wider than the line takes a line of its own, cut.
 */
function linesOf(widths: readonly number[], width: number): number {
  let lines = 0;
  let used = 0;
  for (const part of widths) {
    if (lines === 0 || used + part > width + EPSILON) {
      lines++;
      used = 0;
    }
    used += part;
  }
  return lines;
}

function fits(
  widths: readonly number[],
  width: number,
  lines: number,
): boolean {
  return (
    linesOf(widths, width) <= lines &&
    widths.every((part) => part <= width + EPSILON)
  );
}

/**
 * The least tight form in which `parts` fit `lines` lines of `width`: all as
 * they are, then the short forms, then without the parts that yield. Where
 * even that does not fit, the line is cut there.
 */
export function sublineFit(
  parts: readonly SublinePartWidth[],
  width: number,
  lines: number,
): SublineFit {
  if (
    fits(
      parts.map((part) => part.long),
      width,
      lines,
    )
  ) {
    return 'all';
  }
  return fits(
    parts.map((part) => part.short),
    width,
    lines,
  )
    ? 'short'
    : 'yield';
}
