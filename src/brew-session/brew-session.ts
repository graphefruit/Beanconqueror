import type { Signal } from '@angular/core';

import type { Observable } from 'rxjs';

import type { BrewFlow } from '../classes/brew/brewFlow';
import type { Move2Params } from '../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import type { IMeticulousParams } from '../interfaces/preparationDevices/meticulous/iMeticulousParams';
import type { ISanremoYOUParams } from '../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { StopProgram } from '../stores/preparations/stop-weight-rules';
import type { BrewMode } from './brew-modes';
import type { ChartSink } from './flow-recorder';
import type { XeniaChoice } from './machines/xenia';
import type { SilentDevice } from './rules/deviceSilenceHint';
import type { LagLesson } from './rules/lag-lesson';
import type { StopCause } from './rules/machine-stop-rules';
import type { MeasureSources, Suppliers } from './rules/measure-sources';
import type { StartCause } from './rules/start-rules';
import type { ClockTime } from './rules/timer-status';
import type { SessionClock } from './session-clock';

/**
 * What devices and clock have measured of this brew. Nothing that somebody typed is in
 * it, but for a time given to enterTime(), as the clock goes on from that. Grams,
 * degrees, seconds.
 */
export interface Measured {
  /**
   * Once it has stopped, or as it was loaded; a running brew is read from the clock.
   */
  readonly time?: ClockTime;
  readonly bloom?: ClockTime;
  readonly firstDrip?: ClockTime;
  /** What was poured in: the scale of every brew but an espresso. */
  readonly water?: number;
  /** What came out: the scale of an espresso, or the second cell. */
  readonly beverage?: number;
  /**
   * Told by the machine as the shot begins: the temperature it is set to, the name of
   * its profile.
   */
  readonly temperature?: number;
  readonly profile?: string;
}

/** What the app holds to end a shot at a weight. */
export interface WeightStop {
  readonly grams: number;
  readonly by: 'machine' | 'webhook';
}

/**
 * A shot that is over. It stays as it is when the session is reset or ends; after
 * "Resume" its curve goes on in the same object, and the next 'stopped' brings the new
 * shot.
 */
export interface Shot {
  readonly measured: Measured;
  /**
   * The curve in the format of the graph files; without samples where nothing measured.
   */
  readonly flow: BrewFlow;
  /** Grams per second, over the seconds in which something flowed. */
  readonly averageFlow: number;
  /**
   * Null for a stored or an imported one, and as long as it runs. One that was thrown
   * away keeps it, so it can go on once load() has brought it back, unless the scale that
   * has weighed it was set back since: offers() says so. A reset of a running brew counts
   * as 'button'.
   */
  readonly stoppedBy: StopCause | null;
  /** Milliseconds since 1970. */
  readonly beganAt?: number;
  /**
   * The same. After load() the pause before "Resume" counts from here, or the marks of
   * the graph would be wrong.
   */
  readonly endedAt?: number;
  /** Who has measured it, for the note of the devices. */
  readonly suppliers?: Suppliers;
  /** Its program, where the machine has named one that counts. */
  readonly program?: StopProgram;
  /** What the app was to stop it at. */
  readonly target?: WeightStop;
  /**
   * For the note of the brew, a line each. A line can still change: that the machine
   * did not take the order.
   */
  readonly machineNotes: readonly string[];
  /**
   * What it teaches about the lag. To store with 'stopped' alone, which brings it once: the
   * shot keeps it afterwards, in state(), in 'reset' and where it is loaded again.
   */
  readonly lesson?: LagLesson & { readonly of: 'machine' | 'webhook' };
}

/**
 * A stored, imported or thrown away shot, or only its time. What is missing counts as
 * none.
 */
export type LoadedShot = Partial<Shot> & Pick<Shot, 'measured'>;

/**
 * All that is measured at one moment, before the brew as well. A value that nothing sends
 * now is left out: show "–". Outside of a shot nobody tells that of a Xenia, and that of a
 * Sanremo YOU only once a brew has opened its connection.
 */
export interface BrewReading {
  /** Of the clock of the brew, whole. */
  readonly seconds: number;
  /**
   * As its supplier shows it. One that has ended the brew is told only where the brew is
   * stored with it: that of a cup that was lifted leaves the one before. What a brew that
   * is over weighs is in its shot, as this and `counted` can be another weight.
   */
  readonly weight?: number;
  /**
   * The last weight that the brew has taken. Bar and ratio of a live view rest on it, and
   * hints and what is said go by it. It stays while the user ignores the scale and while a
   * reading is refused, as that of a lifted cup. Left out before the shot begins and while
   * nobody weighs the brew.
   */
  readonly counted?: number;
  /** Grams per second. */
  readonly flow?: number;
  readonly averageFlow?: number;
  /** Of the second cell. */
  readonly secondWeight?: number;
  readonly secondFlow?: number;
  /** Bar. */
  readonly pressure?: number;
  /** Degrees Celsius. */
  readonly temperature?: number;
  /** What lies on the scale, whoever weighs the brew: beans are weighed there, too. */
  readonly onScale?: number;
}

