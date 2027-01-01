import { signal } from '@angular/core';

import { interval, map, Subscription, takeWhile } from 'rxjs';

import type { AppOfBrew, BrewParts } from './brew-parts';
import type { BrewBusy } from './brew-session';
import {
  isTap,
  shotStart,
  startAtMachine,
  timeAtStart,
  type StandingTime,
  type StartCause,
  type StartTriggers,
  type TimeAtStart,
} from './rules/start-rules';
import type { Sensor } from './sensor-links';

/** What the start asks the brew each time it needs it. */
export interface BrewStartOptions {
  readonly app: Pick<
    AppOfBrew,
    'devices' | 'hasBluetooth' | 'logError' | 'settings'
  >;
  readonly runs: () => boolean;
  /** A brew can be started here at all. */
  readonly mayBegin: () => boolean;
  readonly standingTime: () => StandingTime;
  /** Does the work while a view says that the user has to wait, see FormerFormOptions. */
  readonly cover: (
    work: () => Promise<void>,
    secondsLeft?: number,
  ) => Promise<void>;
  /** The delay before the start has that many seconds left. */
  readonly countsDown: (secondsLeft: number) => void;
  /** See FormerFormOptions. */
  readonly uncover: () => Promise<void>;
}

/** What becomes of it. All of that is done by whoever runs the brew. */
export interface BrewStartListener {
  /** The time that stands there has to be reset first. */
  refused(why: Extract<TimeAtStart, `locked${string}`>): void;
  /** The devices get ready from now on. The time that stands there `makesWay` for that of the brew. */
  starts(makesWay: boolean): void;
  /** The scale is tared for it: what the brew before has left there does not weigh in any more. */
  tares(): void;
  /** They are ready. */
  begins(by: StartCause): void;
  /** Something of it went wrong, so nothing begins. */
  fails(): void;
  /** The wait for the first weight begins. Returns what is still to be done before it can end. */
  waits(): () => Promise<void>;
  /** Nobody waits for that weight any more, and the brew has not begun. */
  givesUpWait(): void;
}

type PartsOfStart = Pick<
  BrewParts,
  'brewSources' | 'machineLink' | 'scaleLink' | 'sources' | 'triggers'
>;

/**
 * What lies between asking for a start and the clock: the time that stands there, a machine that is
 * out of reach, the tare, the delay, and the wait for the first weight. One start is under way at a
 * time, whoever asks for it.
 */
export class BrewStart {
  private readonly why = signal<BrewBusy | null>(null);
  /** What the user has to wait for by then. */
  public readonly busy = this.why.asReadonly();
  /**
   * The start that is under way, and the wait for the first weight. Closed as soon as nobody wants
   * it any more: what has waited for a device or for the delay goes no further then.
   */
  private underWay: Subscription | undefined;
  private wait = Subscription.EMPTY;
  /**
   * The tare for a start that is asked for only after it, or that its machine gets in the middle of
   * the brew. Closed like the start that is under way, and with the stop of the brew.
   */
  private tareAhead = Subscription.EMPTY;

  constructor(
    private readonly parts: PartsOfStart,
    private readonly options: BrewStartOptions,
    private readonly brew: BrewStartListener,
  ) {}

  /**
   * Somebody or something asks for the start. Nothing, where one is under way or the brew runs: a
   * tap, the button of the scale and a sensor can all ask for it. The clock belongs to the first.
   * Resolves once the brew has begun, or does not.
   */
  public async ask(by: StartCause): Promise<void> {
    const { mayBegin, runs, standingTime } = this.options;
    if (this.underWay || runs() || !mayBegin()) {
      return;
    }
    // Also where it is refused, so that this is said once.
    this.endWait();
    const time = timeAtStart(standingTime());
    if (time === 'lockedByDevice' || time === 'lockedByMachine') {
      this.brew.refused(time);
      return;
    }
    const start = new Subscription();
    this.underWay = start;
    this.brew.starts(time === 'makesWay');
    try {
      await this.getReady(by, start);
      if (this.isDelayed(by)) {
        await this.delay(start);
      }
      if (!start.closed) {
        this.brew.begins(by);
      }
    } catch (error) {
      if (!start.closed) {
        this.brew.fails();
      }
      throw error;
    } finally {
      if (this.underWay === start) {
        this.underWay = undefined;
      }
    }
  }

