import type { MachineParams } from '../../app/brew/machines/machine-face';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import { positiveDecimal } from '../core/number-text';
import { grindScaleOf } from '../mills/grind-scale';
import type { BeanPartWeight } from './brew-bean-form-rules';
import { openOne, storedOne } from './brew-choice-rules';
import type { DraftField } from './brew-draft';
import { enterValue, takeSuggestion } from './brew-draft-change-rules';
import { isOfParts } from './brew-draft-rules';
import type { BrewEntry } from './brew-entry';
import { withBeanWeight } from './brew-entry-beans-rules';
import type {
  AskedSources,
  HeldEntry,
  HeldSources,
  NextHeld,
} from './brew-entry-held';
import { askedFor } from './brew-entry-held-rules';
import { enter, type FieldInput, type ShownValues } from './brew-entry-rules';
import { withClocks } from './brew-entry-save-rules';
import type { FieldOfKind } from './brew-fields';
import { targetOf } from './brew-target-rules';
import {
  readField,
  timeIn,
  type FieldWriting,
  type TypedField,
} from './field-text-rules';
import { isUnderWay } from './field-use-rules';
import {
  steppedInBrew,
  type CountedGrind,
  type GrindStep,
} from './grind-step-rules';
import type { BrewTarget } from './live-view-rules';
import {
  machineStop,
  withMachineParams,
  withStartStop,
  withStop,
  withStopOn,
} from './machine-choice-rules';

/**
 * What somebody enters into a brew in its form, as pure functions: typed into a field, stepped,
 * taken from a device or from a suggestion, and set at the machine.
 */

const NO_TIME: ClockTime = { seconds: 0, milliseconds: 0 };

function withEntry(held: HeldEntry, entry: BrewEntry): NextHeld {
  return { held: { ...held, entry } };
}

/** What is typed is read, and a grind size counted, in the scale of the grinder of the brew. */
export function writingOf(
  { entry }: Pick<HeldEntry, 'entry'>,
  { choice, writing }: AskedSources,
): FieldWriting {
  const mill = storedOne(choice.mills, entry.draft.values.mill);
  return { ...writing, grindScale: grindScaleOf(mill) };
}

/** A value on its way into a field. The brew time goes into the clock of the session. */
export function entered(
  held: HeldEntry,
  input: FieldInput,
  { now }: Pick<HeldSources, 'now'>,
): NextHeld {
  const { entry } = held;
  const { phase, measured } = now;
  // A field that is only left with the start was typed in before it.
  const isBegun = phase !== 'running' || entry.draft.brewed === true;
  const next = enter(entry, input, {
    phase: isBegun ? phase : 'before',
    measured,
  });
  return {
    ...withEntry(held, next.entry),
    ...(next.time && { session: { typed: next.time } }),
  };
}

/** A text from a field; `bean` says which of several has it, from 0 on. */
export interface TypedText {
  readonly field: TypedField;
  readonly text: string;
  readonly bean?: number;
}

/** What was typed into a field, as it is left. */
export function typed(
  held: HeldEntry,
  { field, text, bean }: TypedText,
  sources: HeldSources,
): NextHeld {
  const content = readField(field, text, writingOf(held, sources));
  if (isWeightOfBean(field) && isOfParts(field, held.entry.draft.values)) {
    const grams = content === 'emptied' ? 0 : content[field];
    return weighedBean(held, bean ?? 0, field, grams);
  }
  return entered(held, { field, content, by: 'own' }, sources);
}

function isWeightOfBean(field: DraftField): field is BeanPartWeight {
  return field === 'grind_weight' || field === 'bean_weight_in';
}

/** The dose or the weight before grinding of one of several beans, in grams. */
export function weighedBean(
  held: HeldEntry,
  at: number,
  key: BeanPartWeight,
  grams: number,
): NextHeld {
  const { entry } = held;
  const draft = withBeanWeight(entry.draft, at, key, grams);
  return withEntry(held, { ...entry, draft });
}

/** A clock of the form stands: its time is that of the brew. Without one its field is empty. */
export function clocked(
  held: HeldEntry,
  field: FieldOfKind<'clock'>,
  time: ClockTime | undefined,
): NextHeld {
  const { entry } = held;
  return withEntry(
    held,
    time
      ? withClocks(entry, { [field]: time })
      : { ...entry, draft: enterValue(entry.draft, field, 'emptied', 'own') },
  );
}

/** Where a step finer or coarser leads; undefined where there is none. */
export function stepOf(
  { entry, counted }: HeldEntry,
  by: GrindStep,
  sources: AskedSources,
): CountedGrind | undefined {
  const { index, mills } = sources.choice;
  return steppedInBrew(
    entry.draft,
    by,
    {
      index,
      openMill: (uuid) => openOne(mills, uuid),
      scale: writingOf({ entry }, sources).grindScale,
    },
    counted,
  );
}

