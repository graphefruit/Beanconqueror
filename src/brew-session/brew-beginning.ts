import type { BrewDevices } from './brew-devices';
import type { AppOfBrew, BrewParts } from './brew-parts';
import type { BrewProgress } from './brew-progress';
import { BrewStart } from './brew-start';
import type { FormerFormOptions } from './former-form';
import { ReportedShot } from './reported-shot';
import type { StandingTime, StartCause } from './rules/start-rules';
import type { ClockTime } from './rules/timer-status';
import type { Sensor } from './sensor-links';

/** The brew that begins, and what it does by itself around that. */
export interface BeginningBrew {
  readonly app: AppOfBrew;
  readonly options: Pick<FormerFormOptions, 'mode'> &
    Partial<Pick<FormerFormOptions, 'countsDown' | 'showsTime' | 'uncover'>>;
  readonly progress: BrewProgress;
  readonly devices: Pick<BrewDevices, 'begin' | 'forgetBrewBefore' | 'hold'>;
  readonly cover: FormerFormOptions['cover'];
  /** No tick says that the clock was started or set. */
  readonly clockIsSet: () => void;
  /** Throws away what was here. Returns what sets the devices back after that. */
  readonly throwAway: () => () => Promise<void>;
  readonly reset: () => Promise<void>;
  /** Somebody has entered the time that stands there. */
  readonly timeIsEntered: () => boolean;
}

/**
 * How a brew begins: what the brew itself does as somebody asks for its start, as the devices are
 * ready for that, as its machine reports the shot, and as the start is taken back before it.
 */
export class BrewBeginning {
  /** What its machine reports of the shot. */
  public readonly reported: ReportedShot;
  private readonly start: BrewStart;
  /** The time of the last brew that has made way for the start which is under way. */
  private madeWay: ClockTime | undefined;

  constructor(
    private readonly parts: BrewParts,
    private readonly brew: BeginningBrew,
  ) {
    this.start = this.prepareStart();
    this.reported = new ReportedShot(parts, {
      isSeries: brew.options.mode.shots === 'series',
      progress: brew.progress,
      start: this.start,
      record: (by) => this.record(by),
      clockIsSet: brew.clockIsSet,
      logError: (line) => brew.app.logError(line),
    });
  }

  /** What the user has to wait for until then. */
  public get busy(): BrewStart['busy'] {
    return this.start.busy;
  }

  public ask(by: StartCause): Promise<void> {
    if (by === 'startNow' && this.brew.progress.awaitsShot()) {
      // The clock runs already, and the machine is told nothing.
      this.reported.begins(by);
      return Promise.resolve();
    }
    return this.start.ask(by);
  }

  public sensorReached(sensor: Sensor): void {
    this.start.sensorReached(sensor);
  }

  public waitForWeight(): Promise<void> {
    return this.start.waitForWeight();
  }

  /** The first weight starts nothing any more, but a start that is under way goes on. */
  public endWait(): void {
    this.start.endWait();
    this.brew.progress.givesUpWait();
  }

  /**
   * Nobody wants a brew here any more that has not begun. What stood there before the start is
   * there again, and no machine hears of it.
   */
  public takeBack(): void {
    const { clockIsSet, progress } = this.brew;
    if (this.start.takeBack()) {
      progress.pass(() => {
        this.parts.brewSources.release();
        if (this.madeWay) {
          this.parts.clock.show(this.madeWay);
          clockIsSet();
        }
        progress.takesStartBack();
      });
    }
    progress.givesUpWait();
  }

  /** The brew stops, so nothing gets ready for it any more. */
  public stops(): void {
    this.start.endTareAhead();
  }

  /** The same for a brew that is thrown away or left: nothing is there again. */
  public drop(): void {
    this.start.takeBack();
  }

  /** The brew begins, or its wait for the machine. All but the clock, which comes last. */
  private record(by: StartCause): void {
    const { devices, progress } = this.brew;
    const { machineLink, weightStops } = this.parts;
    if (machineLink.prepareStart(by) === 'awaited') {
      progress.waits('machine', by);
    } else {
      progress.begins(by);
    }
    weightStops.start();
    devices.hold();
    // A live view has to open before the first tick, or it lags.
    progress.tellNow();
    devices.begin(by);
  }

  private prepareStart(): BrewStart {
    const { app, cover, devices, options, progress } = this.brew;
    const { clock } = this.parts;
    return new BrewStart(
      this.parts,
      {
        app,
        cover,
        runs: () => clock.status().running,
        mayBegin: () => options.showsTime?.() ?? true,
        standingTime: () => this.standingTime(),
        countsDown: (secondsLeft) => options.countsDown?.(secondsLeft),
        uncover: () => options.uncover?.() ?? Promise.resolve(),
      },
      {
        refused: (why) =>
          progress.pass(() => {
            // Nobody waits for the first weight any more, which would be refused as well.
            progress.givesUpWait();
            progress.tell({ kind: 'startRefused', why });
          }),
        starts: (makesWay) => progress.pass(() => this.getsReady(makesWay)),
        tares: () => devices.forgetBrewBefore(),
        fails: () => this.fails(),
        begins: (by) => progress.pass(() => this.begins(by)),
        waits: () => this.beginWait(),
        givesUpWait: () => progress.givesUpWait(),
      },
    );
  }

  /** Something went wrong. Once the brew has begun its devices have to be let go of as well. */
  private fails(): void {
    const { progress } = this.brew;
    progress.tell({
      kind: 'notice',
      key: 'PREPARATION_DEVICE.SHOT_START_FAILED',
      tone: 'toast',
    });
    if (progress.records()) {
      void this.brew.reset();
    } else {
      this.takeBack();
    }
  }

  private standingTime(): StandingTime {
    const { options, progress, timeIsEntered } = this.brew;
    return {
      seconds: this.parts.clock.now().seconds,
      stored: options.mode.stored,
      measured: progress.phase() === 'done',
      entered: timeIsEntered(),
      suppliers: this.parts.sources(),
    };
  }

  private getsReady(makesWay: boolean): void {
    const { clock } = this.parts;
    this.madeWay = makesWay ? clock.now() : undefined;
    if (makesWay) {
      clock.reset();
      this.brew.clockIsSet();
    }
    this.brew.progress.starts();
  }

  private begins(by: StartCause): void {
    this.record(by);
    this.parts.clock.start();
    this.brew.clockIsSet();
  }

  /** It begins with a reset, but a sensor can start the brew before the scale is set back. */
  private beginWait(): () => Promise<void> {
    const { progress, throwAway } = this.brew;
    this.parts.sensorLinks.zeroPressure();
    return progress.pass(() => {
      const setBack = throwAway();
      progress.waits('scale');
      return setBack;
    });
  }
}