/** Where the brew stands. What only one phase has can only be read in that phase. */
export type BrewState =
  /** Also between two shots of the barista mode, which its machine begins. */
  | { readonly phase: 'before' }
  /**
   * 'scale': the first weight starts it. 'machine': its report does; the clock runs
   * meanwhile, in case none comes.
   */
  | { readonly phase: 'waiting'; readonly for: 'scale' | 'machine' }
  /**
   * From the tap to the first second: the scale is tared, the delay of the settings
   * runs. No machine has been told anything yet, and none is once the start is taken
   * back.
   */
  | { readonly phase: 'starting' }
  | {
      readonly phase: 'running';
      readonly startedBy: StartCause;
      readonly weightIgnored: boolean;
      readonly program?: StopProgram;
    }
  /**
   * It stands, whatever has stopped it, or it was loaded; offers() says whether it can
   * go on or begin anew.
   */
  | { readonly phase: 'done'; readonly shot: Shot };

/** All that a screen can ask of a brew. What offers() does not hold does nothing. */
export type BrewAction =
  /** Only this, and 'startNow' in a wait for the scale, ever starts a machine. */
  | 'start'
  /**
   * In place of 'start' where the shot is started at the machine and the brew begins
   * with its report.
   */
  | 'waitForMachine'
  | 'waitForScale'
  /**
   * Ends a wait: for the scale as a tap on "Start" does, for the machine without it.
   */
  | 'startNow'
  /**
   * Ends a wait, or takes back a start whose clock does not run yet: the brew has not
   * begun, no machine was told.
   */
  | 'stopWaiting'
  | 'finish'
  /** Goes on with the same recording and starts no machine. */
  | 'resume'
  /**
   * Throws away what was measured, in every phase. A brew that runs is ended first, at
   * its machine too.
   */
  | 'reset'
  | 'tare'
  | 'ignoreWeight'
  | 'countWeight'
  | 'bloom'
  | 'firstDrip'
  /** Only for a sensor that can: a Bookoo and a CoffeeSensor cannot. */
  | 'zeroPressure';

/**
 * The user has to wait: `key` is the text to show, `secondsLeft` that of the delay
 * before the start. In 'before' 'machine' says that the one of the method is still
 * looked for: until it has answered, no start is offered.
 */
export interface BrewBusy {
  readonly why: 'scale' | 'delay' | 'machine';
  readonly key?: string;
  readonly secondsLeft?: number;
}

/**
 * Told in the order in which it happens, and only once the reading or tick that has
 * caused it is done: by then state(), measured() and the shot are whole. 'waiting' and
 * 'started' alone come before the devices are told, as the live view has to open before
 * the first tick; state() has the new phase by then, too. Who listens may press
 * anything: it is done once all that was going on is through, so after 'started' also
 * the start at the machine.
 */
export type BrewEvent =
  /** A wait begins; the clock of a wait for the machine has not ticked yet. */
  | { readonly kind: 'waiting'; readonly for: 'scale' | 'machine' }
  /**
   * The brew begins; its clock has not ticked yet. After a wait for the machine `by` is who has
   * ended that, or who had asked for the start where the machine is out of reach: see
   * countsFromZero() for what becomes of the time then.
   */
  | {
      readonly kind: 'started';
      readonly by: StartCause;
      readonly waitedFor?: 'scale' | 'machine';
    }
  /**
   * The machine has told that the shot of this brew begins only now: the time counts
   * from 0 again.
   */
  | { readonly kind: 'countsAnew' }
  | { readonly kind: 'stopped'; readonly shot: Shot }
  | { readonly kind: 'resumed' }
  /**
   * `shot` is what was thrown away; load() brings it back. A brew that ran or was done
   * always has one, also where only its time was measured. Undefined after a wait, and
   * for a time typed before the start: keep an older one.
   */
  | { readonly kind: 'reset'; readonly shot?: Shot }
  | {
      readonly kind: 'marked';
      readonly mark: 'bloom' | 'firstDrip';
      readonly at: ClockTime;
      readonly by: 'user' | 'scale';
    }
  /** 'scale': with its own button. An amount that was weighed is 0 g in measured() by then. */
  | { readonly kind: 'tared'; readonly by: 'app' | 'scale' }
  /**
   * Somebody pressed it at the scale, whose timer is at 0 already: ask, and with a yes
   * press('reset').
   */
  | { readonly kind: 'resetAtScale' }
  /**
   * The time that stands there has to be reset first, as a device or the machine counts
   * from 0.
   */
  | {
      readonly kind: 'startRefused';
      readonly why: 'lockedByDevice' | 'lockedByMachine';
    }
  /**
   * Told once; silent() has it for as long as it lasts. `hint` is the key of the text.
   */
  | {
      readonly kind: 'silent';
      readonly device: SilentDevice;
      readonly name: string;
      readonly hint: string;
    }
  /** Something of the machine that the user has to know; the key of its text. */
  | {
      readonly kind: 'notice';
      readonly key: string;
      readonly tone: 'toast' | 'dialog';
    };

