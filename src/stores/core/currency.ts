import currencyToSymbolMap from 'currency-symbol-map/map';

/** The symbol of the `currency` chosen in the settings ('EUR'); its code if it has none. */
export function currencySymbol(currency: string): string {
  return (
    (currencyToSymbolMap as Record<string, string | undefined>)[currency] ??
    currency
  );
}
