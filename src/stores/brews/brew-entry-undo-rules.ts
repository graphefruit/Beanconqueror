import { isEqual, isUndefined, omit, omitBy, pick, union } from 'lodash';

import type { Shot } from '../../brew-session/brew-session';
import type { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import type { PhotoOwner } from '../photo-rules';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftChange,
  DraftField,
  Origin,
} from './brew-draft';
import {
  ChangeSources,
  differs,
  enteredSince,
  undoChange,
  withFieldOf,
  withGrindOf,
} from './brew-draft-change-rules';
import { groundKey, takenGrindFields } from './brew-draft-mill-rules';
import { emptied, isOfParts, originOf } from './brew-draft-rules';
import type { BrewEntry, Corrections, UndoStep } from './brew-entry';
import { hasStoredShot, withoutShot } from './brew-entry-rules';

/**
 * What an undo gives back, as pure functions. Each value that still is as the action has
 * left it becomes the one from before; what was entered since stays, also a place or a
 * photo that came late. Only what was corrected in the result of a shot goes with that.
 */

/**
 * The undo of an import, of a reset, of values that were emptied or taken, and of a draft
 * that was given up, where `photosSince()` tells what else is to do. What lay in the brew
 * session is brought back there, with the shot or the time of the step.
 */
export function undone(now: BrewEntry, step: UndoStep): BrewEntry {
  const { before, after } = step;
  const { changed } = before;
  const draft = undoneDraft(now.draft, before.draft, after.draft);
  return {
    ...undoneAround(now, step),
    draft,
    ...(draft.change && changed && { changed }),
  };
}

/**
 * Photos that a brew has got since which the undo lets go. Who keeps the files has to hand
 * them to the owner that comes back: `UIImage` knows them by the one that goes.
 */
export function photosSince(now: BrewEntry, step: UndoStep): readonly string[] {
  return ownerAfter(now, step) === now.photos ? [] : now.photos.attachments;
}

/** What goes with a choice besides the draft; undefined takes it out of the entry. */
export type BesideChoice = Partial<
  Pick<
    BrewEntry,
    'machine' | 'aside' | 'stopFrom' | 'asideStopFrom' | 'webhookGrams'
  >
>;

/**
 * An entry with another bean, method, grinder or source, and with what the undo of that
 * needs as long as its draft tells of the change.
 */
export function withChoice(
  entry: BrewEntry,
  draft: BrewDraft,
  besides: BesideChoice = {},
): BrewEntry {
  const after = omitBy(
    { ...omit(entry, 'changed'), ...besides, draft },
    isUndefined,
  ) as unknown as BrewEntry;
  return draft.change ? { ...after, changed: { before: entry, after } } : after;
}

/** The undo of another bean, method, grinder or source. */
export function undoneChange(
  entry: BrewEntry,
  shows: ChangeSources['shows'],
): BrewEntry {
  const { draft, changed: step } = entry;
  const before = step && undoChange(draft, shows);
  if (!before || before === draft) {
    return entry;
  }
  // The choice before this one is the last one then.
  const { changed } = step.before;
  return {
    ...undoneAround(entry, step),
    draft: before,
    ...(changed && { changed }),
  };
}

/**
 * A reset, with what its undo needs. An imported shot goes with all that it has brought,
 * or the next brew would keep its dose, its time and its number.
 */
export function thrownAway(
  entry: BrewEntry,
  shot: Shot,
  imported?: UndoStep,
): UndoStep {
  return {
    before: entry,
    after: withoutShot(imported ? undone(entry, imported) : entry),
    shot,
  };
}

/** Each value of `now`, but where it still is as in `after`, that of `before`. */
function asBefore<T extends object>(now: T, before: T, after: T): T {
  const keys = union(Object.keys(now), Object.keys(before)) as (keyof T)[];
  const values = keys.map((key) => [
    key,
    isEqual(now[key], after[key]) ? before[key] : now[key],
  ]);
  return omitBy(Object.fromEntries(values), isUndefined) as T;
}

/** All of an entry but its draft and the last change of that. */
function undoneAround(
  now: BrewEntry,
  step: UndoStep,
): Omit<BrewEntry, 'draft' | 'changed'> {
  const { before, after } = step;
  const restOf = (entry: BrewEntry) =>
    omit(entry, ['draft', 'changed', 'corrected', 'photos', ...AT_MACHINE]);
  return {
    ...asBefore(restOf(now), restOf(before), restOf(after)),
    ...undoneAtMachine(now, step),
    corrected: undoneCorrections(now.corrected, step),
    photos: ownerAfter(now, step),
  };
}

/** Whether the shot that is there now goes, as another one comes back, or none. */
function isShotUndone({ shot, time }: UndoStep): boolean {
  return shot !== undefined || time !== undefined;
}

/**
 * What was corrected in the result of a shot goes with it. The TDS alone stays: it is of the
 * coffee, and no machine tells it.
 */
function undoneCorrections(now: Corrections, step: UndoStep): Corrections {
  const { before, after } = step;
  const corrected = asBefore(now, before.corrected, after.corrected);
  return isShotUndone(step)
    ? { ...before.corrected, ...pick(corrected, 'tds') }
    : corrected;
}

/** Photos belong to their brew, so with one that was given up its owner comes back. */
function ownerAfter(
  { uuid, photos }: BrewEntry,
  { before, after }: UndoStep,
): PhotoOwner {
  const comesBack = before.uuid !== after.uuid && uuid === after.uuid;
  return comesBack ? before.photos : photos;
}

const AT_MACHINE = ['machine', 'aside', 'stopFrom', 'asideStopFrom'] as const;

