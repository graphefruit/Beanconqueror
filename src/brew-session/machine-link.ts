import { computed } from '@angular/core';

import { Subscription, timer } from 'rxjs';

import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { BrewMode } from './brew-modes';
import type { MachineConnection } from './brew-session';
import type {
  BrewMachine,
  MachineFrame,
  MachineListener,
} from './machines/brew-machine';
import { machineFor, type BrewAtMachine } from './machines/machine-for';
import { mayBrewOn } from './machines/shot-stop';
import { chosenMachine } from './rules/machine-capabilities';
import {
  machineStopFor,
  type BrewAtItsEnd,
  type MachineStopCause,
  type StopCause,
} from './rules/machine-stop-rules';
import {
  countsFromTap,
  shotStart,
  startAtMachine,
  type StartAtMachine,
  type StartCause,
} from './rules/start-rules';

/** What a link asks the brew; never while it is made, as the form fills itself in later. */
export interface MachineLinkOptions extends Omit<
  BrewAtMachine,
  'barista' | 'notice'
> {
  /** See MachineAtHand. */
  readonly connection: () => MachineConnection | undefined;
  readonly mode: Pick<BrewMode, 'shots' | 'stopWeight'>;
  /** It waits for a shot that somebody starts at the machine; its clock runs already. */
  readonly awaitsShot: () => boolean;
  /** From its start to its stop, also in that wait. */
  readonly records: () => boolean;
  /** Grams in the cup by now. */
  readonly cup: () => number;
  /** The time of the brew, as a line of its note begins. */
  readonly time: () => string;
  /** How such a line ends where the machine did not take the order. */
  readonly failed: () => string;
  readonly log: (line: string) => void;
}

/** What the brew makes of its machine. All of it is told in the turn in which it happens. */
export interface MachineLinkListener {
  frame(machine: BrewMachine, frame: MachineFrame): void;
  /**
   * A shot runs, the first since the brew listens or another one, which goes into the same
   * graph. The end of the one before says nothing about it.
   */
  shotStarted(isFirst: boolean): void;
  /**
   * The times of the brew begin with this shot. Not told where somebody has begun the brew
   * by hand: what was timed and weighed in that stays, and the machine only joins it.
   *
   * @param wasToCome the machine was there and stood until now, so nothing that was
   *   measured before belongs to the shot
   */
  shotBegins(wasToCome: boolean): void;
  /** The name of its profile, once for each brew. */
  profile(name: string): void;
  shotEnded(): void;
  /** See MachineListener. */
  startsLate(): Promise<boolean>;
  /** No report is to be waited for: the brew goes on from the tap, with what stands beside it. */
  unreachable(type: PreparationDeviceType): void;
  /** It answers after all, and what was measured in its place is out of the brew again. */
  reachable(): void;
  /** It does not answer. What it has measured last is none of now, until there is a frame again. */
  lost(): void;
  /** It has not taken the last stop, or its shot was over by then: that has ended nothing. */
  stopTookNothing(): void;
  /** The user has to wait for the shot, as the text of `key` says; undefined once that is over. */
  busy(key: string | undefined): void;
  /** Something that the user has to know, also once the brew is over; the key of its text. */
  notice(key: string, tone: 'toast' | 'dialog'): void;
}

/** What a brew knows of the stops that it has sent to its machine in one recording. */
interface SentStops {
  /** It was told to stop since the brew began or last went on. */
  isTold: boolean;
  /** It was told so before the brew went on, which starts nothing there. */
  wasToldBefore: boolean;
  /** It has not answered yet what became of its stop. */
  isUnderWay: boolean;
  /** The weight that has stopped it; 0 before that, and when it did not take the stop. */
  atWeight: number;
}

const NO_STOPS: Readonly<SentStops> = {
  isTold: false,
  wasToldBefore: false,
  isUnderWay: false,
  atWeight: 0,
};

/**
 * The machine of one brew: the part that uses it, the start and the stops that the brew
 * sends it, how long the brew listens to it and what it takes from the reports. Nothing
 * else in a brew does any of that.
 *
 * Another machine can be connected while the brew is open. Whoever runs the brew leaves
 * the one before as its driver is about to go, see MachineAtHand.
 */
