import { isEqual, omit } from 'lodash';

import type {
  BrewEvent,
  Measured,
  Shot,
} from '../../brew-session/brew-session';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import { fieldsWith, storedOne } from './brew-choice-rules';
import { BrewDraft, EMPTY_VALUES } from './brew-draft';
import { isEntered } from './brew-draft-change-rules';
import type { BrewEntry, UndoStep } from './brew-entry';
import type {
  AskedSources,
  HeldEntry,
  HeldSources,
  InSession,
  NextHeld,
  Undos,
} from './brew-entry-held';
import { withImport } from './brew-entry-import-rules';
import {
  BrewWay,
  KeptEntry,
  OpenedEntry,
  openEntry,
} from './brew-entry-open-rules';
import {
  resumed,
  started,
  withoutChange,
  withoutShot,
} from './brew-entry-rules';
import { withoutPrefilled } from './brew-entry-source-rules';
import { thrownAway, undone } from './brew-entry-undo-rules';
import { isUnderWay } from './field-use-rules';
import {
  isChoiceGone,
  machineChoice,
  MachineSources,
  stepWithMachine,
  withMachine,
} from './machine-choice-rules';
import type { ShotImport } from './shot-import-rules';

/**
 * What can happen to a brew in its form as a whole, as pure functions: how it is opened and put
 * aside, what its session and its machine tell, and what can be taken back.
 */

const NO_TIME: ClockTime = { seconds: 0, milliseconds: 0 };

/** What a form holds before somebody has come to a brew by any way. */
export function nothingHeld(): HeldEntry {
  const entry: BrewEntry = {
    uuid: '',
    draft: { entry: 'new', values: EMPTY_VALUES, origins: {} },
    corrected: {},
    oneOfTwoCups: false,
    photos: { config: { uuid: '' }, attachments: [] },
    leftOut: [],
  };
  return {
    entry,
    opened: entry,
    undos: {},
    isOver: false,
    isChoiceGone: false,
  };
}

/** The brew that somebody comes to by this way; `uuid` is for a new one. */
export function opened(
  way: BrewWay,
  uuid: string,
  sources: AskedSources,
): NextHeld {
  const { held, ...next } = heldFrom(openedEntry(way, uuid, sources));
  return {
    ...next,
    held: way.by === 'kept' ? { ...held, keptAt: way.kept.at } : held,
  };
}

function openedEntry(
  way: BrewWay,
  uuid: string,
  sources: AskedSources,
): OpenedEntry {
  // Of a machine that is only looked for from now on nobody has heard.
  const unheard = { ...sources, told: { connected: undefined } };
  return openEntry(way, {
    ...sources.choice,
    uuid,
    curveOf: sources.curveOf,
    atMachine: (entry, draft) =>
      machineChoice(entry, draft, atMachine(draft, unheard)),
  });
}

function heldFrom({
  entry,
  opened: first,
  from,
  fromArchive,
  measured,
  time,
  undo,
}: OpenedEntry): NextHeld {
  return {
    held: {
      entry,
      opened: first,
      ...(from && { from }),
      ...(fromArchive && { fromArchive }),
      undos: undo ? { reset: undo } : {},
      isOver: false,
      isChoiceGone: false,
    },
    ...(measured && { session: { shot: { measured } } }),
    ...(time && { session: { time } }),
  };
}

/**
 * A brew that is put aside; of its clock only a time that somebody typed goes along. A shot cannot
 * wait: it goes along as one that was reset, which an undo can have back.
 */
export function keptAt(
  held: HeldEntry,
  at: number,
  { time, shot }: Pick<UndoStep, 'time' | 'shot'>,
): KeptEntry {
  const {
    entry,
    opened: first,
    from,
    fromArchive,
    undos: { reset },
  } = shot ? afterReset(held, shot) : held;
  return {
    entry,
    opened: first,
    ...(from && { from }),
    ...(fromArchive && { fromArchive }),
    ...(isEntered(entry.draft, 'brew_time') && { time }),
    ...(reset && { undo: omit(reset, 'imported') }),
    at,
  };
}

/** What the machine of a draft is asked with, whatever brew it is. */
export function atMachine(
  { values }: Pick<BrewDraft, 'values'>,
  { choice, faces, told, brewsOf }: AskedSources,
): MachineSources {
  const { method_of_preparation: uuid } = values;
  const method = storedOne(choice.methods, uuid) ?? { config: { uuid } };
  return { method, faces, told, index: choice.index, brewsOf };
}