export interface BrewSession {
  readonly state: Signal<BrewState>;
  readonly offers: Signal<ReadonlySet<BrewAction>>;
  /**
   * Once a second at most while the brew runs, in 'done' only with 'resume', 'reset',
   * load() or enterTime(). In both also at once where somebody tares the scale with its own
   * button: an amount that was weighed counts from 0 g again.
   */
  readonly measured: Signal<Measured>;
  /**
   * `seconds` changes once a second; ticks$ up to a hundred times, for a view that
   * writes milliseconds itself.
   */
  readonly clock: Pick<
    SessionClock,
    'status' | 'seconds' | 'now' | 'elapsed' | 'ticks$'
  >;
  /**
   * Who delivers each value, who of them is away, whether the machine has been so since
   * before the brew, and who is connected but not used, with the reason.
   */
  readonly sources: Signal<MeasureSources>;
  /** Connected devices that send nothing, each with the key of its hint. */
  readonly silent: Signal<Readonly<Partial<Record<SilentDevice, string>>>>;
  /**
   * Where the app ends the shot: before the start as set, then as held, and once it is
   * over as it was at the stop, whatever is set for the next one. Null where nothing does.
   */
  readonly stopsAt: Signal<WeightStop | null>;
  readonly busy: Signal<BrewBusy | null>;
  /**
   * There is a curve to draw. Whether something would be lost, shotSoFar() says: a time
   * alone has no curve.
   */
  readonly hasData: Signal<boolean>;
  readonly readings: {
    /** For a view that opens in the middle; `changes$` tells only what comes. */
    readonly latest: () => BrewReading;
    /**
     * One for each reading of a device and each full second, and one a second for a machine
     * whose shot is still to come. Never put it into a signal.
     */
    readonly changes$: Observable<BrewReading>;
  };
  readonly events$: Observable<BrewEvent>;
  press(action: BrewAction): void;
  /**
   * Somebody typed the time into the clock, which goes on from there. In 'done' it
   * corrects the time of the shot.
   */
  enterTime(time: ClockTime): void;
  /**
   * Somebody has emptied the field of the first drip: the scale finds it anew. Where that
   * does not look for it nothing happens, so its button does not come back.
   */
  clearFirstDrip(): void;
  /**
   * Shows a shot in place of the recorded one, or none: back to 'before', time 0. Tells
   * no device anything. False, and nothing happens, while a brew waits, starts or runs, and
   * in a series, whose machine can begin the next shot at any time.
   */
  load(shot: LoadedShot | undefined): boolean;
  /**
   * What there is so far, also of a brew that runs, or only a time. Undefined where
   * nothing was measured or loaded.
   */
  shotSoFar(): Shot | undefined;
  /**
   * For "Save": ends what waits or runs, takes back what starts, and gives the shot, if
   * there is one.
   */
  endForSaving(): Shot | undefined;
  /**
   * The app has tared the scale with something on it, so a vessel there no longer
   * weighs in.
   */
  taredWithLoad(): boolean;
}

/**
 * All that is chosen at the machine, whole and with the kind of machine it is for: `type`
 * and `params` are those of Brew.preparationDeviceBrew. What is chosen for another kind
 * than the connected one counts as nothing chosen. MachineChoice is what the rules read
 * of it.
 */
export type ChosenAtMachine =
  | {
      readonly type: PreparationDeviceType.SANREMO_YOU;
      readonly params: Readonly<ISanremoYOUParams>;
    }
  | {
      readonly type: PreparationDeviceType.METICULOUS;
      readonly params: Readonly<IMeticulousParams>;
    }
  | {
      readonly type: PreparationDeviceType.XENIA;
      readonly params: Readonly<XeniaChoice>;
    }
  | {
      readonly type: PreparationDeviceType.MOVE2;
      readonly params: Readonly<Move2Params>;
    };

