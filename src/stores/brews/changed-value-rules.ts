import { partition } from 'lodash';

import type { Measured } from '../../brew-session/brew-session';
import { typedNumberText } from '../core/number-text';
import { grindScaleOf } from '../mills/grind-scale';
import type { StartStop } from '../preparations/stop-weight-rules';
import { fieldsWith, storedOne, type ChoiceSources } from './brew-choice-rules';
import type {
  DraftChange,
  DraftField,
  DraftValues,
  FieldChange,
  FoundValue,
} from './brew-draft';
import type { BrewEntry } from './brew-entry';
import { shownValues } from './brew-entry-rules';
import {
  equipmentNames,
  grinderOfGrind,
  type EquipmentSources,
} from './brew-equipment-rules';
import { boxLabel } from './brew-field-rules';
import { BREW_FIELDS, type BrewFieldKey } from './brew-fields';
import type { FieldView, FieldViewFacts, FieldWords } from './field-view';
import { fieldView } from './field-view-rules';

/**
 * What the last choice in a brew has changed in its form, as pure functions: each value that
 * reads otherwise since then, and each that somebody had entered and that stays. Before and now
 * go through the rule for the fields of the form, so nothing is told that nobody can see there,
 * and nothing is missing.
 */

/** What the fields of a brew show at one moment follows from this. */
export interface BrewMoment {
  readonly facts: FieldViewFacts;
  readonly words: FieldWords;
}

export interface MomentSources {
  readonly choice: Pick<
    ChoiceSources,
    'settings' | 'methods' | 'mills' | 'index'
  >;
  readonly equipment: EquipmentSources;
}

/** The same form with another entry of the brew in it, such as the one from before a choice. */
export function momentWith(
  entry: BrewEntry,
  measured: Measured,
  { facts, words }: BrewMoment,
  { choice, equipment }: MomentSources,
): BrewMoment {
  const { values } = entry.draft;
  const mill = storedOne(choice.mills, values.mill);
  return {
    facts: {
      ...facts,
      entry,
      shown: shownValues(entry, measured),
      fields: fieldsWith(values, choice),
      chosen: equipmentNames(values, entry.at, equipment),
      grindFor: grinderOfGrind(entry.draft, choice),
    },
    words: { ...words, grindScale: grindScaleOf(mill) },
  };
}

/** What a value reads as; '' for none. */
export type ReadAs = Pick<FieldView, 'text' | 'unit' | 'unitSaid'>;

/** A field, or the weight that the brew is stopped at, which is none. */
export type ChangedOf = DraftField | 'stop';

interface NamedValue {
  readonly of: ChangedOf;
  /** The key of its name. */
  readonly label: string;
  readonly now: ReadAs;
}

export interface ChangedValue extends NamedValue {
  readonly before: ReadAs;
  /**
   * 'dropped' where the brew does not have it any more, and 'off' for a weight that is there and
   * stops nothing.
   */
  readonly became: 'changed' | 'emptied' | 'dropped' | 'off';
}

/** Something that somebody has typed, or taken from a device: no choice takes that away. */
export interface KeptValue extends NamedValue {
  readonly by: 'own' | 'measured';
  /** That it is a grind size for another grinder. */
  readonly hint?: string;
  /** What the choice would have brought, only in the place of what somebody has typed. */
  readonly instead?: ReadAs;
}

export interface SeenChange {
  readonly changed: readonly ChangedValue[];
  readonly kept: readonly KeptValue[];
  /** Another grinder, or other burrs, came along with something else that was chosen. */
  readonly bringsMill: boolean;
  /** Something reads otherwise, or could: whoever has chosen is to see that at once. */
  readonly isNews: boolean;
}

/** The grams at which the brew is stopped, see `stopAt()`. */
export interface StopsOfChange {
  readonly before: number | undefined;
  /** As the choice has left them: with others now, somebody has set them since. */
  readonly after: number | undefined;
  readonly now: number | undefined;
  /** What the choice offers in the place of typed ones. */
  readonly instead?: {
    readonly grams: number;
    readonly from: StartStop['from'];
  };
}

export interface ChangeFacts {
  readonly before: BrewMoment;
  readonly now: BrewMoment;
  readonly stops: StopsOfChange;
  /**
   * Nothing was put into them or taken out, but what is there is stored no more, or only now, as
   * their fields have gone or come.
   */
  readonly comeOrGone: readonly DraftField[];
  /** The names of what is chosen in a brew with these values. */
  readonly namesOf: (values: DraftValues) => FieldViewFacts['chosen'];
}

const NOTHING: ReadAs = { text: '' };

/** What is chosen stands above the values that go with it. */
const CHOSEN: ReadonlySet<DraftField> = new Set<DraftField>([
  'bean_type',
  'method_of_preparation',
  'mill',
]);

/** The weight that stops the brew stands behind the rest of the recipe. */
const ORDER: readonly string[] = Object.keys(BREW_FIELDS).flatMap((key) =>
  key === 'brew_temperature' ? [key, 'stop'] : [key],
);

function inOrder<T extends NamedValue>(
  values: readonly (T | undefined)[],
): readonly T[] {
  return values
    .filter((value) => value !== undefined)
    .sort((one, other) => ORDER.indexOf(one.of) - ORDER.indexOf(other.of));
}

/** Undefined where the form has no such field. */
function viewIn(
  field: DraftField,
  { facts, words }: BrewMoment,
): FieldView | undefined {
  return facts.fields.includes(field)
    ? fieldView(field, facts, words)
    : undefined;
}

/** A grind size counts in what its grinder does, so another unit alone moves nothing. */
function isSame(field: BrewFieldKey, one: ReadAs, other: ReadAs): boolean {
  return (
    one.text === other.text &&
    (one.text === '' ||
      one.unit === other.unit ||
      BREW_FIELDS[field].kind === 'grind')
  );
}