/** The same for this brew: whether it is over counts, and what it began with. */
export function askedFor(
  { opened: first, from, isOver }: HeldEntry,
  draft: BrewDraft,
  sources: AskedSources,
): MachineSources {
  const isSameMethod =
    draft.values.method_of_preparation ===
    first.draft.values.method_of_preparation;
  return {
    ...atMachine(draft, sources),
    isOver,
    ...(from && isSameMethod && { from }),
  };
}

/**
 * The brew with what its machine has told by now. Nobody has entered that, so the entry as it
 * was opened takes it as well, and so does what can be taken back.
 */
export function withAnswer(held: HeldEntry, sources: AskedSources): HeldEntry {
  const { entry, undos } = held;
  const asked = askedFor(held, entry.draft, sources);
  const { reset, imported, emptied, anew } = undos;
  return {
    ...held,
    entry: withMachine(entry, asked),
    opened: withMachine(held.opened, asked),
    undos: {
      ...undos,
      ...(reset && { reset: { ...reset, ...stepWithMachine(reset, asked) } }),
      ...(imported && { imported: stepWithMachine(imported, asked) }),
      ...(emptied && { emptied: stepWithMachine(emptied, asked) }),
      ...(anew && {
        anew: {
          ...anew,
          ...givenUpWithAnswer(anew.held, sources),
          after: withMachine(anew.after, asked),
        },
      }),
    },
    isChoiceGone: held.isChoiceGone || isChoiceGone(entry, asked),
  };
}

/** It is asked for itself: it began with a brew of its own, and its shot can be over. */
function givenUpWithAnswer(
  givenUp: HeldEntry,
  sources: AskedSources,
): Pick<Undos['anew'], 'held' | 'before'> {
  const held = withAnswer(givenUp, sources);
  return { held, before: held.entry };
}

/** What a brew becomes with what its session tells. */
export function afterEvent(
  held: HeldEntry,
  event: BrewEvent,
  measured: Measured,
): HeldEntry {
  switch (event.kind) {
    // Once the time counts from 0 again, a mark that was corrected by then means nothing.
    case 'started':
    case 'countsAnew':
      return {
        ...held,
        entry: started(withoutImport(held)),
        undos: {},
        isOver: false,
      };
    case 'stopped':
      return { ...held, isOver: true };
    case 'resumed':
      return { ...held, entry: resumed(held.entry, measured), isOver: false };
    case 'reset':
      return afterReset(held, event.shot);
    default:
      return held;
  }
}

/** A scale can start the next brew where an imported shot lies: nothing of that is left in it. */
function withoutImport({ entry, undos: { imported } }: HeldEntry): BrewEntry {
  return imported ? undone(entry, imported) : entry;
}

/** Without a shot only a wait is over, or a time that was typed: an older shot can still be had. */
function afterReset(held: HeldEntry, shot: Shot | undefined): HeldEntry {
  const { entry, undos } = held;
  if (!shot) {
    return { ...held, entry: withoutShot(entry), isOver: false };
  }
  const { imported, ...others } = undos;
  const step = thrownAway(entry, shot, imported);
  return {
    ...held,
    entry: step.after,
    undos: { ...others, reset: { ...step, ...(imported && { imported }) } },
    isOver: false,
  };
}

/** "Empty": the brew without all that was filled in; a second time there is nothing to empty. */
export function withEmptied(held: HeldEntry): NextHeld {
  const { entry, undos } = held;
  const emptied = withoutPrefilled(entry);
  if (isEqual(emptied.draft, entry.draft)) {
    return { held };
  }
  // The choice before it is not the last step any more.
  const after = withoutChange(emptied);
  return {
    held: {
      ...held,
      entry: after,
      undos: { ...undos, emptied: { before: entry, after } },
    },
  };
}

/** What lies there now, for an undo: a shot, or only the time that somebody has typed. */
function inSession({
  now,
  shot,
}: HeldSources): Pick<UndoStep, 'shot' | 'time'> {
  return shot ? { shot } : { time: now.measured.time };
}