  /** A sensor has reached the value from which on it starts a brew. */
  public sensorReached(sensor: Sensor): void {
    // Its reading gives no time to wait until the scale shows the tare. The pressure is there
    // before the first drips are, a hot thermometer gives the scale its time for the command.
    const isTared = this.tare();
    if (sensor === 'pressure') {
      void this.startByItself('pressure');
    } else {
      const start = this.beginTareAhead();
      void isTared.then(
        (isOpen) =>
          isOpen && !start.closed && this.startByItself('temperature'),
      );
    }
  }

  /**
   * The first weight starts the brew, once the scale is set back. Nothing without a scale, but in a
   * browser, which counts as one: only "Start now" ends the wait there.
   */
  public async waitForWeight(): Promise<void> {
    const { devices, hasBluetooth, settings } = this.options.app;
    const { scaleLink, triggers } = this.parts;
    const scale = devices.scale();
    if ((!scale && hasBluetooth) || this.underWay || this.options.runs()) {
      return;
    }
    this.endWait();
    const wait = new Subscription();
    this.wait = wait;
    try {
      const getReady = this.brew.waits();
      await this.during(wait, { why: 'scale' }, async () => {
        await getReady();
        await scaleLink.untilTareShows();
      });
    } catch (error) {
      this.giveUp(wait);
      throw error;
    }
    if (devices.scale() !== scale) {
      // One that connected meanwhile was not tared: the wait has to be asked for anew.
      this.giveUp(wait);
    }
    if (wait.closed) {
      return;
    }
    wait.add(
      scaleLink.waitFor(
        // With a machine that was chosen or connected since, a cup must not start it.
        () =>
          triggers().scaleWeight
            ? settings().bluetooth_scale_listening_threshold_start
            : 0,
        () => void this.startByItself('scaleWeight'),
      ),
    );
  }

  /** It waits for nothing that could still come. Not where another wait or a start is in its place. */
  private giveUp(wait: Subscription): void {
    if (!wait.closed) {
      this.endWait();
      this.brew.givesUpWait();
    }
  }

  /** The first weight starts nothing any more. */
  public endWait(): void {
    if (!this.wait.closed) {
      this.wait.unsubscribe();
      this.why.set(null);
    }
  }

  /**
   * Nobody wants the start that is under way any more, nor the first weight: no device is told
   * anything of it from now on. Returns whether a start was under way.
   */
  public takeBack(): boolean {
    this.endWait();
    this.endTareAhead();
    if (!this.underWay) {
      return false;
    }
    this.underWay.unsubscribe();
    this.underWay = undefined;
    this.why.set(null);
    return true;
  }

  /**
   * The same as after a tap, for a brew that runs and whose machine gets its start only now. Resolves
   * whether that is still wanted.
   */
  public async getReadyLate(): Promise<boolean> {
    const start = this.beginTareAhead();
    await this.getReady('button', start);
    return !start.closed;
  }

  /** To call as the brew stops: what gets ready for it by then is wanted no more. */
  public endTareAhead(): void {
    if (!this.tareAhead.closed) {
      this.tareAhead.unsubscribe();
      this.why.set(null);
    }
  }

  /**
   * The devices get ready for a brew that begins in a moment. After a tap it waits until the scale
   * shows 0 g. Goes no further once `start` is closed.
   */
  private async getReady(by: StartCause, start: Subscription): Promise<void> {
    const { brewSources, scaleLink } = this.parts;
    if (this.machineIsAway()) {
      // That it does not answer then can show only with the coffee in the cup, so what stands
      // beside it measures from the start on.
      brewSources.machineUnreachable();
      if (scaleLink.needsSetBack()) {
        this.brew.tares();
        // Begun before the message comes: until then it is due for the effect, too.
        const isSetBack = scaleLink.sourcesChanged();
        await this.during(start, { why: 'scale' }, () => isSetBack);
      }
    }
    if (start.closed || !isTap(by) || !this.tares()) {
      return;
    }
    if (scaleLink.weight() === 0) {
      await this.options.uncover();
      return;
    }
    await this.during(start, { why: 'scale' }, async () => {
      // Taken back before the message about it was there: the scale is told nothing either.
      if (!start.closed) {
        this.brew.tares();
        await scaleLink.settleAtZero();
      }
    });
  }