/** One step finer or coarser; nothing where there is none. */
export function stepped(
  held: HeldEntry,
  by: GrindStep,
  sources: HeldSources,
): NextHeld {
  const counted = stepOf(held, by, sources);
  return counted
    ? entered(
        { ...held, counted },
        {
          field: 'grind_size',
          content: { grind_size: counted.grind },
          by: 'own',
        },
        sources,
      )
    : { held };
}

/**
 * What a field could have got with the last choice, in the place of what was entered. Once the
 * brew has begun there is none any more, though a sheet can still offer it.
 */
export function withSuggestion(held: HeldEntry, field: DraftField): NextHeld {
  const { entry } = held;
  const draft = takeSuggestion(entry.draft, field);
  if (draft === entry.draft) {
    return { held };
  }
  return {
    ...withEntry(held, { ...entry, draft }),
    // Or a typed time would go on covering the one that is taken over.
    ...(field === 'brew_time' && { session: { time: NO_TIME } }),
  };
}

/** What the weight is that the brew leads to, see `targetOf()`. */
export function targetOfHeld(
  { entry }: Pick<HeldEntry, 'entry'>,
  { choice, faces, webhook }: AskedSources,
): BrewTarget['by'] | undefined {
  const { method_of_preparation } = entry.draft.values;
  const style = storedOne(choice.methods, method_of_preparation)?.style_type;
  return targetOf(entry, { style, faces, webhook });
}

/** Such a weight, as it was typed. */
export function withTarget(
  held: HeldEntry,
  text: string,
  sources: HeldSources,
): NextHeld {
  const { entry } = held;
  const grams = positiveDecimal(text, sources.writing.language);
  switch (targetOfHeld(held, sources)) {
    case 'machine':
      return withEntry(held, withStop(entry, grams, sources.faces));
    case 'webhook':
      return withEntry(held, withWebhookGrams(entry, grams));
    case 'water':
      return typed(held, { field: 'brew_quantity', text }, sources);
    default:
      return { held };
  }
}

/** Without a weight of its own the webhook stops the brew at the one of its settings. */
export function withWebhookGrams(entry: BrewEntry, grams: number): BrewEntry {
  return { ...entry, webhookGrams: grams > 0 ? grams : undefined };
}

/**
 * The weight to be had for the machine in the place of one that was typed. Beside the last choice
 * it is a suggestion like that for a field, and goes back with that.
 */
export function withStartStopTaken(
  held: HeldEntry,
  sources: HeldSources,
): NextHeld {
  const { entry } = held;
  // A sheet can still offer it as the brew begins.
  if (entry.draft.brewed || isUnderWay(sources.now)) {
    return { held };
  }
  const { faces } = sources;
  const next = withStartStop(entry, askedFor(held, entry.draft, sources));
  const { stopFrom, changed } = next;
  const gramsOf = ({ machine }: BrewEntry) =>
    machineStop(machine, faces)?.now?.weight;
  const isOfChoice =
    changed &&
    entry.stopFrom === changed.after.stopFrom &&
    gramsOf(entry) === gramsOf(changed.after);
  if (!isOfChoice) {
    return withEntry(held, next);
  }
  // Only the weight, as something else can have been set at the machine since.
  const after = withStop(changed.after, gramsOf(next), faces);
  return withEntry(held, {
    ...next,
    changed: { ...changed, after: { ...after, stopFrom } },
  });
}

/** The machine is stopped at a weight again, after that was switched off. */
export function withStopAgain(held: HeldEntry, sources: HeldSources): NextHeld {
  const { entry } = held;
  return withEntry(
    held,
    withStopOn(entry, askedFor(held, entry.draft, sources)),
  );
}

/** What somebody has chosen in the sheet of the machine. */
export function withParams(
  held: HeldEntry,
  params: MachineParams[keyof MachineParams],
  sources: HeldSources,
): NextHeld {
  const { entry } = held;
  const asked = askedFor(held, entry.draft, sources);
  return {
    held: {
      ...held,
      entry: withMachineParams(entry, params, asked),
      isChoiceGone: false,
    },
  };
}

/** The times that are marked in the bar and in the curve of a brew. */
export interface TakenMoments {
  readonly bloom?: ClockTime;
  readonly firstDrip?: ClockTime;
}

/** Those that were taken in this brew, typed or put right; one from an earlier brew is none. */
export function takenMoments({ values, from }: ShownValues): TakenMoments {
  const taken = (field: FieldOfKind<'time'>): ClockTime | undefined =>
    from[field] === 'prefilled' || from[field] === 'empty'
      ? undefined
      : timeIn(field, values);
  const bloom = taken('coffee_blooming_time');
  const firstDrip = taken('coffee_first_drip_time');
  return { ...(bloom && { bloom }), ...(firstDrip && { firstDrip }) };
}
