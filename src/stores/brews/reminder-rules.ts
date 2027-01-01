import type { BrewReading } from '../../brew-session/brew-session';
import { storedNumber } from '../../classes/storedFields';
import type { DeepReadonly } from '../core/read-only';
import { isStoredObject } from '../core/stored-entry-fields';

/**
 * What the app says in a brew once a weight, a time or a flow is reached, as pure functions.
 * Nothing stops with it. The reminders belong to the brew, and a later one begins with them.
 */

export type ReminderWhen =
  /** That many grams before the target. */
  | { readonly at: 'target'; readonly before: number }
  /** In grams, or as a ratio to the dose. */
  | { readonly at: 'weight'; readonly grams?: number; readonly ratio?: number }
  | { readonly at: 'time'; readonly seconds: number }
  /** Less than that many grams per second, from that second on. */
  | { readonly at: 'lowFlow'; readonly below: number; readonly from: number };

export interface Reminder {
  readonly id: string;
  readonly name: string;
  readonly on: boolean;
  readonly when: ReminderWhen;
  readonly sound: boolean;
  readonly vibration: boolean;
}

/** As a brew stores them. Whoever has switched all of them off has some, too. */
export interface BrewReminders {
  /** The one at the target, which every brew can have. */
  readonly target: {
    readonly on: boolean;
    readonly before: number;
    readonly sound: boolean;
    readonly vibration: boolean;
  };
  readonly own: readonly Reminder[];
}

/** The id of the one at the target among the others. */
export const TARGET_REMINDER = 'target';
/** So many grams before the target it can be said at most. */
export const MOST_BEFORE = 10;

/** All of them as a list, that at the target first. */
export function allReminders({ target, own }: BrewReminders): Reminder[] {
  const { before, ...rest } = target;
  const when = { at: 'target', before } as const;
  return [{ id: TARGET_REMINDER, name: '', when, ...rest }, ...own];
}

export interface ReminderFacts {
  readonly reading: BrewReading;
  /** Grams; undefined without one. */
  readonly target?: number;
  readonly dose?: number;
  /** The user has the scale ignored: nothing is said by weight or flow then. */
  readonly ignored: boolean;
}

/** Which of them are due with this reading and were not before. */
export function dueReminders(
  reminders: readonly Reminder[],
  now: ReminderFacts,
  fired: ReadonlySet<string>,
): readonly Reminder[] {
  return reminders.filter(
    ({ id, on, when }) => on && !fired.has(id) && isReached(when, now),
  );
}

function isReached(
  when: ReminderWhen,
  { reading, target, dose, ignored }: ReminderFacts,
): boolean {
  const { seconds, counted, flow } = reading;
  if (when.at === 'time') {
    return seconds >= when.seconds;
  }
  if (ignored || counted === undefined) {
    return false;
  }
  switch (when.at) {
    case 'target':
      return target > 0 && counted > 0 && counted >= target - when.before;
    case 'weight': {
      const grams = when.grams ?? when.ratio * dose;
      return grams > 0 && counted >= grams;
    }
    case 'lowFlow':
      // Before anything lies on the scale nothing flows yet.
      return counted > 0 && seconds >= when.from && flow < when.below;
  }
}

/** Whether that is something of the kind, as it is stored with a brew; not whether any is on. */
export function hasReminders(stored: unknown): stored is object {
  return (
    isStoredObject(stored) &&
    (isStoredObject(stored['target']) ||
      (Array.isArray(stored['own']) && stored['own'].length > 0))
  );
}

/**
 * Those that a brew has stored, as far as they can be read: what a later version or a damaged
 * backup has in them is left out. Undefined where it has none, so that it does not count for a
 * later brew. Only to show and to work with, as a brew that is edited keeps what it has.
 */
export function remindersOf(brew: object): BrewReminders | undefined {
  const stored = (brew as { reminders?: unknown }).reminders;
  if (!hasReminders(stored)) {
    return undefined;
  }
  const { target, own } = stored as { target?: unknown; own?: unknown };
  const atTarget = isStoredObject(target) ? target : {};
  const before = storedNumber(atTarget['before']);
  return {
    target: {
      ...switchesOf(atTarget),
      before: before >= 0 && before <= MOST_BEFORE ? before : 0,
    },
    own: Array.isArray(own) ? own.flatMap(readReminder) : [],
  };
}

type Stored = DeepReadonly<Record<string, unknown>>;

function switchesOf(stored: Stored) {
  return {
    on: stored['on'] === true,
    sound: stored['sound'] === true,
    vibration: stored['vibration'] === true,
  };
}

function readReminder(stored: unknown): Reminder[] {
  if (!isStoredObject(stored)) {
    return [];
  }
  const { id, name } = stored as { id?: unknown; name?: unknown };
  const when = isStoredObject(stored['when'])
    ? readWhen(stored['when'])
    : undefined;
  return when && typeof id === 'string' && id !== ''
    ? [
        {
          id,
          name: typeof name === 'string' ? name : '',
          when,
          ...switchesOf(stored),
        },
      ]
    : [];
}

function readWhen(stored: Stored): ReminderWhen | undefined {
  const [grams, ratio, seconds, below, from] = [
    'grams',
    'ratio',
    'seconds',
    'below',
    'from',
  ].map((key) => Math.max(0, storedNumber(stored[key])));
  switch (stored['at']) {
    case 'weight':
      if (grams > 0) {
        return { at: 'weight', grams };
      }
      return ratio > 0 ? { at: 'weight', ratio } : undefined;
    case 'time':
      return seconds > 0 ? { at: 'time', seconds } : undefined;
    case 'lowFlow':
      return below > 0 ? { at: 'lowFlow', below, from } : undefined;
    default:
      return undefined;
  }
}
