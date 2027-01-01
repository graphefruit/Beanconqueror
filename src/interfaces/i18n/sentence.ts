import type { AppText } from './appText';

/** A number as shown and its unit ('' for none), which stands smaller behind it. */
export interface ValueFigure {
  readonly number: string;
  readonly unit: string;
}

/**
 * Words, words that stand out, a number in the digits of values, or a sign such as an arrow, which
 * is only there to be seen.
 */
export type SentencePart =
  | string
  | ValueFigure
  | { readonly strong: string }
  | { readonly sign: string };

/**
 * A text to show. It comes in parts where a number or a name in it looks different from the
 * words around it. Nobody searches a text for its numbers: "P1" and "V60" hold none.
 */
export type Sentence = string | readonly SentencePart[];

/** Stands on both sides of the name of a part while the words around it are translated. */
const MARK = '\u0000';

/**
 * The translation of `key` with `parts` wherever a language has their names:
 * `sentenceOf(t, 'STOPS_AT', { weight: { number: '36', unit: 'g' } })`. A part can be a sentence
 * itself.
 */
export function sentenceOf(
  t: AppText,
  key: string,
  parts: Readonly<Record<string, SentencePart | Sentence>>,
): Sentence {
  const marked = Object.fromEntries(
    Object.keys(parts).map((name) => [name, `${MARK}${name}${MARK}`]),
  );
  return t(key, marked)
    .split(MARK)
    .flatMap((text, at) => (at % 2 === 0 ? text : parts[text]))
    .filter((part) => part !== '');
}

/** Sentences behind each other, which `app-sentence` parts by a dot. */
export function joinedSentence(sentences: readonly Sentence[]): Sentence {
  return sentences.flatMap((sentence, at) =>
    at === 0 ? sentence : [' · ', ...partsOf(sentence)],
  );
}

function partsOf(sentence: Sentence): readonly SentencePart[] {
  return typeof sentence === 'string' ? [sentence] : sentence;
}

function textOf(part: SentencePart): string {
  if (typeof part === 'string') {
    return part;
  }
  if ('sign' in part) {
    return '';
  }
  return 'strong' in part
    ? part.strong
    : [part.number, part.unit].filter((text) => text !== '').join(' ');
}

/** A sentence in plain words, e.g. for the name of a button; of a sign there is no word. */
export function sentenceText(sentence: Sentence): string {
  return partsOf(sentence).map(textOf).join('').replace(/ {2,}/g, ' ');
}
