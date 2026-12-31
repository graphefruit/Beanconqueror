import { AppText } from '../../interfaces/i18n/appText';
import { countKey } from './count-key';

/**
 * The name of a button to sort and filter with the number that stands on it:
 * "Sort and filter, sorted by A to Z, 2 filters set". Without a filter it is
 * `name` alone.
 */
export function filterSaid(
  name: string,
  filters: number,
  language: string,
  t: AppText,
): string {
  if (filters === 0) {
    return name;
  }
  const set = countKey('LIST_FILTER_SAY_SET', filters, language);
  return `${name}, ${t(set.key, set.params)}`;
}
