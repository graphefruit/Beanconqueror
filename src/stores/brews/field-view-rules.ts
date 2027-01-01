import { storedNumber } from '../../classes/storedFields';
import { brewQuantityUnit } from '../../enums/brews/brewQuantityTypes';
import type { AppText } from '../../interfaces/i18n/appText';
import type { IGrindScale } from '../../interfaces/mill/iMill';
import { typedNumberText } from '../core/number-text';
import { ratioShown } from '../core/ratio-text';
import { roundedNumber } from '../core/rounded-number';
import { amountText, coffeeBrewTimeShown } from '../core/value-text';
import { parseGrind } from '../mills/grind-scale';
import type { BeanPartWeight } from './brew-bean-form-rules';
import { isEmpty } from './brew-draft-rules';
import { shownValues, type ShownValues } from './brew-entry-rules';
import { boxLabel } from './brew-field-rules';
import {
  BREW_FIELDS,
  type BrewFieldKey,
  type ComputedFieldKey,
  type FieldOfKind,
} from './brew-fields';
import {
  fieldKeyboard,
  fieldNumber,
  fieldText,
  isTypedField,
  timeIn,
  type TypedField,
} from './field-text-rules';
import {
  fieldState,
  fieldTools,
  isMeasuredNow,
  isWeighed,
  weigherOfBeverage,
} from './field-use-rules';
import type {
  ChosenField,
  FieldView,
  FieldViewFacts,
  FieldWords,
} from './field-view';
import { gramsText } from './live-view-rules';

/**
 * A field of a brew as its form shows it, as a pure function: what stands in it, in which
 * unit, where it comes from and what there is to say of it.
 */

type FieldValue = Pick<FieldView, 'text' | 'number' | 'from'>;

function typedValue(
  field: TypedField,
  facts: FieldViewFacts,
  words: FieldWords,
): FieldValue {
  // In the shot the water is what somebody wants to pour, not what was poured by now.
  const isTarget = field === 'brew_quantity' && facts.state.phase === 'running';
  const shown = isTarget ? shownValues(facts.entry, {}) : facts.shown;
  const from = shown.from[field];
  const number = fieldNumber(field, shown);
  if (field === 'rating' && number < 0) {
    return { text: words.t('VALUE_NOT_RATED'), number, from };
  }
  // What was set for another grinder stands there as that one counts.
  const { grindFor } = facts;
  const writing = grindFor ? { ...words, grindScale: grindFor.scale } : words;
  // The scale leaves its digits as they were in the live view.
  const text = isWeighed(field, facts)
    ? gramsText(number, words.language)
    : fieldText(field, shown, writing);
  return { text, number, from };
}

export function isComputed(key: BrewFieldKey): key is ComputedFieldKey {
  return BREW_FIELDS[key].kind === 'computed';
}

/** What a value follows from that is worked out of others. */
interface ComputedFacts extends Pick<
  FieldViewFacts,
  'fields' | 'state' | 'workedOut'
> {
  readonly shown: Pick<ShownValues, 'values'>;
}

type ComputedWords = Pick<FieldWords, 'language' | 'msDigits'>;

/** To the water, or to what comes out where the brew is not asked for any. */
function ratioText(
  { shown: { values }, fields }: ComputedFacts,
  language: string,
): string | undefined {
  const amount = fields.includes('brew_quantity')
    ? values.brew_quantity
    : values.brew_beverage_quantity;
  return ratioShown(
    storedNumber(values.grind_weight),
    storedNumber(amount),
    language,
  );
}

/** From the first drip to the end of the brew, once there are both. */
function extractionTimeText(
  { shown: { values } }: ComputedFacts,
  { msDigits, language }: ComputedWords,
): string | undefined {
  const end = timeIn('brew_time', values);
  const drip = timeIn('coffee_first_drip_time', values);
  const hasBoth = [end, drip].every(
    ({ seconds, milliseconds }) => seconds + milliseconds > 0,
  );
  return hasBoth
    ? coffeeBrewTimeShown(
        {
          brew_time: end.seconds,
          brew_time_milliseconds: end.milliseconds,
          coffee_first_drip_time: drip.seconds,
          coffee_first_drip_time_milliseconds: drip.milliseconds,
        },
        msDigits,
        language,
      )
    : undefined;
}

