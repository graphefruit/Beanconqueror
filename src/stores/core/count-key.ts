import { TranslatedText } from '../delete-rules';
import { pluralKey } from './plural-key';

/** The plural form of `prefix` for `count` in `language`, with the count. */
export function countKey(
  prefix: string,
  count: number,
  language: string,
): TranslatedText {
  return { key: pluralKey(prefix, count, language), params: { count } };
}
