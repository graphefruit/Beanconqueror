/**
 * `value` to `digits` decimals. A text counts as the number it starts with,
 * and what holds no number as 0: a device may leave a value out.
 */
export function roundedNumber(value: unknown, digits: number): number {
  const number = parseFloat(value as string);
  return Number.isNaN(number) ? 0 : +number.toFixed(digits);
}
