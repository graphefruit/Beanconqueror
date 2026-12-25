import type { BrewState } from '../../../../brew-session/brew-session';
import type { BrewEntry } from '../../../../stores/brews/brew-entry';
import type { BrewFieldKey } from '../../../../stores/brews/brew-fields';
import type { TypedField } from '../../../../stores/brews/field-text-rules';
import type {
  FieldView,
  FieldWords,
} from '../../../../stores/brews/field-view';
import type { BrewTarget } from '../../../../stores/brews/live-view-rules';
import { typedNumberText } from '../../../../stores/core/number-text';
import { ratioText } from '../../../../stores/core/value-text';
import type { ScaleAnswer } from '../value-takes';
import { isMissing } from './plate-number-rules';
import type { PlateNumber, RecipeView } from './recipe-view';

/** What the recipe on the plate follows from. */
export interface RecipeFacts {
  /** Those of the fields that the brew has. */
  readonly views: ReadonlyMap<BrewFieldKey, FieldView>;
  readonly phase: BrewState['phase'];
  /** Where a weight goes that is typed as the target, see targetOf(). */
  readonly target: BrewTarget['by'] | undefined;
  /** The grams that end the shot, 0 for none. */
  readonly stop: number;
  /** The last choice has brought them along. */
  readonly isStopFresh?: boolean;
  /** Somebody weighs the brew, so the bar gets filled. */
  readonly isWeighed: boolean;
  /** To the last tap on the sign of the scale at one of the numbers. */
  readonly scaleAnswer?: ScaleAnswer;
  /** Nobody has brewed anything yet, so nothing says what to begin with. */
  readonly isFirstBrew: boolean;
  /** Somebody types into a field of the form. */
  readonly isTyping?: boolean;
  readonly words: Pick<FieldWords, 't' | 'language'>;
}

const SHORT: Readonly<Partial<Record<TypedField, string>>> = {
  brew_quantity: 'BREW_PLATE.WATER',
  brew_temperature: 'BREW_PLATE.TEMPERATURE',
};
/** Those that ValueTakes takes: a sign that does nothing is none. */
const FROM_SCALE: Readonly<Partial<Record<TypedField, string>>> = {
  grind_weight: 'A11Y.SET_GRIND_DOSE_FROM_SCALE',
  brew_quantity: 'A11Y.SET_BREW_WATER_QUANTITY_FROM_SCALE',
};

const NO_ANSWER: Omit<ScaleAnswer, 'field'> = {};

function plateNumber(
  field: TypedField,
  { views, scaleAnswer }: RecipeFacts,
): PlateNumber | undefined {
  const view = views.get(field);
  if (!view) {
    return undefined;
  }
  const { label, text, number, unit, unitSaid, state, fresh, tools } = view;
  const inWords = view.keyboard === 'text';
  const short = SHORT[field];
  const fromScale = tools.includes('scale') ? FROM_SCALE[field] : undefined;
  const { shows, taken } =
    scaleAnswer?.field === field ? scaleAnswer : NO_ANSWER;
  return {
    field,
    label,
    text,
    ...(text !== '' && { number }),
    unit,
    unitSaid,
    state,
    fresh,
    ...(inWords && { inWords }),
    ...(short && { short }),
    ...(fromScale && { fromScale }),
    ...(shows && { scaleShows: shows }),
    ...(taken && { taken }),
  };
}

/** The weight at which the app ends the shot: that of the machine, or the one of the webhook. */
function stopNumber({
  stop,
  isStopFresh = false,
  words: { t, language },
}: RecipeFacts): PlateNumber {
  return {
    label: 'PREPARATION_MACHINE_STOP_AT_WEIGHT',
    short: 'BREW_PLATE.STOP',
    text: stop > 0 ? typedNumberText(stop, language) : '',
    ...(stop > 0 && { number: stop }),
    unit: 'g',
    unitSaid: t('ROAST_UNIT_GRAMS'),
    state: 'open',
    fresh: isStopFresh,
  };
}

function targetNumber(facts: RecipeFacts): PlateNumber | undefined {
  const { views, phase, target } = facts;
  const hasWater = views.has('brew_quantity');
  if (phase === 'done') {
    return plateNumber(
      hasWater ? 'brew_quantity' : 'brew_beverage_quantity',
      facts,
    );
  }
  switch (target) {
    case undefined:
      return undefined;
    case 'water':
      return plateNumber('brew_quantity', facts);
    default:
      return stopNumber(facts);
  }
}

/** Of the way there "1 : 2"; a ratio that was measured has its zeros, "1 : 2.00". */
function ratioOf(
  { phase, words }: RecipeFacts,
  dose: PlateNumber | undefined,
  target: PlateNumber | undefined,
): RecipeView['ratio'] {
  if (!dose || !target) {
    return undefined;
  }
  const isWanted = phase !== 'done';
  const decimals = target.number < 10 * dose.number ? 2 : 1;
  const ratio = ratioText(
    dose.number,
    target.number,
    words.language,
    words.t,
    isWanted ? { max: decimals } : undefined,
  );
  return ratio && { shown: ratio.shown, spoken: ratio.spoken };
}

/**
 * Whether the row asks for grind size, dose and target side by side: at the first brew of all until
 * it has them. Its boxes stay as long as somebody goes on typing, `wasAsked` for them.
 */
export function asksForAll(facts: RecipeFacts, wasAsked = false): boolean {
  const { phase, isFirstBrew, isTyping = false } = facts;
  const asked = [
    plateNumber('grind_size', facts),
    plateNumber('grind_weight', facts),
    targetNumber(facts),
  ];
  const isAnyMissing = asked.some((number) => number && isMissing(number));
  return (
    isFirstBrew &&
    phase === 'before' &&
    (isAnyMissing || (wasAsked && isTyping))
  );
}

/**
 * Before the shot what is wanted of it, afterwards what has come of it.
 *
 * @param isAsked see `asksForAll()`
 */
export function recipeView(facts: RecipeFacts, isAsked = false): RecipeView {
  const { phase, isWeighed } = facts;
  const isOver = phase === 'done';
  const dose = plateNumber('grind_weight', facts);
  const target = targetNumber(facts);
  const beside = plateNumber(isOver ? 'brew_time' : 'brew_temperature', facts);
  const grind = isAsked ? plateNumber('grind_size', facts) : undefined;
  const ratio = ratioOf(facts, dose, target);
  return {
    ...(dose && { dose }),
    ...(target && { target }),
    ...(beside && !grind && { beside }),
    ...(ratio && { ratio }),
    way: isWeighed ? 'bar' : 'arrow',
    ...(isOver && { share: 1 }),
    ...(grind && { grind }),
  };
}

/** The last choice has brought another weight to stop at, and nobody has typed one since. */
export function isStopFresh(
  entry: BrewEntry,
  stopOf: (entry: BrewEntry) => number,
): boolean {
  const { changed } = entry;
  const stop = stopOf(entry);
  return (
    changed !== undefined &&
    stop > 0 &&
    stop === stopOf(changed.after) &&
    stop !== stopOf(changed.before)
  );
}
