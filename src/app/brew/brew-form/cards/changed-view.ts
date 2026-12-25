import type { AppText } from '../../../../interfaces/i18n/appText';
import {
  sentenceOf,
  type Sentence,
} from '../../../../interfaces/i18n/sentence';
import type { SeenChange } from '../../../../stores/brews/changed-value-rules';
import type { ChosenKind } from '../../../../stores/brews/chosen-kind-rules';
import { countKey } from '../../../../stores/core/count-key';

/** The line that says what the last choice has changed. */
export interface ChangedView {
  /** "Preparation → V60: 4 new values". */
  readonly text: Sentence;
  /** The same in ever fewer words, for less room. */
  readonly shorter: readonly Sentence[];
}

const KINDS: Readonly<Record<Exclude<ChosenKind, 'beanGone'>, string>> = {
  bean: 'BREW_CHANGE.LINE_BEAN',
  method: 'BREW_CHANGE.LINE_METHOD',
  mill: 'BREW_CHANGE.LINE_GRINDER',
  burrs: 'BREW_CHANGE.LINE_BURRS',
  source: 'BREW_CHANGE.LINE_SOURCE',
};

const ARROW = { sign: '→' };

/** What was chosen, long and short: its name stands above the line as well. */
function chosenTexts(
  kind: ChosenKind,
  name: string,
  t: AppText,
): readonly Sentence[] {
  if (kind === 'beanGone') {
    return [
      t('BREW_CHANGE.LINE_WITHOUT', { name }),
      t('BREW_CHANGE.BEAN_GONE'),
    ];
  }
  const word = t(KINDS[kind]);
  const all = sentenceOf(t, 'BREW_CHANGE.LINE_TO', {
    kind: word,
    to: ARROW,
    name,
  });
  return kind === 'source' ? [all, word] : [all, name, word];
}

/** Another grinder stands on the plate, and what has gone with its field is no value any more. */
function movedText(
  { changed }: SeenChange,
  { t, language }: { readonly t: AppText; readonly language: string },
): string {
  const counted = (prefix: string, count: number) => {
    const { key, params } = countKey(`BREW_CHANGE.${prefix}`, count, language);
    return t(key, params);
  };
  const cleared = changed.filter(({ became }) => became === 'emptied');
  const news = changed.filter(
    ({ became }) => became === 'changed' || became === 'off',
  );
  return (
    [
      ...(news.length > 0 ? [counted('LINE_NEW', news.length)] : []),
      ...(cleared.length > 1
        ? [counted('LINE_CLEARED', cleared.length)]
        : cleared.map(({ label }) =>
            t('BREW_CHANGE.LINE_CLEARED_NAME', { name: t(label) }),
          )),
    ].join(' · ') || t('BREW_CHANGE.LINE_CHANGED')
  );
}

/** `name` is what was chosen, or the bean that was taken out. */
export function changedView(
  kind: ChosenKind,
  name: string,
  seen: SeenChange,
  words: { readonly t: AppText; readonly language: string },
): ChangedView {
  const { t } = words;
  const moved = movedText(seen, words);
  const [text, ...shorter] = chosenTexts(kind, name, t).map((what) =>
    sentenceOf(t, 'BREW_CHANGE.LINE', { what, moved }),
  );
  return { text, shorter };
}