/**
 * What the user has set, as far as it runs the brew. Asked whenever it is needed, so it
 * reads signals.
 */
export interface BrewPlan {
  /** Undefined until a method is chosen. */
  readonly style: PREPARATION_STYLE_TYPE | undefined;
  /**
   * Undefined without a machine, and for one whose shots are only imported: then none is
   * read or started. A stored brew can have settings of another kind than its method has by
   * now; hand out new ones of the connected kind then. The weight to stop at counts at once in a
   * brew that runs, so hand out another one only when its field is left: "3" of "36" would stop
   * the shot.
   */
  readonly choice?: ChosenAtMachine;
  /** Grams; an espresso ends by itself only above it. */
  readonly dose: number;
  /**
   * Grams, 0 for none; the webhook stops there. What was typed, never what was
   * measured.
   */
  readonly beverage: number;
  /** Its field is shown, and nobody has entered a time there for this brew. */
  readonly wants: { readonly bloom: boolean; readonly firstDrip: boolean };
  /**
   * One of the two cups of an espresso stands on the scale, so its weight counts twice.
   */
  readonly oneOfTwoCups: boolean;
}

/** The machine of the method as it is connected now. */
export interface MachineConnection {
  readonly type: PreparationDeviceType;
  /**
   * Undefined from the turn in which its method is chosen until the first search is over,
   * with all that a start depends on, as the profiles of a Meticulous. False while it is out
   * of reach, also while it is looked for again.
   */
  readonly connected: boolean | undefined;
  /**
   * There from the first answer on, or from "Connect again", also while `connected` is false.
   * A start then goes to it and tells when it fails. Undefined during the first search and
   * after one in vain.
   */
  readonly driver: PreparationDevice | undefined;
  /**
   * Seconds the coffee runs on after a stop of this program of a Sanremo YOU, as set or as
   * learned: to be asked only where there is a `driver`, which knows the learned ones. The
   * other machines have one lag, which their part asks the driver for.
   */
  readonly lag: (program: StopProgram) => number;
}

/** What happens to the machine. Whether one is there, and in reach, says `connection` alone. */
export type MachineMoment =
  /**
   * The first search has found it, and its driver is about to be there. After "Connect
   * again" the driver is there without this moment.
   */
  | { readonly kind: 'comes'; readonly type: PreparationDeviceType }
  /**
   * A series of shots can listen to it: told each time that a search has found it, once
   * `connected` says so. A single brew goes by `connected` alone: the form of before tells
   * this only for the barista mode and when another mode is chosen.
   */
  | { readonly kind: 'ready' }
  /** Its driver is about to be given back, also one that has never answered. */
  | { readonly kind: 'goes' };

/** From whoever connects the machine of the method. */
export interface MachineAtHand {
  /** Undefined where the method has no machine. */
  readonly connection: Signal<MachineConnection | undefined>;
  /**
   * Told at once, 'comes' and 'goes' before the driver changes hands: what listens to the
   * machine has to end by then.
   */
  readonly moments$: Observable<MachineMoment>;
}

/**
 * The profiles, scripts or places of a machine by what a brew stores of them, each with its
 * name.
 */
export type MachineNames = ReadonlyMap<string | number, string>;

/** The machine of a method as `MachineConnections` connects it: what a screen shows of it. */
export interface MachineOfMethod extends MachineAtHand {
  /**
   * What can be chosen at it, known in the turn in which it counts as connected. Undefined as
   * long as nobody knows that: before it has answered, also after "Connect again", where it
   * has answered without it, and for a kind of machine that has nothing to choose. A Sanremo
   * YOU has places only with YOUmod, which can show later; one whose profile nobody knows is
   * left out, though it can be chosen.
   */
  readonly names: Signal<MachineNames | undefined>;
  /**
   * It answers, but is switched off. Only a Sanremo YOU tells that, whose module in the
   * network stays on.
   */
  readonly isOff: Signal<boolean>;
  /** Also again; only once that is over does `connection` say how it went. */
  readonly isLookedFor: Signal<boolean>;
  /**
   * "Connect again": a new search, at the address that is stored now. The machine of before
   * goes, so offer it only where no brew runs. Does nothing while it is looked for.
   */
  connectAgain(): void;
}

export interface BrewSessionOptions {
  /**
   * Fixed for as long as the session is open: the page knows it, never an input. See
   * STORED_BREW.
   */
  readonly mode: BrewMode;
  readonly plan: () => BrewPlan;
  readonly machine?: MachineAtHand;
  /**
   * What the graphs are drawn from: a FlowSeriesBuffer. Without it nothing is drawn.
   */
  readonly chart?: ChartSink;
}
