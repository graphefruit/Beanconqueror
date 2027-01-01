import type { AppText } from '../../interfaces/i18n/appText';
import { sentenceOf, type Sentence } from '../../interfaces/i18n/sentence';
import { numberText } from './number-text';

/**
 * The translation of `key` with `counts` as numbers of the language, in the digits of values:
 * "120 of 2,480 files".
 */
export function countsSentence(
  t: AppText,
  language: string,
  key: string,
  counts: Readonly<Record<string, number>>,
): Sentence {
  return sentenceOf(
    t,
    key,
    Object.fromEntries(
      Object.entries(counts).map(([name, count]) => [
        name,
        { number: numberText(count, language, { max: 0 }), unit: '' },
      ]),
    ),
  );
}