export class MachineLink {
  /** As the rules ask for it: who starts the shot, who ends it, and what it measures. */
  public readonly chosen = computed(() =>
    chosenMachine(this.options.connection(), this.options.choice()),
  );

  private used:
    | { readonly driver: object; readonly part: BrewMachine | undefined }
    | undefined;
  private endListening: (() => void) | undefined;
  /** It has told what it measures since the brew listens. */
  private hasMeasured = false;
  private sendsStart = false;
  /** The brew has the name of the profile of its shot. */
  private isNamed = false;
  private isBusy = false;
  /** The user knows that the machine is away; a brew says it once, until its reset. */
  private isAwayTold = false;
  /** One array for each recording: a line that comes after its reset is in no other. */
  private lines: string[] = [];
  /** One object for each recording: an answer that comes after its reset counts for no other. */
  private stops: SentStops = { ...NO_STOPS };
  /**
   * Closed once the brew was left: it starts no machine from then on, listens to none and
   * hands none the weight of its cup. The answer to a stop still comes after that.
   */
  private readonly life = new Subscription();

  constructor(
    private readonly options: MachineLinkOptions,
    private readonly brew: MachineLinkListener,
  ) {}

  /**
   * What uses the connected machine, made anew for each driver. Undefined without one, and
   * for one whose shots are only imported.
   */
  public part(): BrewMachine | undefined {
    const { choice, connection, mode } = this.options;
    // Another method takes away what is chosen before its machine goes.
    const driver = choice() && connection()?.driver;
    if (!driver) {
      return undefined;
    }
    if (this.used?.driver !== driver) {
      const part = machineFor(connection, {
        ...this.options,
        barista: mode.stopWeight === 'ofProgram',
        notice: (key) => this.brew.notice(key, 'toast'),
      });
      this.used = { driver, part };
    }
    return this.used.part;
  }

  /**
   * A brew begins, whose machine was told nothing yet: what this start means there. begin()
   * sends it, once scale and sensors have begun.
   */
  public prepareStart(cause: StartCause): StartAtMachine {
    this.forgetStops();
    this.isNamed = false;
    const start = startAtMachine(cause, shotStart(this.chosen()));
    this.sendsStart = start === 'sent';
    return start;
  }

  /** The brew has begun. One of a series listens already, as the shot has begun it. */
  public begin(): void {
    const machine = this.part();
    if (!machine || this.life.closed) {
      return;
    }
    const { log } = this.options;
    log(`Brew begun, start sent to its machine: ${this.sendsStart}`);
    // First the listening: YOUmod has to hear before the shot that the app stops it.
    if (!this.isOfSeries()) {
      this.listen();
    }
    if (this.sendsStart) {
      machine.start().catch((error) => log(`The shot did not start: ${error}`));
    }
  }

  /**
   * The brew goes on, which starts nothing at its machine: one that was told to stop stands,
   * as far as the app knows. The brew reads on, and none of its times begins anew.
   */
  public resume(): void {
    const { stops } = this;
    stops.wasToldBefore ||= stops.isTold;
    stops.isTold = false;
    if (!this.isOfSeries()) {
      this.listen(true);
    }
  }

  /** A series hears its machine between two shots as well, as the next begins there. */
  public listenBetweenShots(): void {
    if (this.isOfSeries()) {
      this.listen();
    }
  }

  /** From then on the brew takes nothing more of what the machine reports. */
  public leave(): void {
    this.endListening?.();
    this.endListening = undefined;
    this.endBusy();
  }

  /**
   * The recording is thrown away, or another shot takes its place, and with it goes what the machine
   * was told in it. The brew listens on until leave().
   */
  public forget(): void {
    this.forgetStops();
    this.lines = [];
    this.isAwayTold = false;
  }

  /**
   * The clock of the brew runs, but its shot does not: the app waits for the report of the
   * machine, or the start still waits for the stop of the shot before. What is weighed by
   * then is no coffee.
   */
  public shotIsToCome(): boolean {
    return this.options.awaitsShot() || this.part()?.startWaits?.() === true;
  }

