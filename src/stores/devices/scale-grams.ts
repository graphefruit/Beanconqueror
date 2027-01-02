/** The grams on a scale with one decimal; 0 without a scale, or one that cannot be read. */
export function scaleGrams(
  scale: { getWeight(): number } | null | undefined,
): number {
  try {
    return Math.round((scale?.getWeight() ?? 0) * 10) / 10;
  } catch {
    return 0;
  }
}
