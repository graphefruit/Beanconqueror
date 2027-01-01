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
