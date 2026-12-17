import { languageTag } from './number-text';

/**
 * "V60, Chemex and Kalita" in `language` ('de', 'pt_BR'); with commas where
 * the browser has no list format for it.
 */
export function listText(names: readonly string[], language: string): string {
  try {
    return new Intl.ListFormat(languageTag(language), {
      type: 'conjunction',
    }).format(names);
  } catch {
    return names.join(', ');
  }
}