/** What is worked out of a brew, as its form writes it; undefined while something is missing. */
export function computedText(
  key: ComputedFieldKey,
  facts: ComputedFacts,
  words: ComputedWords,
): string | undefined {
  if (facts.state.phase === 'running') {
    // There is no result yet, and what it follows from changes all the time.
    return undefined;
  }
  switch (key) {
    case 'brew_ratio':
      return ratioText(facts, words.language);
    case 'calculated_coffee_brew_time':
      return extractionTimeText(facts, words);
    default: {
      const number = facts.workedOut[key];
      const { decimals } = BREW_FIELDS[key];
      return Number.isFinite(number) && number > 0
        ? typedNumberText(roundedNumber(number, decimals), words.language)
        : undefined;
    }
  }
}

function chosenValue(
  key: ChosenField,
  { chosen, shown, entry }: FieldViewFacts,
  t: AppText,
): FieldValue {
  if (key === 'set_custom_brew_time') {
    const from = entry.at === undefined ? 'prefilled' : 'own';
    return { text: chosen[key] ?? '', from };
  }
  const name = chosen[key] ?? t('BREW_FIELD.DELETED');
  return {
    text: isEmpty(key, shown.values) ? '' : name,
    from: shown.from[key],
  };
}

function valueOf(
  key: BrewFieldKey,
  facts: FieldViewFacts,
  words: FieldWords,
): FieldValue {
  if (isTypedField(key)) {
    return typedValue(key, facts, words);
  }
  if (isComputed(key)) {
    return { text: computedText(key, facts, words) ?? '', from: 'computed' };
  }
  if (key === 'attachments') {
    const { length } = facts.entry.photos.attachments;
    return { text: length > 0 ? String(length) : '', from: 'own' };
  }
  return chosenValue(key, facts, words.t);
}

/** A word in the place of a number that would never stand still. */
function valueWhileMeasured(
  key: BrewFieldKey,
  { state, sources }: FieldViewFacts,
  t: AppText,
): FieldValue {
  const word = (text: string): FieldValue => ({ text, from: 'measured' });
  if (key === 'brew_beverage_quantity') {
    const weigher = weigherOfBeverage(sources);
    if (sources.away.includes(weigher)) {
      // A machine that is gone leaves a dash, as on the plate.
      return word(weigher === 'scale' ? t('BREW_FIELD.SCALE_GONE') : '');
    }
    if (state.phase === 'running' && state.weightIgnored) {
      return word(t('LIVE.IGNORED'));
    }
  }
  return word(t('BREW_FIELD.RUNS'));
}

type Unit = Pick<FieldView, 'unit' | 'unitSaid'>;

const UNITS_SAID: Readonly<Record<string, string>> = {
  g: 'ROAST_UNIT_GRAMS',
  ml: 'BREW_FIELD.MILLILITRES_SAID',
  '°C': 'ROAST_UNIT_DEGREES',
  '%': 'ROAST_UNIT_PERCENT',
  'g/l': 'BREW_FIELD.GRAMS_PER_LITRE_SAID',
};

const GRIND_UNITS: Readonly<Partial<Record<IGrindScale['kind'], string>>> = {
  clicks: 'BREW_FIELD.CLICKS',
  micron: 'MILL_SCALE_KIND_MICRON',
};

/** The unit of an amount as a screen reader says it, "grams" for g. */
export function saidUnit(unit: string, t: AppText): string {
  return t(UNITS_SAID[unit]);
}

/** What a grinder counts in, "clicks"; undefined for a grind size that is no setting of it. */
export function grindUnitOf(
  grind: string,
  { t, grindScale }: Pick<FieldWords, 't' | 'grindScale'>,
): string | undefined {
  const unit = GRIND_UNITS[grindScale.kind];
  const isSetting = grind === '' || parseGrind(grind, grindScale) !== undefined;
  return unit && isSetting ? t(unit) : undefined;
}

/** Only a setting of the grinder of the brew is counted in what that counts. */
function grindUnit(
  { shown: { values }, grindFor }: FieldViewFacts,
  words: FieldWords,
): Unit {
  const unit = grindFor ? undefined : grindUnitOf(values.grind_size, words);
  return unit ? { unit } : {};
}

