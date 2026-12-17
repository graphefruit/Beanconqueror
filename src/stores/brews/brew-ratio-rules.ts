import { parseAmount } from '../waters/water-card-rules';

/**
 * The brew ratio of the calculator: grams of water (or of the espresso) per
 * gram of ground coffee, from the fields as typed in `language` ("16,5" or
 * "16.5", German "1.000" is 1000). Undefined while either weight is missing.
 */
export function brewRatio(
  groundCoffee: string,
  water: string,
  language: string,
): number | undefined {
  const coffee = parseAmount(groundCoffee, language);
  const liquid = parseAmount(water, language);
  return coffee > 0 && liquid > 0 ? liquid / coffee : undefined;
}
