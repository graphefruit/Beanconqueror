import { from, interval, startWith, switchMap, tap } from 'rxjs';

import { SANREMO_PROGRAMS } from '../../classes/preparationDevice/sanremo/sanremo-programs';
import type { SanremoShotReference } from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type { SanremoShotData } from '../../classes/preparationDevice/sanremo/sanremoShotData';
import type { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import type { MachineFrame, ReportedShot } from './brew-machine';
import type { MachineListening } from './machine-listening';

/** A status comes about three times a second; the driver keeps the last one and tells nobody. */
const READ_EVERY_MS = 100;

/**
 * How long a brew waits for the first status, also once the connection opened.
 * The driver gives a silent one up after as long, but only one that has spoken.
 */
const FIRST_STATUS_MS = 4000;

/** The group reports a program as 1 to 4. What is above is none: 5 is a rinse, 6 the paddle. */
const LAST_PROGRAM = 4;
const PADDLE = 6;

/** What is read of the driver. */
export type SanremoStatusSource = Pick<
  SanremoYOUDevice,
  'connectToSocket' | 'hasStatus' | 'getActualShotData' | 'getShotReference'
>;

/** The program that the machine reports by this number; undefined where it is none. */
export function programOf(number: number): StopProgram | undefined {
  return SANREMO_PROGRAMS.find((entry) => entry.number === number)?.program;
}

/**
 * What the machine brews now. A place that the app started counts more than
 * the program the machine reports for it, which is a wrong one or none.
 */
export function shotNow(driver: SanremoStatusSource): SanremoShotReference {
  const shot = driver.getShotReference();
  return shot.kind === 'slot'
    ? shot
    : { kind: 'program', program: driver.getActualShotData().groupStatus };
}

/** What a brew is told of it. */
export function reportedShot(driver: SanremoStatusSource): ReportedShot {
  const shot = shotNow(driver);
  return {
    program: shot.kind === 'program' ? programOf(shot.program) : undefined,
  };
}

/** What the machine measures with a status. */
export function frameOf(status: SanremoShotData): MachineFrame {
  return {
    pressure: status.pumpPress,
    temperature: status.tempBoilerCoffe,
    water: { volume: status.counterVol, flow: status.realtimeFlow },
  };
}

/** What a brew that listens expects of the machine. */
export interface SanremoReading {
  /** A shot with the paddle counts like one of a program. */
  readonly paddleCounts: boolean;
  /** The brew goes on, and knows its shot. */
  readonly resumed: boolean;
  /** Whether this is still the shot that was told to stop before: it does not begin again. */
  readonly isOver: (status: SanremoShotData) => boolean;
}

/**
 * Reads a Sanremo YOU for one listener: tells it each shot, and from the first
 * one on what the machine measures. It has the only timer for that.
 */
export class SanremoReader {
  /** With the last status; undefined before the first one of a resumed brew, which knows its shot. */
  private shotRuns: boolean | undefined;
  /** What the machine measures before its shot is no part of the brew. */
  private shotSeen: boolean;
  private startedAnother = false;
  /** From then on a connection without a status is lost; Infinity once that was told. */
  private statusDue = Infinity;

  public constructor(
    private readonly driver: SanremoStatusSource,
    private readonly listening: MachineListening,
    private readonly reading: SanremoReading,
  ) {
    const { resumed } = reading;
    this.shotRuns = resumed ? undefined : false;
    this.shotSeen = resumed;
  }

  /** Whether somebody has started another shot since the one of the brew. */
  public get anotherSeen(): boolean {
    return this.startedAnother;
  }

  /**
   * Opens the connection, or joins the open one. It is read also after an
   * attempt in vain, as the driver goes on trying, and already before the
   * driver answers: it never does when an attempt that was under way fails.
   * With an answer the beat and the wait for the first status begin anew.
   */
  public begin(): void {
    this.awaitStatus();
    const answer$ = from(this.driver.connectToSocket()).pipe(
      tap((connected) => this.noteAnswer(connected)),
      startWith(undefined),
    );
    this.listening.follow(
      answer$.pipe(switchMap(() => interval(READ_EVERY_MS))),
      () => this.read(),
    );
  }

  private awaitStatus(): void {
    this.statusDue = Date.now() + FIRST_STATUS_MS;
  }

  private noteAnswer(connected: boolean): void {
    if (connected) {
      this.awaitStatus();
      return;
    }
    this.statusDue = Infinity;
    this.listening.current?.unreachable();
  }

  private read(): void {
    this.noteConnection();
    // While the connection is away, the driver keeps the status from before.
    if (!this.driver.hasStatus()) {
      return;
    }
    const status = this.driver.getActualShotData();
    if (this.isNoShot(status)) {
      return;
    }
    this.noteShot(status.statusPhase !== 0);
    if (this.shotSeen) {
      this.listening.current?.frame(frameOf(status));
    }
  }

  /** Tells once that the connection broke, or that it opened and stays silent. */
  private noteConnection(): void {
    if (this.driver.hasStatus()) {
      this.statusDue = 0;
    } else if (Date.now() >= this.statusDue) {
      this.statusDue = Infinity;
      this.listening.current?.lost();
    }
  }

  private isNoShot(status: SanremoShotData): boolean {
    const { groupStatus, statusPhase } = status;
    const { isOver, paddleCounts } = this.reading;
    return (
      (statusPhase !== 0 && !this.shotSeen && isOver(status)) ||
      (groupStatus > LAST_PROGRAM && !(paddleCounts && groupStatus === PADDLE))
    );
  }

  private noteShot(runs: boolean): void {
    const before = this.shotRuns;
    this.shotRuns = runs;
    if (before === undefined || before === runs) {
      return;
    }
    if (!runs) {
      this.listening.current?.shotEnded();
      return;
    }
    this.startedAnother = this.shotSeen;
    this.shotSeen = true;
    this.listening.current?.shotStarted(
      reportedShot(this.driver),
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_STARTED',
    );
  }
}
