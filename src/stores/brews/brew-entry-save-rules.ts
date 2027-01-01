import { clone, isUndefined, mapValues, omit, omitBy } from 'lodash';

import type {
  BrewPlan,
  ChosenAtMachine,
  Measured,
  Shot,
} from '../../brew-session/brew-session';
import { MACHINE_CAPABILITIES } from '../../brew-session/rules/machine-capabilities';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import type { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../interfaces/brew/iBrew';
import {
  optionKey,
  referenceKey,
  referenceOf,
} from '../graphs/reference-choice-rules';
import { writeBeansToSave } from './brew-bean-form-rules';
import { DRAFT_KEYS, DraftField, DraftValues } from './brew-draft';
import { enterValue } from './brew-draft-change-rules';
import {
  emptied,
  hiddenFields,
  keysOfNone,
  originOf,
  valueKeys,
} from './brew-draft-rules';
import type { BrewEntry } from './brew-entry';
import { measuredFor, ShownValues, shownValues } from './brew-entry-rules';
import { extractionYield, gramsPerLiter } from './brew-extraction-rules';
import type { BrewFieldKey, FieldOfKind } from './brew-fields';
import type { NewBrew } from './brew-save-runner';
import { MEASURED_BREW_FIELDS } from './brew-visibility-rules';
import type { FieldViewFacts } from './field-view';
import { machineToStore } from './machine-choice-rules';

/**
 * What the form of a brew hands on, as pure functions: to the brew session what is set for
 * the shot, and to the store what is kept of it. A new brew stores nothing that nobody could
 * see, but for what was measured, and one that is stored again loses nothing. `fields` always
 * are those that the brew has, see `shownFields()`.
 */

export interface PlanFacts {
  /** That of its method; undefined while none is chosen. */
  readonly style: PREPARATION_STYLE_TYPE | undefined;
  readonly fields: readonly BrewFieldKey[];
}

/** What is set for the shot, for `plan()` of the brew session. */
export function planOf(
  entry: BrewEntry,
  { style, fields }: PlanFacts,
): BrewPlan {
  const { draft, webhookGrams, oneOfTwoCups } = entry;
  const choice = choiceOf(entry);
  const wants = (field: DraftField) =>
    fields.includes(field) && !hasTime(field, entry);
  return {
    style,
    ...(choice && { choice }),
    dose: draft.values.grind_weight,
    beverage: webhookGrams ?? 0,
    wants: {
      bloom: wants('coffee_blooming_time'),
      firstDrip: wants('coffee_first_drip_time'),
    },
    oneOfTwoCups,
  };
}

/** None at a machine whose shots are only imported, as the app runs nothing there. */
function choiceOf({ machine }: BrewEntry): ChosenAtMachine | undefined {
  return MACHINE_CAPABILITIES[machine?.type]?.importOnly === false
    ? (machine as ChosenAtMachine)
    : undefined;
}

/**
 * Whether somebody has entered a time for this brew. One that was cleared before the shot is
 * to be taken all the same, while a correction, also an empty one, covers what is measured.
 */
function hasTime(field: DraftField, { draft, corrected }: BrewEntry): boolean {
  const origin = originOf(draft, field);
  return (
    field in corrected ||
    origin.kind === 'measured' ||
    (origin.kind === 'own' && !origin.emptied)
  );
}

/** What the clocks of a form show, those that run now. */
export type FormClocks = Readonly<
  Partial<Record<FieldOfKind<'clock'>, ClockTime>>
>;

/** An entry with the time of these clocks, which it does not have before they are stopped. */
export function withClocks(entry: BrewEntry, clocks: FormClocks): BrewEntry {
  return Object.entries(clocks).reduce((next, [name, time]) => {
    const field = name as keyof FormClocks;
    const [seconds, milliseconds] = valueKeys(field);
    const content = {
      [seconds]: time.seconds,
      [milliseconds]: time.milliseconds,
    };
    return { ...next, draft: enterValue(next.draft, field, content, 'own') };
  }, entry);
}

/** What is left out of it is as in any new brew. */
export type BrewToStore = Partial<Omit<IBrew, 'formateDate'>>;

const OF_ENTRY = Object.values(DRAFT_KEYS).flat();

/**
 * What a brew stores, but for its files and the time of a new one, see `besideBrew()`. It
 * still shares objects with the entry; `toLegacyBrew()` makes a brew of its own from it.
 */
export function brewOf(
  entry: BrewEntry,
  shot: Pick<Shot, 'measured'> | undefined,
  fields: readonly BrewFieldKey[],
): BrewToStore {
  const { stored, photos, place, at, reminders, favourite, best } = entry;
  const { measured = {} } = shot ?? {};
  const shown = shownValues(entry, measured).values;
  const values: DraftValues = Object.assign(
    { ...shown },
    ...unseenFields(entry, measured, fields).map(emptied),
  );
  writeBeansToSave(values);
  return omitBy(
    {
      // Or a second bean that was taken out would come back.
      ...omit(stored, OF_ENTRY),
      ...omit(values, keysOfNone(values)),
      ...(reminders && { reminders }),
      ...(favourite !== undefined && { favourite }),
      ...(best !== undefined && { best_brew: best }),
      attachments: [...photos.attachments],
      ...(place && { coordinates: place }),
      preparationDeviceBrew: machineToStore(entry),
      reference_flow_profile: referenceToStore(entry),
      ...(stored && {
        config: { ...stored.config, ...(at && { unix_timestamp: at }) },
      }),
    },
    isUndefined,
  );
}

/**
 * Fields whose values a new brew does not store, as they are not in the form and nobody has
 * measured them. A stored brew keeps what it has.
 */
export function unseenFields(
  entry: BrewEntry,
  measured: Measured,
  fields: readonly BrewFieldKey[],
): readonly DraftField[] {
  return entry.stored
    ? []
    : hiddenFields(
        shownValues(entry, measured).values,
        (field) => fields.includes(field),
        (field) => wasMeasured(field, entry, measured),
      );
}

/**
 * Whether clock or scale have measured a time or an amount, corrected or not. The clock also
 * has a time that was typed for a brew which never ran, but that is not measured. What a tap
 * has taken from the scale is gone once somebody types another amount in its place.
 */
function wasMeasured(
  field: DraftField,
  { draft, corrected }: BrewEntry,
  measured: Measured,
): boolean {
  const isOfShot = draft.brewed && measuredFor(field, measured) !== undefined;
  const isTaken =
    originOf(draft, field).kind === 'measured' ||
    corrected[field]?.by === 'measured';
  return (
    (MEASURED_BREW_FIELDS as readonly DraftField[]).includes(field) &&
    (isOfShot || isTaken)
  );
}

/**
 * A stored brew keeps its reference as it is until another one is chosen or it is taken away.
 * Nobody can take away what this version does not know. A curve that came with a link is only
 * named once its file is written.
 */
function referenceToStore({
  reference,
  stored,
}: BrewEntry): IBrew['reference_flow_profile'] | undefined {
  const before = stored?.reference_flow_profile;
  const keyBefore = referenceKey(before);
  if (!reference) {
    const isTakenAway =
      keyBefore !== undefined ||
      before?.type === REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH;
    return isTakenAway ? undefined : before;
  }
  if (reference.kind === 'imported') {
    return before;
  }
  const key = optionKey(reference.kind, reference.uuid);
  return key === keyBefore ? before : referenceOf(key);
}

/**
 * When a brew was made, in unix seconds: at the time that is set for it, else when its clock
 * was started. Undefined is the time of saving.
 */
export function savedTime(
  entry: BrewEntry,
  shot: Pick<Shot, 'beganAt'> | undefined,
  fields: readonly BrewFieldKey[],
): number | undefined {
  const { at, stored } = entry;
  const isSeen = !!stored || fields.includes('set_custom_brew_time');
  return at !== undefined && (isSeen || isImported(entry))
    ? at
    : shot?.beganAt && Math.floor(shot.beganAt / 1000);
}

/** Then the machine has told the time, which counts without a field for it as well. */
function isImported({ machine, aside }: BrewEntry): boolean {
  return [machine, aside].some((settings) => {
    const params = settings?.params as { shotId?: unknown } | undefined;
    return params?.shotId !== undefined;
  });
}

/** What `BrewSaveRunner` takes with a brew, but for the log that only its machine has. */
export type BesideBrew = Omit<NewBrew, 'brew' | 'readMachineLog'>;

export function besideBrew(
  entry: BrewEntry,
  shot: Shot | undefined,
  fields: readonly BrewFieldKey[],
): BesideBrew {
  const { uuid, reference } = entry;
  return {
    uuid,
    unixTimestamp: savedTime(entry, shot, fields),
    // After "Resume" the recording goes on in the same lists.
    flow: shot && (mapValues(shot.flow, clone) as BrewFlow),
    machineNotes: shot?.machineNotes,
    suppliers: shot?.suppliers,
    reference: reference?.kind === 'imported' ? reference.flow : undefined,
  };
}

/** What `FieldViewFacts` have of the values that are worked out from others. */
export function workedOut(
  { values }: Pick<ShownValues, 'values'>,
  style: PREPARATION_STYLE_TYPE | undefined,
): FieldViewFacts['workedOut'] {
  return {
    calculated_extraction_yield: extractionYield(values, style),
    grams_per_liter: gramsPerLiter(values, style),
  };
}
