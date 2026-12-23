import { SANREMO_PROGRAMS } from '../../classes/preparationDevice/sanremo/sanremo-programs';
import type { SanremoShotReference } from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import type { MachineListener, ReportedShot } from './brew-machine';

/** A status comes about three times a second; the driver keeps the last one and tells nobody. */
const READ_EVERY_MS = 100;

/**
 * How long a connection may stay silent after it opened. The driver gives one
 * up after as long, but only one that has spoken.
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

/**
 * Reads a Sanremo YOU for one listener: tells it each shot, and from the first
 * one on what the machine measures. It has the only timer for that.
 */
export class SanremoReader {
  /** Undefined once it is over: what comes then is told to nobody. */
  private listener: MachineListener | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** With the last status; undefined before the first one of a resumed brew, which knows its shot. */
  private shotRuns: boolean | undefined;
  /** What the machine measures before its shot is no part of the brew. */
  private shotSeen: boolean;
  /** From then on a connection without a status is lost; Infinity once that was told. */
  private statusDue = Infinity;

  public constructor(
    private readonly driver: SanremoStatusSource,
    listener: MachineListener,
    private readonly paddleCounts: boolean,
    resumed: boolean,
  ) {
    this.listener = listener;
    this.shotRuns = resumed ? undefined : false;
    this.shotSeen = resumed;
  }

  /** Opens the connection, or joins the open one, and reads from then on. */
  public async begin(): Promise<void> {
    const connected = await this.driver.connectToSocket();
    if (!this.listener) {
      return;
    }
    // Also in vain: the driver goes on trying, and the machine may answer later.
    this.timer = setInterval(() => this.read(), READ_EVERY_MS);
    if (connected) {
      this.statusDue = Date.now() + FIRST_STATUS_MS;
      return;
    }
    this.listener.notice(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
    );
    this.listener?.lost();
  }

  public end(): void {
    this.listener = undefined;
    clearInterval(this.timer);
  }

  private read(): void {
    this.noteConnection();
    // While the connection is away, the driver keeps the status from before.
    const status = this.driver.hasStatus()
      ? this.driver.getActualShotData()
      : undefined;
    if (status && this.isNoShot(status.groupStatus)) {
      return;
    }
    if (status) {
      this.noteShot(status.statusPhase !== 0);
    }
    if (this.shotSeen && this.shotRuns === false) {
      this.listener?.stands?.();
    }
    if (this.shotSeen && status) {
      this.listener?.frame({
        pressure: status.pumpPress,
        temperature: status.tempBoilerCoffe,
        water: { volume: status.counterVol, flow: status.realtimeFlow },
      });
    }
  }

  /** Tells once that the connection broke, or that it opened and stays silent. */
  private noteConnection(): void {
    if (this.driver.hasStatus()) {
      this.statusDue = 0;
    } else if (Date.now() >= this.statusDue) {
      this.statusDue = Infinity;
      this.listener?.lost();
    }
  }

  private isNoShot(groupStatus: number): boolean {
    return (
      groupStatus > LAST_PROGRAM &&
      !(this.paddleCounts && groupStatus === PADDLE)
    );
  }

  private noteShot(runs: boolean): void {
    const before = this.shotRuns;
    this.shotRuns = runs;
    if (before === undefined || before === runs) {
      return;
    }
    if (!runs) {
      this.listener?.shotEnded();
      return;
    }
    this.shotSeen = true;
    this.listener?.shotStarted(reportedShot(this.driver));
  }
}
