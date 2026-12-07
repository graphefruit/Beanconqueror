import { TranslatedText } from '../delete-rules';

/** `prefix_ONE` or `prefix_OTHER` with the count, for texts with a number. */
export function countKey(prefix: string, count: number): TranslatedText {
  return {
    key: `${prefix}_${count === 1 ? 'ONE' : 'OTHER'}`,
    params: { count },
  };
}
