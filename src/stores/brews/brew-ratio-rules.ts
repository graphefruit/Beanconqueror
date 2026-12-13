import { parseAmount } from '../waters/water-card-rules';

/**
 * The brew ratio of the calculator: grams of water (or of the espresso) per
 * gram of ground coffee, from the fields as typed ("16,5" or "16.5").
 * Undefined while either weight is missing.
 */
export function brewRatio(
  groundCoffee: string,
  water: string,
): number | undefined {
  const coffee = parseAmount(groundCoffee);
  const liquid = parseAmount(water);
  return coffee > 0 && liquid > 0 ? liquid / coffee : undefined;
}