  /**
   * Whether the shot may be stopped at that weight now. A weight stops a shot once. "Resume"
   * starts no machine, so one that was told to stop stands after it. A machine that reports
   * its shots is stopped again only while it shows one: the same, as it has not taken the
   * stop, or one that somebody has started since. Of the others nobody knows. After "Done"
   * the weight stops them all the same, but none of them twice at the same one.
   */
  public mayStopAt(grams: number): boolean {
    const { isTold, wasToldBefore, isUnderWay, atWeight } = this.stops;
    if (isTold) {
      return false;
    }
    if (!wasToldBefore) {
      return true;
    }
    const machine = this.part();
    return machine?.runningShot
      ? !isUnderWay && machine.runningShot() !== undefined
      : grams > atWeight;
  }

  /** The shot has reached its weight. To be asked before: mayStopAt(). */
  public stopAt(grams: number): void {
    this.stops.atWeight = grams;
    this.stop('weightReached');
  }

  /**
   * The brew was stopped: so is its machine, unless its shot is over or was told to stop
   * before. One that the app has stopped then hears what is in the cup.
   */
  public brewStopped(cause: StopCause, atItsEnd: BrewAtItsEnd): void {
    const machine = this.part();
    const stop = machine && machineStopFor(cause, this.chosen(), atItsEnd);
    if (stop) {
      this.stop(stop);
    }
    if (machine && this.stops.isTold && this.options.hasWeighed()) {
      // The weight that has stopped the brew is recorded only after this.
      this.life.add(
        timer(0).subscribe(() => machine.finalWeight?.(this.options.cup())),
      );
    }
  }

  /**
   * The brew is thrown away while it runs, which nobody would stop at its weight any more. What is
   * in the cup by then teaches the machine nothing.
   */
  public brewThrownAway(): void {
    if (this.part()) {
      this.stop('brewOver');
    }
  }

  /**
   * What the machine was told in this recording, a line each. A line can still change: that
   * the machine did not take the order.
   */
  public get notes(): readonly string[] {
    return this.lines;
  }

  /** Those of a shot that is shown again, in the same array: a line of it can still change. */
  public takeNotes(lines: readonly string[]): void {
    this.lines = lines as string[];
  }

  /**
   * Stands for this one listening, undefined while there is none: what has waited for
   * something goes on only as long as it is the same.
   */
  public get listening(): object | undefined {
    return this.endListening;
  }

  /**
   * The brew listens, but the machine has told nothing yet of what it measures, as its shot does
   * not show: it is still to come, somebody has begun the brew without it, or the machine did
   * not take the start. Until then a view gets that of StandingReadings.
   */
  public awaitsReadings(): boolean {
    return this.endListening !== undefined && !this.hasMeasured;
  }

  /** The first drip fell that many seconds into the brew: a machine can have a script for it. */
  public firstDrip(seconds: number): void {
    this.part()
      ?.firstDrip?.(seconds)
      .catch((error) =>
        this.options.log(`The machine did not take the first drip: ${error}`),
      );
  }

  /** The brew is left: it starts no machine and listens to none any more, whatever is under way. */
  public dispose(): void {
    this.life.unsubscribe();
    this.leave();
    this.forgetStops();
  }

  /** Of the shots of its machine, which the brew records one after the other. */
  private isOfSeries(): boolean {
    return this.options.mode.shots === 'series';
  }

  /**
   * Listens until leave(), and only once however often it is called. A brew that is
   * `resumed` reads on: neither the machine nor its times begin anew.
   */
  private listen(resumed = false): void {
    this.leave();
    this.hasMeasured = false;
    const machine = this.life.closed ? undefined : this.part();
    this.endListening = machine?.listen(this.hear(machine, resumed), resumed);
  }

