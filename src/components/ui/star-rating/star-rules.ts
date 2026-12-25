/** The stars of a rating on the scale 5; 0 and below are no rating. */
export const STARS: readonly number[] = [1, 2, 3, 4, 5];

/**
 * What a tap on the star `tapped` makes of the rating `now`: that star, with the next tap
 * on it half of it where halves are given, and with the one after that no rating.
 */
export function tappedRating(
  tapped: number,
  now: number,
  halves: boolean,
): number {
  if (tapped === now) {
    return halves ? tapped - 0.5 : 0;
  }
  return halves && tapped - 0.5 === now ? 0 : tapped;
}

/** How much of the star `star` a rating fills; what lies between two stars shows as half. */
export function starFill(star: number, rating: number): 0 | 0.5 | 1 {
  if (rating >= star) {
    return 1;
  }
  return rating > star - 1 ? 0.5 : 0;
}
