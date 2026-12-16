/**
 * Seconds as a clock in whole seconds, "0:42" or "62:05"; with `hours`, from
 * an hour on "1:02:03". Below zero and no number count as 0.
 */
export function clockText(seconds: number, { hours = false } = {}): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = hours ? Math.floor(total / 3600) : 0;
  const minutes = Math.floor((total - h * 3600) / 60);
  const secs = String(total % 60).padStart(2, '0');
  return h > 0
    ? `${h}:${String(minutes).padStart(2, '0')}:${secs}`
    : `${minutes}:${secs}`;
}
