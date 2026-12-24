import { clone, isEmpty as hasNothing, isEqual, omit, pick } from 'lodash';

import type { BrewState, Measured } from '../../brew-session/brew-session';
import {
  inMilliseconds,
  type ClockTime,
} from '../../brew-session/rules/timer-status';
import { storedNumber } from '../../classes/storedFields';
import type { IBrew } from '../../interfaces/brew/iBrew';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  FieldContent,
  Origin,
} from './brew-draft';
import { differs, enterValue } from './brew-draft-change-rules';
import { grindLeftBehind } from './brew-draft-mill-rules';
import {
  emptied,
  isEmpty,
  originOf,
  takenMachine,
  valueKeys,
  valuesOfBrew,
} from './brew-draft-rules';
import type { BrewEntry, Corrections, UndoStep } from './brew-entry';
import { BREW_FIELDS } from './brew-fields';

/**
 * How the layers of a brew lie over each other, as pure functions: into which of them a
 * value goes, what is shown of them all, and what goes with the start, with "Resume" and
 * with a reset. What was measured comes in as the brew session tells it.
 */

/** What the machine tells as the shot begins: it was set for the shot, not its result. */
const TOLD_BY_MACHINE: ReadonlySet<DraftField> = new Set([
  'brew_temperature',
  'pressure_profile',
]);

const WEIGHED = ['brew_quantity', 'brew_beverage_quantity'] as const;

type Phase = BrewState['phase'];

/** From when on a value corrects the result of the shot, instead of being set for it. */
const CORRECTS_IN: Readonly<Partial<Record<DraftField, readonly Phase[]>>> = {
  coffee_blooming_time: ['running', 'done'],
  coffee_first_drip_time: ['running', 'done'],
  brew_quantity: ['done'],
  brew_beverage_quantity: ['done'],
  tds: ['done'],
};

/** Where the shot of a brew stands. */
export interface ShotNow {
  readonly phase: Phase;
  readonly measured: Measured;
}

/** Something on its way into a field: typed, or handed over by a device. */
export interface FieldInput {
  readonly field: DraftField;
  readonly content: FieldContent;
  readonly by: 'own' | 'measured';
}

export interface EnteredValue {
  readonly entry: BrewEntry;
  /** For `enterTime()` of the session: the brew time lies in its clock alone. */
  readonly time?: ClockTime;
}

/** Puts a value into the layer that it belongs to. */
export function enter(
  entry: BrewEntry,
  { field, content, by }: FieldInput,
  now: ShotNow,
): EnteredValue {
  if (field === 'brew_time') {
    return {
      // One that was taken over would come to light again once the clock is reset.
      entry: { ...entry, draft: enterValue(entry.draft, field, 'emptied', by) },
      time: clockTimeIn(content === 'emptied' ? {} : content),
    };
  }
  return {
    entry: isCorrection(field, entry, now)
      ? withCorrection(entry, { field, content, by })
      : { ...entry, draft: enterValue(entry.draft, field, content, by) },
  };
}

function isCorrection(
  field: DraftField,
  { corrected }: BrewEntry,
  { phase, measured }: ShotNow,
): boolean {
  if (field in corrected) {
    // In the draft it would lie below the first correction, also once the brew goes on.
    return true;
  }
  return TOLD_BY_MACHINE.has(field)
    ? measuredFor(field, measured) !== undefined
    : (CORRECTS_IN[field]?.includes(phase) ?? false);
}

/** What the brew session has measured for a field. */
function measuredFor(
  field: DraftField,
  measured: Measured,
): Measured[keyof Measured] | undefined {
  return measured[BREW_FIELDS[field].measuredAs];
}

/** Nobody measures a unit, so there is nothing to correct in it: it is set. */
function withCorrection(
  entry: BrewEntry,
  { field, content, by }: FieldInput,
): BrewEntry {
  const corrected = (correction: FieldContent) => ({
    ...entry.corrected,
    [field]: correction,
  });
  if (content === 'emptied') {
    return { ...entry, corrected: corrected('emptied') };
  }
  const value = pick(content, valueKeys(field));
  const unit = omit(content, valueKeys(field));
  return {
    ...entry,
    ...(!hasNothing(value) && {
      corrected: corrected({ ...emptied(field), ...value }),
    }),
    ...(!hasNothing(unit) && {
      draft: enterValue(entry.draft, field, unit, by),
    }),
  };
}

