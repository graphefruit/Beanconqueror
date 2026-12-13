/**
 * The plural form of a counted text, by the CLDR rules of the app language.
 * Each counted text is a group of keys ending in _ONE, _TWO, _FEW, _MANY and
 * _OTHER, so Lokalise shows a translator every form a language may need.
 * Forms a language leaves empty are filled with its own _OTHER text when
 * loaded (`withPluralForms`).
 */

import { languageTag } from './number-text';

const rules = new Map<string, Intl.PluralRules>();

function rulesOf(language: string): Intl.PluralRules {
  let found = rules.get(language);
  if (!found) {
    try {
      found = new Intl.PluralRules(languageTag(language));
    } catch {
      // No language set yet, or one the browser does not know.
      found = new Intl.PluralRules('en');
    }
    rules.set(language, found);
  }
  return found;
}

/** `${prefix}_${form}` for `count` in `language` ('de', 'zh_TW'). */
export function pluralKey(
  prefix: string,
  count: number,
  language: string,
): string {
  const category = rulesOf(language).select(count);
  // No group has a text of its own for Arabic zero: it is said as the plural.
  return `${prefix}_${(category === 'zero' ? 'other' : category).toUpperCase()}`;
}
