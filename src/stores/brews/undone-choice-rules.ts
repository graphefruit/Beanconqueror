import type { AppText } from '../../interfaces/i18n/appText';
import { listText } from '../core/list-text';
import { typedNumberText } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import type { DraftField } from './brew-draft';
import { boxLabel } from './brew-field-rules';
import type { BrewMoment } from './changed-value-rules';
import { fieldView } from './field-view-rules';

/**
 * What an undo of the last choice in a brew leaves of what was entered since, as a pure function:
 * most of it stays, but a grind size goes with its grinder, and a field with its method.
 */

/** What the form shows of a brew, and the weight that it is stopped at. */
export interface ShownBrew extends BrewMoment {
  readonly stop: number | undefined;
}

/** Their values would say nothing in a message. */
const BY_NAME: ReadonlySet<DraftField> = new Set<DraftField>([
  'note',
  'rating',
]);

interface Entry {
  readonly name: string;
  /** '' where nothing stands there. */
  readonly text: string;
}

function entryIn(field: DraftField, { facts, words }: ShownBrew): Entry {
  const name = words.t(boxLabel(field));
  if (!facts.fields.includes(field)) {
    return { name, text: '' };
  }
  const { text, unit } = fieldView(field, facts, words);
  return {
    name: BY_NAME.has(field)
      ? name
      : [name, text, unit].filter(Boolean).join(' '),
    text,
  };
}

function stopIn({ stop = 0, words: { t, language } }: ShownBrew): Entry {
  const text = stop > 0 ? typedNumberText(stop, language) : '';
  const name = t('PREPARATION_MACHINE_STOP_AT_WEIGHT');
  return { name: `${name} ${text} g`, text };
}

/** In whole sentences: "Change undone. Dose 16.5 g stays. Grind size 26 is removed." */
export interface UndoneChoice {
  readonly text: string;
  /** It says more than that it was done, which anybody sees. */
  readonly isNews: boolean;
}

export function undoneChoice(
  /** What was entered since the choice; 'stop' for the weight that stops the brew. */
  since: readonly (DraftField | 'stop')[],
  before: ShownBrew,
  after: ShownBrew,
): UndoneChoice {
  const { t, language } = before.words;
  const read = (of: DraftField | 'stop', brew: ShownBrew) =>
    of === 'stop' ? stopIn(brew) : entryIn(of, brew);
  const entries = since
    .map((of) => ({ was: read(of, before), is: read(of, after) }))
    .filter(({ was }) => was.text !== '');
  const [stays, goes] = [true, false].map((isLeft) =>
    entries
      .filter(({ was, is }) => (was.text === is.text) === isLeft)
      .map(({ was }) => was.name),
  );
  return {
    text: [
      t('BREW_CHANGE.UNDONE'),
      ...namesText('BREW_CHANGE.UNDONE_STAYS', stays, t, language),
      ...namesText('BREW_CHANGE.UNDONE_GOES', goes, t, language),
    ].join(' '),
    isNews: entries.length > 0,
  };
}

function namesText(
  prefix: string,
  names: readonly string[],
  t: AppText,
  language: string,
): string[] {
  const key = pluralKey(prefix, names.length, language);
  return names.length > 0 ? [t(key, { names: listText(names, language) })] : [];
}
