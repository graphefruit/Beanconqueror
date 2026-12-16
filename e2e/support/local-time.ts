/**
 * A point in time as the app shows it with `date_format` 'DD.MM.YYYY', in the test's time zone.
 * playwright.config.ts gives the browser and the test process the same zone, so the expected
 * text follows the zone of the CI job (Berlin or UTC).
 */
export function localDateTime(at: string | number | Date): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${two(date.getDate())}.${two(date.getMonth() + 1)}.${date.getFullYear()} ` +
    `${two(date.getHours())}:${two(date.getMinutes())}`
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * A day of this year with its weekday and the time, as the brew details show it in English
 * ("Sun, Mar 1 09:00"), in the test's time zone.
 */
export function localDayWithWeekday(at: string | number | Date): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()} ` +
    `${two(date.getHours())}:${two(date.getMinutes())}`
  );
}
