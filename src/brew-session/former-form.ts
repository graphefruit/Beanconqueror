import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from './brew-modes';
import type { BrewParts, BrewPartsListener } from './brew-parts';
import type { BrewProgress } from './brew-progress';
import type { BrewSession, BrewSessionOptions } from './brew-session';
import type { DeviceChange } from './device-watch';
import type { StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';
import type { SessionClock } from './session-clock';

/** What only the old form needs of a brew session. The file goes with that form. */

const NEW_BREW: BrewMode = {
  ...BREW_FORM,
  stopWeight: 'heldAtStart',
  tellsOfDevices: false,
};
const EDITED_BREW: BrewMode = { ...NEW_BREW, stored: STORED_BREW.stored };
const SERIES: BrewMode = { ...BARISTA_SERIES, tellsOfDevices: false };

/**
 * That of the old form, which learns only from its inputs what page it serves. The weight at
 * which a shot ends is typed there while the coffee flows, so that of the start counts.
 */
export function modeOfFormerForm(page: {
  readonly barista: boolean;
  readonly edits: boolean;
}): BrewMode {
  if (page.barista) {
    return SERIES;
  }
  return page.edits ? EDITED_BREW : NEW_BREW;
}

/** What only the old form gives its session. */
export interface FormerFormOptions extends BrewSessionOptions {
  /** The seconds of bloom and first drip as they stand in its fields, also of typed ones. */
  readonly marks: () => readonly number[];
  /**
   * The session has started, stopped or reset the clock, which no tick says. The form has the time
   * before the session goes by it, as with what the form does with the clock by itself.
   */
  readonly clockSetBySession: () => void;
  /**
   * Lays a message over the app, does the work once that is up, and takes it away after that. With
   * `secondsLeft` it counts down to the start, see `countsDown`.
   */
  readonly cover: (
    work: () => Promise<void>,
    secondsLeft?: number,
  ) => Promise<void>;
  readonly countsDown: (secondsLeft: number) => void;
  /**
   * Takes away what covers the app: two fingers of VoiceOver start a brew also under the message
   * that its machine is looked for. Only asked for where the scale could be tared, as ever.
   */
  readonly uncover: () => Promise<void>;
  /** Without the field of its time a form brews nothing, whatever asks for the start. */
  readonly showsTime: () => boolean;
  /** Somebody has entered the time that stands there, which the form takes by itself. */
  readonly timeIsEntered: () => boolean;
}

/** What a session cannot do yet. The old form does it by itself, with the parts of the session. */
type StillInForm = 'enterTime' | 'offers' | 'press';

/** What the old form still does of running a brew: the session tells it when. */
export interface FormerForm extends Omit<
  BrewPartsListener,
  | 'ends'
  | 'firstDrip'
  | 'reachable'
  | 'sensorStarts'
  | 'shotBegins'
  | 'shotStarted'
  | 'startsLate'
  | 'stopIsDue'
  | 'unreachable'
> {
  /** A device has come or gone, and the brew goes by that. */
  deviceFollowed(change: DeviceChange): void;
  /** The scale is set back, and the first weight on it starts the brew. */
  listensForWeight(): void;
  /** The brew is over and recorded no more. Its devices hear of that only after this. */
  stops(): void;
  /** It goes on, and all of its devices know. */
  goesOn(): void;
  /**
   * It was thrown away, and its devices are ready for the next one. The app stays covered until
   * the form is as well.
   */
  isSetBack(): Promise<void>;
}

/** The session as the old form has it: what it lends out goes into it step by step. */
export interface FormerFormSession extends Omit<BrewSession, StillInForm> {
  readonly mode: BrewMode;
  /** The timer of the old form shows a time in it that was taken over from the last brew. */
  readonly clock: SessionClock;
  readonly parts: BrewParts;
  /** The old form says there what happens to the brew, as long as that is done by it. */
  readonly progress: BrewProgress;
  /**
   * From then on it hears what its brew has to do, until the returned function is called. What the
   * user has to know it hears also after that.
   */
  follow(form: FormerForm): () => void;
  ignoreWeight(ignored: boolean): void;
  /** Somebody takes that time now. */
  mark(mark: 'bloom' | 'firstDrip'): void;
  /**
   * Resolves once the brew has begun or waits for its machine, or does not: see BrewStart.ask().
   * 'startNow' in the wait for the machine begins it without.
   */
  start(by: StartCause): Promise<void>;
  /** The first weight starts the brew. Resolves once the scale is ready for it. */
  waitForScale(): Promise<void>;
  /** For the first weight or for the machine, or takes a start back whose clock does not run yet. */
  stopWaiting(): void;
  /** Nothing, where the brew does not run: a machine goes on to report its end, also after "Done". */
  stop(cause: StopCause): void;
  /**
   * Goes on after a stop with the same recording, and starts no machine. Nothing beside a shot that
   * was loaded and cannot go on: its clock has not started, as `clock.status()` says.
   */
  resume(by: StartCause): void;
  /** Resolves once the devices are ready for the next brew, which can begin before that. */
  reset(): Promise<void>;
  /** Until its first start, wait or reset a stored brew is as it was stored, and no device has a part in it. */
  isAsStored(): boolean;
  /** Somebody has started, stopped or set the clock: its ticks the session hears by itself. */
  timeChanged(): void;
  /**
   * To call once the form has filled itself in. A stored brew leaves the devices alone. Resolves
   * whether the brew is still there then.
   */
  open(): Promise<boolean>;
  /**
   * To call as the form begins to close, for good: the timer of the scale stops then, not once the
   * form is gone. A stop is none of that, as the brew can go on.
   */
  leave(): void;
}
