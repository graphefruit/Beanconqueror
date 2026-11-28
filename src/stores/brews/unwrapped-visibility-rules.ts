/** The year whose recap the dashboard offers. */
export const UNWRAPPED_YEAR = 2026;

/** What decides whether the dashboard shows the Unwrapped button. */
export interface UnwrappedVisibility {
  /** The feature flag shows the button whatever the date and data. */
  forced: boolean;
  now: Date;
  /** Asked only inside the window, as it scans the stored beans. */
  hasDataInYear: (year: number) => boolean;
}

/**
 * The recap of a year is offered in its December and the January after, in
 * local time, and only when that year has beans.
 */
export function showUnwrapped({
  forced,
  now,
  hasDataInYear,
}: UnwrappedVisibility): boolean {
  if (forced) {
    return true;
  }
  const inWindow =
    (now.getFullYear() === UNWRAPPED_YEAR && now.getMonth() === 11) ||
    (now.getFullYear() === UNWRAPPED_YEAR + 1 && now.getMonth() === 0);
  return inWindow && hasDataInYear(UNWRAPPED_YEAR);
}