function readAs({ text, unit, unitSaid }: ReadAs): ReadAs {
  return { text, unit, unitSaid };
}

function changedField(
  { field }: Pick<FieldChange, 'field'>,
  { before, now }: ChangeFacts,
): ChangedValue | undefined {
  const then = viewIn(field, before) ?? NOTHING;
  const view = viewIn(field, now);
  if (isSame(field, then, view ?? NOTHING)) {
    return undefined;
  }
  const isEmptied = view?.text === '';
  return {
    of: field,
    label: boxLabel(field),
    before: readAs(then),
    became: !view ? 'dropped' : isEmptied ? 'emptied' : 'changed',
    now: readAs(view ?? NOTHING),
  };
}

/** None that the change names itself: those were emptied. */
function comeOrGoneIn(
  { comeOrGone }: ChangeFacts,
  { fields, entered }: DraftChange,
): readonly Pick<FieldChange, 'field'>[] {
  return comeOrGone
    .filter(
      (field) =>
        !CHOSEN.has(field) &&
        !entered.includes(field) &&
        !fields.some((other) => other.field === field),
    )
    .map((field) => ({ field }));
}

function suggested(
  field: DraftField,
  { values: found }: FoundValue,
  { now: { facts, words }, namesOf }: ChangeFacts,
): ReadAs {
  const values = { ...facts.shown.values, ...found };
  const from = { ...facts.shown.from, [field]: 'prefilled' as const };
  return fieldView(
    field,
    {
      ...facts,
      shown: { values, from },
      chosen: namesOf(values),
      grindFor: undefined,
    },
    words,
  );
}

function keptField(
  { field, suggestion }: Pick<FieldChange, 'field' | 'suggestion'>,
  facts: ChangeFacts,
): KeptValue | undefined {
  const view = viewIn(field, facts.now);
  const other = suggestion && suggested(field, suggestion, facts);
  const isOffer = other !== undefined && !isSame(field, view ?? NOTHING, other);
  const hint = field === 'grind_size' ? view?.hint : undefined;
  if (!view || (other && !isOffer && !hint)) {
    return undefined;
  }
  const { origins } = facts.now.facts.entry.draft;
  return {
    of: field,
    label: boxLabel(field),
    by: origins[field]?.kind === 'measured' ? 'measured' : 'own',
    now: readAs(view),
    ...(hint && { hint }),
    ...(isOffer && { instead: readAs(other) }),
  };
}

/** One that somebody has typed for another grinder says so, also where nothing else is known. */
function keptGrind(facts: ChangeFacts): KeptValue | undefined {
  const { shown, grindFor } = facts.now.facts;
  return grindFor && shown.from.grind_size === 'own'
    ? keptField({ field: 'grind_size' }, facts)
    : undefined;
}

function stopView(grams: number, { t, language }: FieldWords): ReadAs {
  return grams > 0
    ? {
        text: typedNumberText(grams, language),
        unit: 'g',
        unitSaid: t('ROAST_UNIT_GRAMS'),
      }
    : NOTHING;
}

const STOP = {
  of: 'stop',
  label: 'PREPARATION_MACHINE_STOP_AT_WEIGHT',
} as const;

function changedStop({ stops, now }: ChangeFacts): ChangedValue | undefined {
  const { before = 0, now: grams } = stops;
  if (before === (grams ?? 0)) {
    return undefined;
  }
  const isOff = grams === 0 ? 'off' : 'changed';
  return {
    ...STOP,
    before: stopView(before, now.words),
    became: grams === undefined ? 'dropped' : isOff,
    now: stopView(grams ?? 0, now.words),
  };
}

function keptStop({ stops, now }: ChangeFacts): KeptValue | undefined {
  const { before, now: grams, instead } = stops;
  return instead && before === grams
    ? {
        ...STOP,
        by: 'own',
        now: stopView(grams, now.words),
        instead: stopView(instead.grams, now.words),
      }
    : undefined;
}

const CHOICE = {
  bean_type: 'bean',
  method_of_preparation: 'method_of_preparation',
  mill: 'mill',
} as const;

/** Not the first bean, method or grinder of a brew. */
function isInsteadOfAnother({ of, before }: DraftChange): boolean {
  return of === 'source' || before.values[CHOICE[of]] !== '';
}

/** Undefined where nothing was chosen, or for the first time and without a consequence. */
export function seenChange(facts: ChangeFacts): SeenChange | undefined {
  const { now, stops } = facts;
  const { change } = now.facts.entry.draft;
  if (!change) {
    return undefined;
  }
  // What a clock counts right now is none of what the choice has left there.
  const fields = change.fields.filter(
    ({ field }) => !CHOSEN.has(field) && !now.facts.ticking.has(field),
  );
  const [kept, moved] = partition(fields, ({ became }) => became === 'kept');
  const isStopSetSince = stops.now !== stops.after;
  const isGrindTold = fields.some(({ field }) => field === 'grind_size');
  const seen = {
    changed: inOrder([
      ...[...moved, ...comeOrGoneIn(facts, change)].map((field) =>
        changedField(field, facts),
      ),
      isStopSetSince ? undefined : changedStop(facts),
    ]),
    kept: inOrder([
      ...kept.map((field) => keptField(field, facts)),
      isGrindTold ? undefined : keptGrind(facts),
      isStopSetSince ? undefined : keptStop(facts),
    ]),
    bringsMill: change.fields.some(({ field }) => field === 'mill'),
  };
  const isNews =
    seen.changed.length > 0 ||
    seen.bringsMill ||
    seen.kept.some(({ instead }) => instead);
  return isNews || isInsteadOfAnother(change) ? { ...seen, isNews } : undefined;
}
