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
import { differs, enterValue, isEntered } from './brew-draft-change-rules';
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
    const isCleared = content === 'emptied';
    // The draft only says that somebody has entered one, in place of one taken over.
    const said = isCleared ? content : { brew_time: 0 };
    return {
      entry: { ...entry, draft: enterValue(entry.draft, field, said, by) },
      time: clockTimeIn(isCleared ? {} : content),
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
export function measuredFor(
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
    [field]: { content: correction, by },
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
  /** Also a brew time that somebody typed, as the clock goes on from it. */
  | 'measured'
  | 'corrected';

export interface ShownValues {
  /** What would be stored. */
  readonly values: Readonly<DraftValues>;
  readonly from: Readonly<Record<DraftField, ShownFrom>>;
}

/**
 * What was corrected, else measured, else typed, else taken over. The session leaves the
 * time to its clock until the brew has stopped, so `measured` has to come with that.
 */
export function shownValues(entry: BrewEntry, measured: Measured): ShownValues {
  const told = isIdle(measured.time, entry.draft)
    ? omit(measured, 'time')
    : measured;
  const shown = DRAFT_FIELDS.map((field) => ({
    field,
    ...shownValue(field, entry, told),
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

/** Whether a clock at 0 has nothing to tell: no brew runs, and nobody has typed the 0. */
function isIdle(time: ClockTime | undefined, draft: BrewDraft): boolean {
  const tells = isEntered(draft, 'brew_time')
    ? !isCleared(draft, 'brew_time')
    : draft.brewed;
  return time !== undefined && inMilliseconds(time) === 0 && !tells;
}

function isCleared(draft: BrewDraft, field: DraftField): boolean {
  const origin = originOf(draft, field);
  return origin.kind === 'own' && origin.emptied === true;
}

function shownValue(
  field: DraftField,
  { draft, corrected }: BrewEntry,
  measured: Measured,
): { readonly values?: Partial<DraftValues>; readonly from: ShownFrom } {
  const correction = corrected[field]?.content;
  if (correction === 'emptied') {
    return { values: emptied(field), from: 'empty' };
  }
  if (correction) {
    return { values: correction, from: 'corrected' };
  }
  const value = measuredFor(field, measured);
  return value === undefined
    ? { from: shownFromDraft(field, draft) }
    : { values: measuredValues(field, value), from: 'measured' };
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
  const { kind } = originOf(draft, field);
  const isNothing =
    kind === 'initial' || isCleared(draft, field) || !isNumber(field);
  return isEmpty(field, draft.values) && isNothing ? 'empty' : SHOWN_AS[kind];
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
    corrected: tds > 0 ? { tds: { content: { tds }, by: 'own' } } : {},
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
export function withoutChange(entry: BrewEntry): BrewEntry {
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
  const { changed } = next;
  return {
    ...next,
    draft: draftForNext(next.draft),
    corrected: {},
    ...(machine && { machine: takenMachine(machine) }),
    ...(aside && { aside: takenMachine(aside) }),
    ...(stored && { stored: withoutCurve(stored), recordedAnew: true }),
    // Or the undo of the last choice would bring the shot back.
    ...(changed && {
      changed: {
        before: withoutShot(changed.before),
        after: withoutShot(changed.after),
      },
    }),
  };
}

/**
 * A grind size that nobody has typed never stands beside another grinder in a new brew, and
 * a time that was entered goes with the clock.
 */
function draftForNext(draft: BrewDraft): BrewDraft {
  const goes: DraftField[] = grindLeftBehind(draft);
  if (isEntered(draft, 'brew_time')) {
    goes.push('brew_time');
  }
  return {
    ...omit(draft, 'brewed'),
    values: Object.assign({ ...draft.values }, ...goes.map(emptied)),
    origins: omit(draft.origins, goes),
  };
}

/**
 * Whether a stored brew still has its shot, or one that was imported in its place. Then what
 * it has at its machine is what that was made with.
 */
export function hasStoredShot({ draft, recordedAnew }: BrewEntry): boolean {
  return draft.entry === 'edit' && !recordedAnew;
}

export function withoutCurve(stored: IBrew): IBrew {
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
  /** As for `shownValues()`, with the clock. */
  readonly measured: Measured;
  /** What "Undo" would take back. */
  readonly undo?: UndoStep;
}

/**
 * Whether something would be lost when the form closes: a value, a choice, a photo, a time
 * that somebody typed, or a shot, also one that was thrown away. The place does not count, as
 * nobody has entered it. What the machine changes in a choice once it has answered goes into
 * both entries.
 */
export function isBegun(
  entry: BrewEntry,
  opened: BrewEntry,
  { measured, undo }: BesideEntry,
): boolean {
  const first = { entry: opened, measured: measuredIn(opened.stored) };
  return isOther({ entry, measured }, first) || undo?.shot !== undefined;
}

/** A brew at some moment. */
export interface BrewThen extends Pick<BesideEntry, 'measured'> {
  readonly entry: BrewEntry;
}

/**
 * Whether a brew has another value, choice, photo or shot than it had. A value counts by what
 * is shown, so one that was typed back is none.
 */
export function isOther(now: BrewThen, before: BrewThen): boolean {
  const shown = shownValues(now.entry, now.measured).values;
  const former = shownValues(before.entry, before.measured).values;
  return (
    DRAFT_FIELDS.some((field) => differs(field, shown, former)) ||
    !isEqual(aroundValues(now.entry), aroundValues(before.entry))
  );
}

/** What somebody has marked a brew as, or it has been since it was stored. */
export function marksOf({
  favourite,
  best,
  stored,
}: Pick<BrewEntry, 'favourite' | 'best' | 'stored'>): BrewMarks {
  return {
    favourite: favourite ?? stored?.favourite === true,
    best: best ?? stored?.best_brew === true,
  };
}

export interface BrewMarks {
  readonly favourite: boolean;
  /** Of its bean, where the others lose this to it. */
  readonly best: boolean;
}

/** What the session was given of a stored brew as it was opened. */
function measuredIn(stored: IBrew | undefined): Measured {
  return stored ? storedLayers(stored).measured : {};
}

function aroundValues(entry: BrewEntry) {
  const { machine, webhookGrams, oneOfTwoCups, at, reference } = entry;
  return {
    machine,
    webhookGrams,
    oneOfTwoCups,
    at,
    reference,
    marks: marksOf(entry),
    photos: entry.photos.attachments,
    // A new shot can have measured the same, and its curve lies in the session.
    hasShot: entry.draft.brewed === true,
    curve: entry.stored?.flow_profile,
  };
}