function clockTimeIn(values: {
  readonly brew_time?: unknown;
  readonly brew_time_milliseconds?: unknown;
}): ClockTime {
  return {
    seconds: storedNumber(values.brew_time),
    milliseconds: storedNumber(values.brew_time_milliseconds),
  };
}

/** Which layer a field is shown from, and who has filled that; 'empty' stands for "–". */
export type ShownFrom =
  | 'empty'
  /** Also what the form began with, and what a stored brew has. */
  | 'prefilled'
  | 'own'
  /** Handed over by a device before the shot, or in it. */
  | 'device'
  | 'measured'
  | 'corrected';

export interface ShownValues {
  /** What would be stored. */
  readonly values: Readonly<DraftValues>;
  readonly from: Readonly<Record<DraftField, ShownFrom>>;
}

/**
 * What was corrected, else measured, else typed, else taken over. While the brew runs the
 * session leaves its time to the clock, so `measured` has to come with that.
 */
export function shownValues(entry: BrewEntry, measured: Measured): ShownValues {
  const shown = DRAFT_FIELDS.map((field) => ({
    field,
    ...shownValue(field, entry, measured),
  }));
  return {
    values: Object.assign(
      { ...entry.draft.values },
      ...shown.map(({ values }) => values),
    ) as DraftValues,
    from: Object.fromEntries(
      shown.map(({ field, from }) => [field, from]),
    ) as ShownValues['from'],
  };
}

function shownValue(
  field: DraftField,
  { draft, corrected }: BrewEntry,
  measured: Measured,
): { readonly values?: Partial<DraftValues>; readonly from: ShownFrom } {
  const correction = corrected[field];
  if (correction === 'emptied') {
    return { values: emptied(field), from: 'empty' };
  }
  if (correction) {
    return { values: correction, from: 'corrected' };
  }
  const value = measuredFor(field, measured);
  if (value === undefined) {
    return { from: shownFromDraft(field, draft) };
  }
  const values = measuredValues(field, value);
  // Somebody has cleared the clock.
  return typeof value === 'object' && isEmpty(field, values)
    ? { values, from: 'empty' }
    : { values, from: 'measured' };
}

/** What the session has measured, under the names that a brew stores it by. */
function measuredValues(
  field: DraftField,
  value: ClockTime | number | string,
): Partial<DraftValues> {
  const [key, milliseconds] = valueKeys(field);
  return typeof value === 'object'
    ? { [key]: value.seconds, [milliseconds]: value.milliseconds }
    : { [key]: value };
}

const SHOWN_AS: Readonly<Record<Origin['kind'], ShownFrom>> = {
  prefilled: 'prefilled',
  own: 'own',
  measured: 'device',
  initial: 'prefilled',
};

function shownFromDraft(field: DraftField, draft: BrewDraft): ShownFrom {
  const origin = originOf(draft, field);
  const isNothing =
    origin.kind === 'initial' ||
    (origin.kind === 'own' && origin.emptied) ||
    !isNumber(field);
  return isEmpty(field, draft.values) && isNothing
    ? 'empty'
    : SHOWN_AS[origin.kind];
}

/** Only of a number 0 is a value; an empty text or list is nothing. */
function isNumber(field: DraftField): boolean {
  return typeof EMPTY_VALUES[valueKeys(field)[0]] === 'number';
}

/** A stored brew in its layers, as if it had just been brewed. */
export interface StoredLayers {
  /** For its draft. */
  readonly values: DraftValues;
  readonly corrected: Corrections;
  /** For `load()` of the session, which needs no curve for them. */
  readonly measured: Measured;
}

/**
 * What a brew has measured goes into the session, and the TDS counts as a correction, so
 * that recording it anew empties both and an undo brings them back.
 */
export function storedLayers(brew: object): StoredLayers {
  const values = valuesOfBrew(brew);
  const results = DRAFT_FIELDS.filter(
    (field) => BREW_FIELDS[field].measuredAs && !TOLD_BY_MACHINE.has(field),
  );
  const tds = storedNumber(values.tds);
  return {
    values: Object.assign(
      { ...values },
      ...[...results, 'tds' as const].map(emptied),
    ) as DraftValues,
    corrected: tds > 0 ? { tds: { tds } } : {},
    measured: Object.fromEntries(
      results
        .map((field) => [
          BREW_FIELDS[field].measuredAs,
          storedResult(field, values),
        ])
        .filter(([, result]) => result !== undefined),
    ) as Measured,
  };
}

