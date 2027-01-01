import type { AppText } from '../../interfaces/i18n/appText';
import { listText } from '../core/list-text';
import { typedNumberText } from '../core/number-text';
import { pluralKey } from '../core/plural-key';
import type { BeanPartWeight } from './brew-bean-form-rules';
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

const WEIGHTS: ReadonlySet<DraftField> = new Set<DraftField>([
  'grind_weight',
  'bean_weight_in',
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
  // A weight that one of several beans has none of is in the draft as 0.
  const isNoWeight =
    WEIGHTS.has(field) && !(facts.shown.values[field as BeanPartWeight] > 0);
  const { text, unit } = isNoWeight
    ? { text: '', unit: '' }
    : fieldView(field, facts, words);
  return {
    name: BY_NAME.has(field)
      ? name
      : [name, text, unit].filter(Boolean).join(' '),
    text,
  };
}

/** Undefined where nothing stops the brew by weight, and 0 where that is off. */
function stopIn({ stop, words: { t, language } }: ShownBrew): Entry {
  const name = t('PREPARATION_MACHINE_STOP_AT_WEIGHT');
  if (stop === undefined) {
    return { name, text: '' };
  }
  const text =
    stop > 0
      ? `${typedNumberText(stop, language)} g`
      : t('PREPARATION_MACHINE_STOP_OFF');
  return { name: `${name} ${text}`, text };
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
    // Beans are entered with each weight of one of several, which is named itself.
    .filter((of) => of !== 'bean_type')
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