function unitOf(
  key: BrewFieldKey,
  facts: FieldViewFacts,
  words: FieldWords,
): Unit {
  const { kind, unit } = BREW_FIELDS[key];
  if (kind === 'grind') {
    return grindUnit(facts, words);
  }
  if (unit === 'MILL_SPEED_UNIT') {
    return { unit: words.t(unit), unitSaid: words.t('MILL_SPEED_UNIT_SAY') };
  }
  const { values } = facts.shown;
  const symbol =
    kind === 'amount'
      ? brewQuantityUnit(values[`${key as FieldOfKind<'amount'>}_type`])
      : unit;
  return symbol ? { unit: symbol, unitSaid: saidUnit(symbol, words.t) } : {};
}

function noteOf(
  key: BrewFieldKey,
  facts: FieldViewFacts,
  { t, language }: FieldWords,
): string | undefined {
  const { nothingToChoose, vesselWeight } = facts;
  if (nothingToChoose.has(key)) {
    return t('BREW_FIELD.NOTHING_TO_CHOOSE');
  }
  if (fieldState(key, facts) === 'locked') {
    return t('BREW_FIELD.LOCKED');
  }
  return key === 'vessel' && vesselWeight > 0
    ? t('BREW_FIELD.VESSEL_TAKEN_OFF', {
        grams: amountText(vesselWeight, 'g', language, 1),
      })
    : undefined;
}

function hintOf(
  key: BrewFieldKey,
  { text, from }: FieldValue,
  { beans, grindFor }: FieldViewFacts,
  t: AppText,
): string | undefined {
  if (key === 'grind_weight') {
    // Of several beans it stands at the one that lacks it.
    return beans.length === 1 ? beans[0].tooMuch : undefined;
  }
  return key === 'grind_size' && grindFor && text !== ''
    ? otherGrinderText(grindFor.name, from === 'own', t)
    : undefined;
}

/** Nobody knows the name of a grinder that was deleted. */
function otherGrinderText(
  mill: string | undefined,
  isOwn: boolean,
  t: AppText,
): string {
  if (!mill) {
    return t(
      isOwn
        ? 'BREW_FIELD.OWN_GRIND_FOR_ANOTHER'
        : 'BREW_FIELD.GRIND_FOR_ANOTHER',
    );
  }
  return t(isOwn ? 'BREW_FIELD.OWN_GRIND_FOR' : 'BREW_FIELD.GRIND_FOR', {
    mill,
  });
}

export function fieldView(
  key: BrewFieldKey,
  facts: FieldViewFacts,
  words: FieldWords,
): FieldView {
  const isMeasured = isMeasuredNow(key, facts);
  const value = isMeasured
    ? valueWhileMeasured(key, facts, words.t)
    : valueOf(key, facts, words);
  const { text, from } = value;
  return {
    key,
    label: boxLabel(key),
    ...value,
    ...(!isMeasured && unitOf(key, facts, words)),
    note: noteOf(key, facts, words),
    hint: hintOf(key, value, facts, words.t),
    from: text === '' && from !== 'computed' ? 'empty' : from,
    state: fieldState(key, facts),
    ...(isTypedField(key) && { keyboard: fieldKeyboard(key, words) }),
    fresh:
      !facts.isUntold &&
      (facts.entry.draft.change?.fields ?? []).some(
        ({ field, became }) => field === key && became === 'changed',
      ),
    tools: fieldTools(key, text, facts),
  };
}

/** The dose, or the weight before grinding, of one of several beans. */
export function beanWeightView(
  key: BeanPartWeight,
  bean: number,
  facts: FieldViewFacts,
  words: FieldWords,
): FieldView {
  const { values, from } = facts.shown;
  const grams = values.bean_parts[bean][key];
  // Nobody knows who has entered the 0 of a single one.
  const isNone = storedNumber(grams) === 0;
  // As if the brew had this bean alone.
  const alone: FieldViewFacts = {
    ...facts,
    shown: {
      values: { ...values, [key]: grams, bean_parts: undefined },
      from: { ...from, ...(isNone && { [key]: 'empty' }) },
    },
    beans: [facts.beans[bean] ?? {}],
  };
  return fieldView(key, alone, words);
}