function storedResult(
  field: DraftField,
  values: DraftValues,
): ClockTime | number | undefined {
  const [value, milliseconds] = valueKeys(field).map((key) =>
    storedNumber(values[key]),
  );
  if (!value && !milliseconds) {
    return undefined;
  }
  return milliseconds === undefined ? value : { seconds: value, milliseconds };
}

/**
 * With 'started': from now on nothing follows another choice. A scale can also start a brew
 * where a stored or an imported shot still lies.
 */
export function started(entry: BrewEntry): BrewEntry {
  const next = withoutChange(withoutShot(entry));
  return { ...next, draft: { ...next.draft, brewed: true } };
}

/** The last choice stays made: nothing tells of it any more, and nothing takes it back. */
function withoutChange(entry: BrewEntry): BrewEntry {
  return { ...omit(entry, 'changed'), draft: omit(entry.draft, 'change') };
}

/** With 'resumed': the scale counts on from what it has weighed, whatever stands there. */
export function resumed(entry: BrewEntry, measured: Measured): BrewEntry {
  return {
    ...entry,
    corrected: omit(
      entry.corrected,
      WEIGHED.filter((field) => measuredFor(field, measured) !== undefined),
    ),
  };
}

/**
 * With 'reset': nothing is left to correct, and the next shot is neither the one that was
 * imported nor the one that a stored brew has a curve of. A choice that was put right after
 * the start is no change of the next brew, but that begins with it.
 */
export function withoutShot(entry: BrewEntry): BrewEntry {
  const { machine, aside, stored } = entry;
  const next = entry.draft.brewed ? withoutChange(entry) : entry;
  return {
    ...next,
    draft: draftForNext(next.draft),
    corrected: {},
    ...(machine && { machine: takenMachine(machine) }),
    ...(aside && { aside: takenMachine(aside) }),
    ...(stored && { stored: withoutCurve(stored) }),
  };
}

/** A grind size that nobody has typed never stands beside another grinder in a new brew. */
function draftForNext(draft: BrewDraft): BrewDraft {
  const goes = grindLeftBehind(draft);
  return {
    ...omit(draft, 'brewed'),
    values: Object.assign({ ...draft.values }, ...goes.map(emptied)),
    origins: omit(draft.origins, goes),
  };
}

function withoutCurve(stored: IBrew): IBrew {
  return Object.assign(clone(stored), { flow_profile: '' });
}

/**
 * An entry as it is now, to compare it with later by `isBegun()`: the list of its photos
 * goes on changing in place.
 */
export function asOpened(entry: BrewEntry): BrewEntry {
  const { photos } = entry;
  return {
    ...entry,
    photos: { ...photos, attachments: [...photos.attachments] },
  };
}

/** What a form holds of a brew beside its entry. */
export interface BesideEntry {
  /** What the clock of the session shows; left out where it shows none. */
  readonly time?: ClockTime;
  /** What "Undo" would take back. */
  readonly undo?: UndoStep;
}

/**
 * Whether something would be lost of a brew before its shot, or of a stored one: a value,
 * a choice, a photo, a time that somebody typed or a shot that was thrown away. The place
 * does not count, as nobody has entered it. What the machine changes in a choice once it
 * has answered goes into both entries.
 */
export function isBegun(
  entry: BrewEntry,
  opened: BrewEntry,
  { time, undo }: BesideEntry = {},
): boolean {
  const openedTime = clockTimeIn(opened.stored ?? opened.draft.values);
  return (
    DRAFT_FIELDS.some(
      (field) =>
        field !== 'brew_time' &&
        differs(field, entry.draft.values, opened.draft.values),
    ) ||
    !isEqual(aroundDraft(entry), aroundDraft(opened)) ||
    (time !== undefined &&
      inMilliseconds(time) !== inMilliseconds(openedTime)) ||
    undo?.shot !== undefined
  );
}

function aroundDraft(entry: BrewEntry) {
  const { corrected, machine, webhookGrams, oneOfTwoCups, at } = entry;
  return {
    corrected,
    machine,
    webhookGrams,
    oneOfTwoCups,
    at,
    reference: entry.reference,
    photos: entry.photos.attachments,
  };
}