  /** What the reports of one listening mean for the brew. */
  private hear(machine: BrewMachine, resumed: boolean): MachineListener {
    const { brew, lines, stops } = this;
    const { awaitsShot } = this.options;
    // With a shot, or from the tap on.
    let begun = resumed;
    let isToCome = false;
    // The end that a stop from before "Resume" brings about is no news.
    let endIsKnown = resumed && stops.isUnderWay;
    const lost = () => {
      this.goAway();
      begun ||= countsFromTap({
        barista: this.isOfSeries(),
        waits: awaitsShot(),
        toCome: isToCome,
      });
    };
    return {
      frame: (frame) => this.takeFrame(machine, frame),
      awaitsShot: (key) => {
        isToCome = true;
        // In a wait for the machine the bar says so.
        if (key && !awaitsShot()) {
          this.isBusy = true;
          brew.busy(key);
        }
      },
      startsLate: () => brew.startsLate(),
      shotStarted: ({ profile }, key) => {
        endIsKnown = false;
        brew.shotStarted(!begun);
        // Another one in the same brew goes into its graph without a word.
        if (!begun) {
          begun = true;
          this.takeFirstShot(key, isToCome);
        }
        this.takeProfile(profile);
      },
      shotEnded: () => {
        if (!endIsKnown || !stops.isUnderWay) {
          brew.shotEnded();
        }
      },
      unreachable: () => {
        // One that goes on had its machine: no dialog lies over it.
        if (!resumed) {
          this.isAwayTold = true;
          brew.unreachable(machine.type);
          brew.notice(
            'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
            'dialog',
          );
        }
        lost();
      },
      reachable: () => {
        if (!this.isBegunByHand()) {
          brew.reachable();
        }
      },
      lost,
      notice: (key) => brew.notice(key, 'toast'),
      note: (line, taken) => this.note(lines, line, taken),
    };
  }

  private takeFrame(machine: BrewMachine, frame: MachineFrame): void {
    this.hasMeasured = true;
    this.brew.frame(machine, frame);
  }

  private takeFirstShot(key: string, wasToCome: boolean): void {
    this.endBusy();
    this.brew.notice(key, 'toast');
    if (!this.isBegunByHand()) {
      this.brew.shotBegins(wasToCome);
    }
  }

  /**
   * The brew runs although the app has not started its shot: somebody has started the
   * timer in the wait or at the scale, or a sensor has.
   */
  private isBegunByHand(): boolean {
    return !this.isOfSeries() && !this.options.awaitsShot() && !this.sendsStart;
  }

  /** The shot shows, or nobody waits for it any more. */
  private endBusy(): void {
    if (this.isBusy) {
      this.isBusy = false;
      this.brew.busy(undefined);
    }
  }

  /** What was awaited of it does not come any more, and what it has measured is none of now. */
  private goAway(): void {
    this.endBusy();
    this.brew.lost();
    this.tellAway();
  }

  /** In passing; the page of the barista mode shows it by itself between two shots. */
  private tellAway(): void {
    if (!this.isAwayTold && this.options.records()) {
      this.isAwayTold = true;
      this.brew.notice('PREPARATION_DEVICE.CONNECTION_INTERRUPTED', 'toast');
    }
  }

  /** Its first shot names the brew. */
  private takeProfile(profile: string | undefined): void {
    if (profile !== undefined && !this.isNamed) {
      this.isNamed = true;
      this.brew.profile(profile);
    }
  }

  /** Only of a machine that is there. */
  private stop(cause: MachineStopCause): void {
    const { stops } = this;
    stops.isTold = true;
    stops.isUnderWay = true;
    void this.part()
      .stop(cause)
      .then((result) => {
        stops.isUnderWay = false;
        if (mayBrewOn(result)) {
          stops.atWeight = 0;
        }
        const tookNothing = mayBrewOn(result) || result === 'notRunning';
        if (tookNothing && stops === this.stops) {
          this.brew.stopTookNothing();
        }
        this.options.log(`Stop of the machine, ${cause}: ${result}`);
      });
  }

  /** What becomes of those that are under way is no news of the brew any more. */
  private forgetStops(): void {
    this.stops = { ...NO_STOPS };
  }

  /** The line stands there at once, and says later that the machine did not take the order. */
  private note(lines: string[], line: string, taken: Promise<unknown>): void {
    const { failed, log, time } = this.options;
    log(`The machine is told: ${line}`);
    const at = lines.push(`${time()}: ${line}`) - 1;
    taken.catch(() => {
      lines[at] += ` - ${failed()}`;
    });
  }
}