/**
 * The choice at the machine goes with the method: it comes back with that of before, and
 * stays with one that was chosen since. The action can have set something there as well.
 */
function undoneAtMachine(
  now: BrewEntry,
  step: UndoStep,
): Pick<BrewEntry, (typeof AT_MACHINE)[number]> {
  const { before, after } = step;
  if (hasStoredShot(before) && isShotUndone(step)) {
    return madeWith(before, now);
  }
  const isBack = isSame('method_of_preparation', now.draft, after.draft);
  const settings = (place: 'machine' | 'aside') => {
    const kept = now[place];
    if (isBack) {
      return undoneSettings(kept, before[place], after[place]);
    }
    const had = settingsFor(kept?.type, before);
    return had
      ? undoneSettings(kept, had, settingsFor(kept.type, after))
      : kept;
  };
  const isWeightBack =
    isBack &&
    (now.stopFrom === after.stopFrom ||
      before.machine?.type !== after.machine?.type);
  return omitBy(
    {
      machine: settings('machine'),
      aside: settings('aside'),
      stopFrom: (isWeightBack ? before : now).stopFrom,
      asideStopFrom: (isBack ? before : now).asideStopFrom,
    },
    isUndefined,
  );
}

/**
 * What a stored brew was made with, as it has its shot back: whatever was there for another
 * one goes. With a method that was chosen since it is set aside, but for one that is known to
 * have the same kind of machine.
 */
function madeWith(
  before: BrewEntry,
  { draft, machine: now }: BrewEntry,
): Pick<BrewEntry, (typeof AT_MACHINE)[number]> {
  if (!differs('method_of_preparation', before.draft.values, draft.values)) {
    return pick(before, AT_MACHINE);
  }
  const machine = before.machine ?? before.aside;
  const stopFrom = before.machine ? before.stopFrom : before.asideStopFrom;
  return omitBy(
    machine?.type === now?.type
      ? { machine, stopFrom }
      : { aside: machine, asideStopFrom: stopFrom },
    isUndefined,
  );
}

type MachineSettings = IPreparationDeviceBrew | undefined;

/** What an entry has for a kind of machine, chosen or set aside. */
function settingsFor(
  type: IPreparationDeviceBrew['type'] | undefined,
  { machine, aside }: BrewEntry,
): MachineSettings {
  return [machine, aside].find((settings) => settings?.type === type);
}

/** One setting after the other, as an action seldom brings all of them. */
function undoneSettings(
  now: MachineSettings,
  before: MachineSettings,
  after: MachineSettings,
): MachineSettings {
  if (now?.type !== after?.type) {
    return now;
  }
  return before?.type !== after?.type || isEqual(now, after)
    ? before
    : {
        ...now,
        params: asBefore(
          now.params ?? {},
          before.params ?? {},
          after.params ?? {},
        ),
      };
}

function undoneDraft(
  now: BrewDraft,
  before: BrewDraft,
  after: BrewDraft,
): BrewDraft {
  const since = DRAFT_FIELDS.filter((field) => !isSame(field, now, after));
  // Method and grinder come first in the list, and the others go by them.
  const draft = DRAFT_FIELDS.reduce((next, field) => {
    // The weights of several beans come with the beans.
    const isOfBeans = isOfParts(field, next.values);
    const from = since.includes(isOfBeans ? 'bean_type' : field)
      ? [now, before]
      : [before];
    const found = from.find((one) => fits(field, one, next));
    return found
      ? withGrindOf(withFieldOf(next, field, found), found, [field])
      : withFieldOf(next, field, { values: emptied(field), origins: {} });
  }, now);
  const { brewed } = now.brewed === after.brewed ? before : now;
  const change = undoneChangeLine(now, before, after, since);
  return {
    ...omit(draft, ['brewed', 'change']),
    entry: before.entry,
    ...(brewed && { brewed }),
    ...(change && { change }),
  };
}

function isSame(field: DraftField, one: BrewDraft, other: BrewDraft): boolean {
  return (
    !differs(field, one.values, other.values) &&
    isSameOrigin(originOf(one, field), originOf(other, field))
  );
}

/** A grinder that was put right adds what a value was set for; nobody has entered that. */
function isSameOrigin(one: Origin, other: Origin): boolean {
  return one.grindOf && other.grindOf
    ? isEqual(one, other)
    : isEqual(omit(one, 'grindOf'), omit(other, 'grindOf'));
}

/**
 * Whether what stands in a field of `one` goes with the method and the grinder that the
 * brew has in the end. Accessories belong to their method, and a grind size that nobody
 * has typed only comes back beside the grinder that it was set for or stood beside.
 */
function fits(field: DraftField, one: BrewDraft, next: BrewDraft): boolean {
  if (field === 'method_of_preparation_tool') {
    return (
      one.values.method_of_preparation === next.values.method_of_preparation
    );
  }
  const grind = takenGrindFields(one).find((other) => other === field);
  if (!grind) {
    return true;
  }
  const { grindOf = one.values } = originOf(one, grind);
  return [one.values, grindOf].some(
    (ground) => groundKey(grind, ground) === groundKey(grind, next.values),
  );
}

/**
 * The last change after an undo. One that was made on what the action has left cannot be
 * taken back any more, and none can once the brew has started.
 */
function undoneChangeLine(
  now: BrewDraft,
  before: BrewDraft,
  after: BrewDraft,
  since: readonly DraftField[],
): DraftChange | undefined {
  const hasStarted = now.brewed && !after.brewed;
  const choseSince = now.change?.before !== after.change?.before;
  if (hasStarted || choseSince) {
    return undefined;
  }
  return before.change === after.change
    ? now.change
    : before.change && since.reduce(enteredSince, before.change);
}