/** "Start anew": the brew is given up for a new one, with the shot that lies there. */
export function begunAnew(
  held: HeldEntry,
  uuid: string,
  sources: HeldSources,
): NextHeld {
  const { held: next } = opened({ by: 'new' }, uuid, sources);
  const anew = {
    before: held.entry,
    after: next.entry,
    ...inSession(sources),
    held,
  };
  return {
    held: { ...next, undos: { anew } },
    session: { time: NO_TIME },
  };
}

/**
 * A shot that is taken over from the machine, in the place of one that was before; `bean` is the
 * one that the machine names.
 */
export function withShotTaken(
  held: HeldEntry,
  shot: ShotImport,
  bean: string | undefined,
  sources: HeldSources,
): NextHeld {
  const { choice, faces } = sources;
  const { entry, undos } = held;
  const shown = fieldsWith(entry.draft.values, choice);
  const { step, loaded } = withImport(entry, shot, {
    faces,
    ...(bean && { bean }),
    milliseconds: choice.settings.brew_milliseconds,
    hasFirstDrip: shown.includes('coffee_first_drip_time'),
    inSession: inSession(sources),
    ...(undos.imported && { earlier: undos.imported }),
  });
  return {
    held: {
      ...held,
      entry: step.after,
      undos: { ...undos, imported: step },
      isOver: true,
    },
    session: { shot: loaded },
  };
}

/** What "Undo" leaves of a brew; undefined where there is nothing to take back, or not now. */
export function takenBack(
  held: HeldEntry,
  what: keyof Undos,
  { now }: Pick<HeldSources, 'now'>,
): NextHeld | undefined {
  const { reset, imported, emptied, anew } = held.undos;
  switch (what) {
    case 'reset':
      return reset && withShotBack(held, reset);
    case 'imported':
      return imported && withoutShotTaken(held, imported);
    case 'emptied':
      return emptied && withValuesBack(held, emptied);
    case 'anew':
      // It has a bean, a method and a machine of its own.
      return isUnderWay(now) ? undefined : anew && withBrewBack(held, anew);
  }
}

/** A shot that was taken over since goes first, or its time would stay in the other one. */
function withShotBack(
  held: HeldEntry,
  { imported, ...step }: Undos['reset'],
): NextHeld {
  const others = omit(held.undos, ['reset', 'imported']);
  return {
    held: {
      ...held,
      entry: undone(withoutImport(held), step),
      undos: { ...others, ...(imported && { imported }) },
      isOver: true,
    },
    session: { shot: step.shot },
  };
}

function withoutShotTaken(held: HeldEntry, step: UndoStep): NextHeld {
  const { shot, time = NO_TIME } = step;
  return {
    held: {
      ...held,
      entry: undone(held.entry, step),
      undos: omit(held.undos, 'imported'),
      isOver: shot !== undefined,
    },
    session: shot ? { shot } : { time },
  };
}

function withValuesBack(held: HeldEntry, step: UndoStep): NextHeld {
  return {
    held: {
      ...held,
      // The choice before them was not the last step any more.
      entry: withoutChange(undone(held.entry, step)),
      undos: omit(held.undos, 'emptied'),
    },
  };
}

/** A shot that the new one has taken over since goes first, or it would lie in the other one. */
function withBrewBack(
  held: HeldEntry,
  { held: givenUp, ...step }: Undos['anew'],
): NextHeld {
  const { imported } = held.undos;
  const { held: now, session } = imported
    ? withoutShotTaken(held, imported)
    : { held };
  const after = undone(now.entry, step);
  const { shot, time } = step;
  return {
    held: { ...givenUp, entry: after },
    ...(session && { session }),
    ...(shot ? { session: { shot } } : clockAfter(now.entry, after, time)),
  };
}

/** Whether a brew time that somebody has typed has no field any more. */
export function isTimeDropped(before: BrewDraft, after: BrewDraft): boolean {
  return isEntered(before, 'brew_time') && !isEntered(after, 'brew_time');
}

/**
 * It lies in the clock and not in the draft: it comes back with its field and goes with it. One
 * that was typed since stays.
 */
export function clockAfter(
  { draft: before }: BrewEntry,
  { draft: after }: BrewEntry,
  time: ClockTime | undefined,
): { readonly session?: InSession } {
  if (isTimeDropped(before, after)) {
    return { session: { time: NO_TIME } };
  }
  return time && isTimeDropped(after, before) ? { session: { time } } : {};
}
