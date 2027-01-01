/**
 * Whether a scale is shown as 5 stars: whole stars, or half stars with a step
 * of 0.5. Finer steps cannot be drawn as stars and are shown as points. Takes
 * stored values that may be strings.
 */
export function ratingAsStars(max: number, step: number): boolean {
  return Number(max) === 5 && (Number(step) === 1 || Number(step) === 0.5);
}
