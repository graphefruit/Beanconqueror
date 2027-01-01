import { isEqual, omit, pick } from 'lodash';

import { storedFields, storedNumber } from '../../classes/storedFields';
import type { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import type { IBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import type { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { jsonCopy } from '../core/read-only';
import { hasAdjustableFeed } from '../mills/mill-rules';
import { formBeansOfParts } from './brew-bean-form-rules';
import { beansFromPreviousBrew, hasBeanParts } from './brew-bean-rules';
import {
  BrewDraft,
  BrewSource,
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  FoundValue,
  Origin,
} from './brew-draft';
import {
  fittingGrind,
  followingGrind,
  MillSources,
  onOtherBurrs,
  takenMill,
} from './brew-draft-mill-rules';
import {
  beanAsGroup,
  brewRef,
  GrindField,
  PrefillIndex,
} from './brew-prefill-index';
import { managedBrewParameters, takenFromBrew } from './brew-visibility-rules';
import { BrewRule, FoundBrew, newestWith } from './prefill-rules';
import { waterPrefilled } from './target-rules';

/**
 * How a brew starts from an earlier one and what is emptied when it is saved,
 * as pure functions: one rule for the last brew, for "Repeat" and for a repeat
 * without the form. What it asks of the stored entries comes in as a lookup.
 */

/** The switches of the settings, or a preparation's own. */
export interface PrefillSwitches {
  readonly manage_parameters: Readonly<Partial<IManageBrewParameter>>;
  readonly default_last_coffee_parameters: Readonly<IBrewParameter>;
  readonly repeat_coffee_parameters: Readonly<IBrewParameter> & {
    readonly repeat_coffee_active?: boolean;
  };
}

export interface DraftPreparation extends PrefillSwitches {
  readonly use_custom_parameters: boolean;
  readonly tools: readonly {
    readonly config: { readonly uuid: string };
    readonly archived: boolean;
  }[];
}

/**
 * Whether a new brew starts from an earlier one. The switch of the preparation
 * counts even while its other switches follow the settings.
 */
export function startsFromEarlierBrew(
  preparation: PrefillSwitches,
  settings: PrefillSwitches,
): boolean {
  return (
    settings.manage_parameters.set_last_coffee_brew === true ||
    preparation.manage_parameters.set_last_coffee_brew === true
  );
}

/** A preparation as it is stored, with what decides about prefilling. */
type StoredSwitches = PrefillSwitches & {
  readonly config: { readonly uuid: string };
};

/**
 * The brew "New brew" starts from: the last one while the settings prefill.
 * Where only single preparations do, it is the last one when its preparation
 * prefills and comes along, else the last one with the preparation chosen, when
 * that one does. The brews are only looked at when one of them can count.
 */
export function brewToStartFrom(
  index: () => PrefillIndex,
  chosen: string,
  settings: PrefillSwitches,
  preparations: readonly (StoredSwitches & { readonly finished: boolean })[],
): FoundBrew | undefined {
  if (settings.manage_parameters.set_last_coffee_brew === true) {
    return lastBrew(index());
  }
  const prefilling = preparations
    .filter(
      (preparation) =>
        !preparation.finished && startsFromEarlierBrew(preparation, settings),
    )
    .map(({ config }) => config.uuid);
  if (prefilling.length === 0) {
    return undefined;
  }
  const last = lastBrew(index());
  const takesLast =
    last &&
    settings.default_last_coffee_parameters.method_of_preparation &&
    prefilling.includes(valuesOfBrew(last.brew).method_of_preparation);
  if (takesLast) {
    return last;
  }
  return prefilling.includes(chosen)
    ? newestWith(index(), { group: '', preparation: chosen })
    : undefined;
}

/**
 * The brew "Brew" at a preparation starts from: the last one with it, when it
 * prefills.
 */
export function lastBrewWith(
  index: () => PrefillIndex,
  preparation: StoredSwitches,
  settings: PrefillSwitches,
): FoundBrew | undefined {
  return startsFromEarlierBrew(preparation, settings)
    ? newestWith(index(), { group: '', preparation: preparation.config.uuid })
    : undefined;
}

function lastBrew({ newest }: PrefillIndex): FoundBrew | undefined {
  return newest && { ...newest, rule: 'last-brew' };
}

/**
 * Which fields a brew takes over from an earlier one: by the preparation's own
 * list when it has one that is switched on, else by the list of the settings;
 * never a field that is not in the form.
 */
export function takenFields(
  entry: 'new' | 'repeat',
  preparation: DraftPreparation,
  settings: PrefillSwitches,
): (field: DraftField) => boolean {
  const ownList =
    preparation.use_custom_parameters === true &&
    (entry === 'repeat'
      ? preparation.repeat_coffee_parameters?.repeat_coffee_active === true
      : preparation.manage_parameters.set_last_coffee_brew === true);
  const lists = ownList ? preparation : settings;
  return takenFromBrew(
    entry === 'repeat'
      ? lists.repeat_coffee_parameters
      : lists.default_last_coffee_parameters,
    managedBrewParameters(preparation, settings),
  );
}

/**
 * Which fields a change of bean, preparation or grinder may fill: those a new
 * brew takes over, so none while it does not start from an earlier one; in a
 * repeated brew those that are repeated.
 */
export function filledFields(
  entry: 'new' | 'repeat',
  preparation: DraftPreparation,
  settings: PrefillSwitches,
): (field: DraftField) => boolean {
  return entry === 'new' && !startsFromEarlierBrew(preparation, settings)
    ? () => false
    : takenFields(entry, preparation, settings);
}

const ALL_KEYS = Object.values(DRAFT_KEYS).flat();
const NUMBERS = ALL_KEYS.filter((key) => typeof EMPTY_VALUES[key] === 'number');

/** Nobody wants less than nothing, whatever an import has. */
const WISHES = DRAFT_KEYS.target_weight as readonly (
  'target_weight' | 'target_ratio'
)[];

const IS_WISH: ReadonlySet<keyof DraftValues> = new Set(WISHES);

/** Units: without an amount they are no value of their own. */
const UNITS: ReadonlySet<keyof DraftValues> = new Set([
  'brew_quantity_type',
  'brew_beverage_quantity_type',
]);

/** What a brew stores of a field but its unit. */
export function valueKeys(field: DraftField): (keyof DraftValues)[] {
  return DRAFT_KEYS[field].filter((key) => !UNITS.has(key));
}

/** Whether `values` hold nothing for the field. */
export function isEmpty(
  field: DraftField,
  values: Readonly<Partial<DraftValues>>,
): boolean {
  return valueKeys(field).every((key) =>
    isEqual(values[key] ?? EMPTY_VALUES[key], EMPTY_VALUES[key]),
  );
}

/** The field without a value; its unit stays as chosen. */
export function emptied(field: DraftField): Partial<DraftValues> {
  return jsonCopy(pick(EMPTY_VALUES, valueKeys(field)));
}

/** Where the value of a field comes from; without an origin the form started with it. */
export function originOf(
  { origins }: Pick<BrewDraft, 'origins'>,
  field: DraftField,
): Origin {
  return origins[field] ?? { kind: 'initial' };
}

/**
 * What a stored brew has in the fields of a form; what it lacks is empty. A number is one,
 * also where an older version has stored it as a text.
 */
export function valuesOfBrew(brew: object): DraftValues {
  const stored = pick(storedFields(EMPTY_VALUES, brew), ALL_KEYS);
  const values: DraftValues = {
    ...EMPTY_VALUES,
    ...(stored as Partial<DraftValues>),
  };
  const numbers = NUMBERS.map((key) => {
    const number = storedNumber(values[key]);
    return [key, IS_WISH.has(key) ? Math.max(0, number) : number];
  });
  return Object.assign(values, Object.fromEntries(numbers)) as DraftValues;
}

/**
 * What a brew takes over of the machine settings of another one: all but what
 * its shot has taught of the lag, and the shot that was imported into that one. With its id the machine would get the
 * notes of this brew for it, and the shot would still count as imported once
 * its own brew is deleted.
 */
export function takenMachine(
  machine: IPreparationDeviceBrew,
): IPreparationDeviceBrew {
  return {
    ...machine,
    params:
      machine.params && omit(machine.params, 'shotId', 'shotTimestamp', 'lag'),
  };
}

/** The fields of `values` that a brew does not store, as it has nothing in them. */
export function keysOfNone(
  values: Readonly<Partial<DraftValues>>,
): (keyof DraftValues)[] {
  return [
    ...(['bean_parts', 'mill_burr'] as const).filter(
      (key) => values[key] === undefined,
    ),
    ...WISHES.filter((key) => !values[key]),
  ];
}

/** Writes `values` into a brew; what it does not have of its own is left out of it. */
export function writeValues(
  brew: Partial<DraftValues>,
  values: Readonly<Partial<DraftValues>>,
): void {
  Object.assign(brew, values);
  for (const key of keysOfNone(brew)) {
    delete brew[key];
  }
}

/** What a brew has before it starts from an earlier one, and what it may take. */
export interface DraftStart extends MillSources {
  readonly entry: 'new' | 'repeat';
  /** The rule that found the brew a new one starts from; a repeated one is chosen. */
  readonly rule?: BrewRule;
  /** Its bean, preparation and grinder stay unless others come along. */
  readonly values: Readonly<DraftValues>;
  /** The preparation of `values`. */
  readonly preparation: DraftPreparation;
  readonly settings: PrefillSwitches;
  /** Fields that come along whatever is switched on. */
  readonly always?: ReadonlySet<DraftField>;
  /** Whether times come with their milliseconds. */
  readonly milliseconds: boolean;
  /** These find what is stored and not archived. */
  readonly openBean: (uuid: string) => boolean;
  readonly openPreparation: (uuid: string) => DraftPreparation | undefined;
  /** The vessel used last with a preparation; only a new brew asks for it. */
  readonly vesselOf?: (preparation: string) => string;
  /**
   * Whether the form of a brew with this preparation and grinder has a field; a value that
   * nobody would see is not taken over. Left out, the switches alone decide.
   */
  readonly shows?: (
    field: DraftField,
    brew: Readonly<Pick<DraftValues, 'method_of_preparation' | 'mill'>>,
  ) => boolean;
}

/**
 * A new or repeated brew with what it takes over from `brew`. An archived
 * bean, preparation or grinder is left out; water that is used up is not.
 */
export function draftFrom(brew: object, start: DraftStart): BrewDraft {
  const earlier = valuesOfBrew(brew);
  const brought = broughtPreparation(earlier, start);
  const preparation = brought ?? start.preparation;
  const switchedOn = takenFields(start.entry, preparation, start.settings);
  const takes = (field: DraftField) =>
    field === 'method_of_preparation'
      ? brought !== undefined
      : start.always?.has(field) === true || switchedOn(field);
  const from: EarlierBrew = {
    values: takes('bean_type')
      ? withOpenBeans(earlier, takes, start.openBean)
      : earlier,
    source: sourceOf(brew, start.entry === 'repeat' ? 'repeated' : start.rule),
    method: (brought ? earlier : start.values).method_of_preparation,
    tools: preparation.tools,
  };

  const values = pick(start.values, ALL_KEYS) as DraftValues;
  const isSeen = (field: DraftField) =>
    start.always?.has(field) === true || start.shows?.(field, values) !== false;
  const origins: Partial<Record<DraftField, Origin>> = {};
  // Bean, preparation and grinder come first: the others depend on them.
  for (const field of DRAFT_FIELDS.filter(takes)) {
    const taken = isSeen(field)
      ? takenValue(field, from, start, values)
      : undefined;
    Object.assign(values, taken?.values);
    if (taken && !isEmpty(field, taken.values)) {
      origins[field] = { kind: 'prefilled', ...taken.source };
    }
  }
  return { entry: start.entry, values, origins };
}

/**
 * Whether the preparation of the earlier brew comes along, unless it is
 * archived. It is looked at first, because its own list may decide about the
 * other fields; so this is up to the settings.
 */
export function takesPreparation(
  entry: 'new' | 'repeat',
  settings: PrefillSwitches,
): boolean {
  return (
    entry === 'repeat' ||
    settings.default_last_coffee_parameters.method_of_preparation
  );
}

function broughtPreparation(
  earlier: DraftValues,
  { entry, settings, openPreparation }: DraftStart,
): DraftPreparation | undefined {
  return takesPreparation(entry, settings)
    ? openPreparation(earlier.method_of_preparation)
    : undefined;
}

/**
 * The beans of an earlier brew a new one can have: every bean with its weights
 * while all are open, else the first open one with the whole dose.
 */
function withOpenBeans(
  earlier: DraftValues,
  takes: (field: DraftField) => boolean,
  openBean: (uuid: string) => boolean,
): DraftValues {
  const { bean, parts } = beansFromPreviousBrew(
    earlier,
    {
      bean_type: true,
      grind_weight: takes('grind_weight'),
      bean_weight_in: takes('bean_weight_in'),
    },
    openBean,
  );
  return {
    ...earlier,
    bean_parts: undefined,
    ...(parts ? formBeansOfParts(parts) : { bean }),
  };
}

/** What the fields are taken from, with the preparation the brew gets. */
export interface EarlierBrew {
  readonly values: DraftValues;
  readonly source: BrewSource;
  readonly method: string;
  readonly tools: DraftPreparation['tools'];
}

/** What a brew that takes values over has or asks for besides. */
export type TakingBrew = MillSources &
  Pick<DraftStart, 'entry' | 'milliseconds' | 'vesselOf'>;

/**
 * What `field` takes over and from where; undefined when the brew keeps what it
 * has. `brew` is what it got so far.
 */
export function takenValue(
  field: DraftField,
  from: EarlierBrew,
  start: TakingBrew,
  brew: Readonly<DraftValues>,
): FoundValue | undefined {
  const { values, source, method, tools } = from;
  const ofBrew = (taken: Partial<DraftValues>) => ({ values: taken, source });
  switch (field) {
    case 'bean_type':
      return values.bean === ''
        ? undefined
        : ofBrew({ bean: values.bean, bean_parts: values.bean_parts });
    case 'mill': {
      const mill = takenMill(values, start.entry, start);
      return mill && ofBrew(mill);
    }
    case 'grind_size':
    case 'mill_speed':
    case 'mill_feed':
    case 'mill_timer':
      return takenGrind(field, from, start, brew);
    case 'target_weight':
      return takenTarget(from, start, brew);
    case 'brew_quantity':
      return waterPrefilled(brew)
        ? ofBrew(copiedValues(field, values, start.milliseconds))
        : undefined;
    case 'vessel':
      return takenVessel(from, start);
    case 'method_of_preparation_tool':
      return ofBrew({
        method_of_preparation_tools: values.method_of_preparation_tools.filter(
          (uuid) =>
            // Tools stored before the archive existed carry no flag.
            tools.some((tool) => tool.config.uuid === uuid && !tool.archived),
        ),
      });
    default:
      return ofBrew(copiedValues(field, values, start.milliseconds));
  }
}

/** That of the brew that somebody has named, else that of the last with one. */
function takenTarget(
  { values, source, method }: EarlierBrew,
  start: TakingBrew,
  brew: Readonly<DraftValues>,
): FoundValue | undefined {
  return source.rule === 'repeated' || source.rule === 'chosen'
    ? {
        values: copiedValues('target_weight', values, start.milliseconds),
        source,
      }
    : lastTarget({ ...brew, method_of_preparation: method }, start);
}

function takenVessel(
  { values, source, method }: EarlierBrew,
  { entry, vesselOf }: TakingBrew,
): FoundValue {
  return entry === 'repeat'
    ? { values: { vessel: values.vessel }, source }
    : {
        values: { vessel: vesselOf?.(method) ?? '' },
        source: { rule: 'vessel-of-preparation' },
      };
}

/**
 * The target of the newest brew that has one with this preparation, of the same bean before any
 * other: a brew without a target says nothing of what somebody wants.
 */
export function lastTarget(
  brew: Readonly<DraftValues>,
  { index }: Pick<MillSources, 'index'>,
): FoundValue | undefined {
  const newest = newestWith(index().withTarget, {
    group: beanAsGroup({ bean: brew.bean }),
    preparation: brew.method_of_preparation,
  });
  return (
    newest && {
      values: copiedValues('target_weight', valuesOfBrew(newest.brew), true),
      source: sourceOf(newest.brew, 'last-with-target'),
    }
  );
}

/**
 * A grind setting of the earlier brew. Where the brew gets another grinder or
 * other burrs, it is the last one used with these instead, or none.
 */
function takenGrind(
  field: GrindField,
  { values, source }: EarlierBrew,
  start: TakingBrew,
  brew: Readonly<DraftValues>,
): FoundValue {
  const follows =
    followingGrind(start.entry).includes(field) &&
    onOtherBurrs(brew, values, start);
  const found = follows ? fittingGrind(brew, start)(field) : { values, source };
  return {
    values: found
      ? copiedValues(field, found.values, start.milliseconds)
      : emptied(field),
    source: found?.source ?? source,
  };
}

/** A field as `values` hold it; without `milliseconds` in full seconds. */
export function copiedValues(
  field: DraftField,
  values: Readonly<Partial<DraftValues>>,
  milliseconds: boolean,
): Partial<DraftValues> {
  return pick(
    values,
    DRAFT_KEYS[field].filter(
      (key) => milliseconds || !key.endsWith('_milliseconds'),
    ),
  );
}

/** A stored brew as the source of what `rule` found in it. */
export function sourceOf(brew: object, rule: BrewSource['rule']): BrewSource {
  return { rule, ...brewRef(brew) };
}

/** What every brew has, whatever its form shows. */
export const ALWAYS_KEPT: ReadonlySet<DraftField> = new Set([
  'bean_type',
  'method_of_preparation',
  'mill',
]);

const WEIGHTS: ReadonlySet<DraftField> = new Set([
  'grind_weight',
  'bean_weight_in',
]);

/** Whether a field belongs to the parts of several beans, which hold its value. */
export function isOfParts(
  field: DraftField,
  values: Readonly<Pick<DraftValues, 'bean_parts'>>,
): boolean {
  return WEIGHTS.has(field) && hasBeanParts(values);
}

/**
 * The fields whose values go because a form does not show them. The weights of
 * several beans stay; the totals follow from the parts.
 */
export function hiddenFields(
  values: Readonly<DraftValues>,
  shows: (field: DraftField) => boolean,
  measured: (field: DraftField) => boolean,
): DraftField[] {
  return DRAFT_FIELDS.filter(
    (field) =>
      !shows(field) &&
      !measured(field) &&
      !ALWAYS_KEPT.has(field) &&
      !isOfParts(field, values),
  );
}

/** The form a brew is saved from. */
export interface SavedForm {
  /** The fields that are switched on for its preparation. */
  readonly parameters: Readonly<Partial<IManageBrewParameter>>;
  readonly mill: {
    readonly has_timer: boolean;
    readonly has_adjustable_speed: boolean;
    readonly has_adjustable_feed?: boolean;
  };
  /** What the timer or a device measured in this brew; it is kept. */
  readonly measured: ReadonlySet<DraftField>;
}

/**
 * What saving a new brew empties: the values of fields its form does not show,
 * and speed, feed and timer of a grinder without them.
 */
export function emptiedOnSave(
  brew: Readonly<DraftValues>,
  { parameters, mill, measured }: SavedForm,
): Partial<DraftValues> {
  const shows = (field: DraftField) =>
    !!parameters[field] &&
    (field !== 'mill_timer' || mill.has_timer) &&
    (field !== 'mill_speed' || mill.has_adjustable_speed) &&
    (field !== 'mill_feed' || hasAdjustableFeed(mill));
  return Object.assign(
    {},
    ...hiddenFields(brew, shows, (field) => measured.has(field)).map(emptied),
  ) as Partial<DraftValues>;
}
