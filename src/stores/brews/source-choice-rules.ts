import { orderBy } from 'lodash';

import {
  joinedSentence,
  type Sentence,
  type ValueFigure,
} from '../../interfaces/i18n/sentence';
import type { IGrindScale } from '../../interfaces/mill/iMill';
import { isStoredObject } from '../core/stored-entry-fields';
import type { DraftField } from './brew-draft';
import { valuesOfBrew } from './brew-draft-rules';
import {
  filledFrom,
  whenTitle,
  type SourceWords,
} from './brew-entry-source-rules';
import { beanAsGroup, brewRef } from './brew-prefill-index';
import type { BrewMoment } from './changed-value-rules';
import type { FieldView } from './field-view';
import { fieldView } from './field-view-rules';

/** The earlier brews that the values of a brew can come from, as a pure function. */

export interface SourceChoice {
  readonly uuid: string;
  readonly brew: object;
  /** "Today, 07:42". */
  readonly name: string;
  /** "18 → 36.4 g · 0:28 · Grind size 14.5", with its bean where that is another one. */
  readonly facts: Sentence;
  /** The same in whole words. */
  readonly said: string;
}

export interface SourceChoiceSources {
  /** The stored ones with the method of the brew. */
  readonly brews: readonly unknown[];
  /** What its form shows now. */
  readonly now: BrewMoment;
  readonly scaleOf: (mill: string) => IGrindScale;
  readonly beanName: (uuid: string) => string | undefined;
  readonly words: SourceWords;
}

/** Older ones say little about beans that change with every week. */
const MOST = 10;

/** What a brew has stored, as the form would show it. */
function reader(
  brew: object,
  { now, scaleOf }: SourceChoiceSources,
): (field: DraftField) => FieldView | undefined {
  const values = valuesOfBrew(brew);
  const facts = { ...now.facts, grindFor: undefined };
  const words = { ...now.words, grindScale: scaleOf(values.mill) };
  return (field) => {
    const from = { ...facts.shown.from, [field]: 'prefilled' as const };
    const view = fieldView(field, { ...facts, shown: { values, from } }, words);
    return view.text === '' ? undefined : view;
  };
}

const ARROW = { sign: '→' };

function figureOf({ text, unit = '' }: FieldView): ValueFigure {
  return { number: text, unit };
}

/** "18 → 36.4 g", or the one of the two that is there. */
function recipeOf(
  dose: FieldView | undefined,
  amount: FieldView | undefined,
): Sentence | undefined {
  if (!dose || !amount) {
    const one = dose ?? amount;
    return one && [figureOf(one)];
  }
  const isUnitTwice = dose.unit === amount.unit;
  return [
    { number: dose.text, unit: isUnitTwice ? '' : dose.unit },
    ' ',
    ARROW,
    ' ',
    figureOf(amount),
  ];
}

function choiceOf(
  brew: object,
  uuid: string,
  at: number,
  sources: SourceChoiceSources,
): SourceChoice {
  const { now, beanName, words } = sources;
  const { t } = words;
  const read = reader(brew, sources);
  const amount = now.facts.fields.includes('brew_quantity')
    ? (read('brew_quantity') ?? read('brew_beverage_quantity'))
    : read('brew_beverage_quantity');
  const [dose, time, grind] = (
    ['grind_weight', 'brew_time', 'grind_size'] as const
  ).map(read);
  const bean = beanAsGroup(brew as Record<string, unknown>);
  const isOtherBean = bean !== now.facts.entry.draft.values.bean;
  const other = isOtherBean ? beanName(bean) : undefined;
  const recipe = recipeOf(dose, amount);
  const facts: Sentence[] = [
    ...(other ? [other] : []),
    ...(recipe ? [recipe] : []),
    ...(time ? [[figureOf(time)]] : []),
    ...(grind ? [[t(grind.label), ' ', figureOf(grind)]] : []),
  ];
  const said = [dose, amount, time, grind]
    .filter((view) => view !== undefined)
    .map(({ label, text, unit, unitSaid = unit }) =>
      [t(label), text, unitSaid].filter((word) => !!word).join(' '),
    );
  return {
    uuid,
    brew,
    name: whenTitle(at, words),
    facts: joinedSentence(facts),
    said: [...(other ? [other] : []), ...said].join(', '),
  };
}

/**
 * The newest ones with the bean of the brew, and the one that its values come from now, whatever
 * bean and age that has.
 */
export function sourceChoices(sources: SourceChoiceSources): SourceChoice[] {
  const { draft } = sources.now.facts.entry;
  const current = filledFrom(draft)?.brew;
  const found = orderBy(
    sources.brews.filter(isStoredObject).map((brew) => {
      const { brew: uuid, at } = brewRef(brew);
      return { brew, uuid, at };
    }),
    ({ at }) => at,
    'desc',
  );
  const ofBean = found.filter(
    ({ brew }) => beanAsGroup(brew) === draft.values.bean,
  );
  const newest = new Set(ofBean.slice(0, MOST).map(({ uuid }) => uuid));
  return found
    .filter(({ uuid }) => newest.has(uuid) || uuid === current)
    .map(({ brew, uuid, at }) => choiceOf(brew, uuid, at, sources));
}