  /**
   * "Tare when the timer starts" for a start that no tap gives time for. Resolves whether the brew
   * is still there once the scale has had its time for the command.
   */
  public tare(): Promise<boolean> {
    const { scaleLink } = this.parts;
    if (!this.tares() || scaleLink.weight() === 0) {
      return Promise.resolve(true);
    }
    this.brew.tares();
    return scaleLink.tare();
  }

  private beginTareAhead(): Subscription {
    this.tareAhead.unsubscribe();
    this.tareAhead = new Subscription();
    return this.tareAhead;
  }

  private settings(): ReturnType<AppOfBrew['settings']> {
    return this.options.app.settings();
  }

  /** The setting is on, and there is a scale that can. */
  private tares(): boolean {
    return (
      this.settings().bluetooth_scale_tare_on_start_timer === true &&
      this.parts.scaleLink.canTare()
    );
  }

  private machineIsAway(): boolean {
    return this.parts.machineLink.part()?.isAway?.() === true;
  }

  /** By a device, if that still may: a machine can have been chosen while the scale was tared. */
  private async startByItself(by: keyof StartTriggers): Promise<void> {
    if (!this.parts.triggers()[by]) {
      return;
    }
    try {
      await this.ask(by);
    } catch (error) {
      this.options.app.logError('Brew - Automatic start failed', error);
    }
  }

  /** Not where the shot begins at the machine: nobody would hear one that is quicker than the delay. */
  private isDelayed(by: StartCause): boolean {
    const shot = shotStart(this.parts.machineLink.chosen());
    return (
      isTap(by) &&
      this.settings().brew_timer_start_delay_active &&
      (startAtMachine(by, shot) !== 'awaited' || this.machineIsAway())
    );
  }

  /** The machine can go in it although it was there at the tap. */
  private async delay(start: Subscription): Promise<void> {
    const seconds = this.settings().brew_timer_start_delay_time;
    // From the tap on, not only once the message is there.
    const isOver = this.countDown(seconds, start);
    const isUncovered = this.during(start, inSeconds(seconds), () => isOver);
    // The brew begins on time, also while the message still goes.
    await Promise.race([isOver, isUncovered]);
    if (
      !start.closed &&
      this.parts.sources().weight === 'machine' &&
      this.machineIsAway()
    ) {
      // Else that would take the next message with it.
      await isUncovered;
      await this.getReady('button', start);
    }
  }

  private countDown(seconds: number, start: Subscription): Promise<void> {
    return new Promise((resolve) => {
      start.add(
        interval(1000)
          .pipe(
            map((passed) => seconds - 1 - passed),
            takeWhile((left) => left > 0),
          )
          .subscribe({
            next: (left) => {
              this.why.set(inSeconds(left));
              this.options.countsDown(left);
            },
            complete: () => {
              this.why.set(null);
              resolve();
            },
          }),
      );
    });
  }

  /** Nobody waits any longer for a device once `start` is closed. */
  private async during(
    start: Subscription,
    busy: BrewBusy,
    work: () => Promise<unknown>,
  ): Promise<void> {
    if (start.closed) {
      return;
    }
    this.why.set(busy);
    const isClosed = new Promise<void>((resolve) => start.add(resolve));
    try {
      await this.options.cover(async () => {
        await Promise.race([work(), isClosed]);
      }, busy.secondsLeft);
    } finally {
      // A delay is over before its message has gone, and something else can be awaited by then.
      if (!start.closed && this.why()?.why === busy.why) {
        this.why.set(null);
      }
    }
  }
}

function inSeconds(secondsLeft: number): BrewBusy {
  return { why: 'delay', key: 'STARTING_IN', secondsLeft };
}
