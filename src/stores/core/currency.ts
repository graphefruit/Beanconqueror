import currencyToSymbolMap from 'currency-symbol-map/map';

/** The symbol of the `currency` chosen in the settings ('EUR'); its code if it has none. */
export function currencySymbol(currency: string): string {
  return (
    (currencyToSymbolMap as Record<string, string | undefined>)[currency] ??
    currency
  );
}

/**
 * The decimals of an amount in `currency` as its country writes them: 2 for
 * 'EUR', 0 for 'JPY'; 2 for a code nobody knows or settings without one.
 */
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency,
      }).resolvedOptions().minimumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}
