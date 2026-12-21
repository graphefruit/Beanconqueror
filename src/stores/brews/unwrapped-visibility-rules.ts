/** What decides whether Home offers the recap of a year. */
export interface UnwrappedVisibility {
  /** The feature flag offers it whatever the date and data. */
  forced: boolean;
  now: Date;
  /** The year whose recap was opened or hidden on Home. */
  hiddenYear?: number;
  /** Asked only inside the window, as it scans the stored beans. */
  hasDataInYear: (year: number) => boolean;
}

/**
 * The year whose recap Home offers: a year in its December and the January
 * after, in local time, only when that year has beans and its recap was
 * neither opened nor hidden on Home; otherwise none. Forced, the year of the
 * window or else the current one, unless that one was opened or hidden.
 */
export function unwrappedYear({
  forced,
  now,
  hiddenYear,
  hasDataInYear,
}: UnwrappedVisibility): number | undefined {
  const month = now.getMonth();
  let year: number | undefined;
  if (month === 11) {
    year = now.getFullYear();
  } else if (month === 0) {
    year = now.getFullYear() - 1;
  }
  if (forced) {
    const shown = year ?? now.getFullYear();
    return shown === hiddenYear ? undefined : shown;
  }
  return year !== undefined && year !== hiddenYear && hasDataInYear(year)
    ? year
    : undefined;
}
