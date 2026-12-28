import type { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from './brew-modes';
import type { BrewParts, BrewPartsListener, DeviceChange } from './brew-parts';
import type { BrewSession, BrewSessionOptions } from './brew-session';
import type { SessionClock } from './session-clock';
import type { WorkedBrew } from './worked-brew';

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
  /** Covers the app with the text of `key`, until it is called without one. */
  readonly coversUntilShot: (key: string | undefined) => void;
  /**
   * That of the method whose scale the app looks for: also of one that was stored without a
   * style, which the plan has none of, as the fields of the form have not.
   */
  readonly scaleStyle: () => PREPARATION_STYLE_TYPE | undefined;
  /** Without the field of its time a form brews nothing, whatever asks for the start. */
  readonly showsTime: () => boolean;
}

/** What the old form still does of running a brew: the session tells it when. */
export interface FormerForm extends Omit<
  BrewPartsListener,
  | 'busy'
  | 'ends'
  | 'firstDrip'
  | 'named'
  | 'notice'
  | 'reachable'
  | 'sensorStarts'
  | 'shotBegins'
  | 'shotStarted'
  | 'silent'
  | 'startsLate'
  | 'stopIsDue'
  | 'unreachable'
> {
  /** A device has come or gone, and the brew goes by that. */
  deviceFollowed(change: DeviceChange): void;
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

/**
 * The session as the old form has it: with what it lends out. The form says at `progress` what
 * happens to the brew, as long as that is done by it.
 */
export interface FormerFormSession extends BrewSession, WorkedBrew {
  readonly mode: BrewMode;
  /** The timer of the old form shows a time in it that was taken over from the last brew. */
  readonly clock: SessionClock;
  readonly parts: BrewParts;
  /**
   * From then on it hears what its brew has to do, until the returned function is called.
   */
  follow(form: FormerForm): () => void;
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
