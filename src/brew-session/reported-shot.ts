import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { BrewParts } from './brew-parts';
import type { BrewProgress } from './brew-progress';
import type { BrewStart } from './brew-start';
import type { StartCause } from './rules/start-rules';

type PartsOfReport = Pick<
  BrewParts,
  | 'brewEnd'
  | 'brewSources'
  | 'clock'
  | 'machineLink'
  | 'measuredValues'
  | 'readingPath'
  | 'recorder'
  | 'replaceRecording'
  | 'scaleLink'
>;

/** The brew whose shot is reported. */
export interface ReportedBrew {
  readonly isSeries: boolean;
  readonly progress: BrewProgress;
  readonly start: Pick<BrewStart, 'getReadyLate' | 'tare'>;
  /** Begins a brew of a series, all but its clock. */
  readonly record: (by: StartCause) => void;
  /** No tick says that the clock was started. */
  readonly clockIsSet: () => void;
  readonly logError: (line: string) => void;
}

/**
 * What its machine reports of the shot means for the brew: when its times begin, what of all that
 * was measured by then belongs to it, and who measures it as long as the machine is out of reach.
 * See MachineLinkListener, whose calls these are.
 */
export class ReportedShot {
  constructor(
    private readonly parts: PartsOfReport,
    private readonly brew: ReportedBrew,
  ) {}

  public started(isFirst: boolean): void {
    const { brewEnd, scaleLink } = this.parts;
    brewEnd.forget();
    if (isFirst && this.brew.isSeries && scaleLink.weight() !== 0) {
      void scaleLink.tare();
    }
  }

  /**
   * The times of the brew begin, with the report of the machine or by hand in the wait for it. So
   * does its curve after a wait, or where the shot `wasToCome`: one that the app has started may
   * show only once the machine has heated up.
   */
  public begins(by: StartCause, wasToCome = false): void {
    const { isSeries, progress, record, start } = this.brew;
    const { clock, measuredValues } = this.parts;
    progress.pass(() => {
      const hasWaited = wasToCome || progress.awaitsShot();
      if (progress.phase() === 'running') {
        progress.tell({ kind: 'countsAnew' });
      }
      this.endWait(by);
      this.leaveWeightToMachine();
      clock.reset();
      measuredValues.forgetTimes(['bloom', 'firstDrip']);
      if (isSeries) {
        record(by);
      }
      clock.start();
      this.brew.clockIsSet();
      if (hasWaited) {
        // The cup put on the scale in the wait is no coffee.
        this.parts.replaceRecording();
        void start.tare();
      }
    });
  }

  /**
   * The machine gets its start only now, so the brew begins as after a tap at this moment. The
   * curve is cleared only once the scale shows 0 g: the first weights of a new one count whatever
   * they are, and those of a cup would stop the shot. Resolves whether the machine may start: not
   * once the brew was stopped, thrown away or left by then.
   */
  public async startsLate(): Promise<boolean> {
    const { machineLink } = this.parts;
    const { listening } = machineLink;
    const isWanted =
      (await this.brew.start.getReadyLate()) &&
      machineLink.listening === listening;
    if (isWanted) {
      this.brew.progress.pass(() => {
        this.parts.replaceRecording();
        this.begins('button');
      });
    }
    return isWanted;
  }

  /** Without a connection no report comes, so the brew goes on from the tap. */
  public isUnreachable(machine: PreparationDeviceType): void {
    // By this line the log of a user is searched.
    this.brew.logError(
      `Brew-Brewing-Graph - ${machine} - We could not connect to websocket`,
    );
    this.endWait();
    if (this.brew.progress.records()) {
      this.parts.brewSources.machineUnreachable();
      this.tareLateCup();
    }
  }

  /**
   * It was away at the start, but answers. What has measured in its place until now is out of the
   * brew again. The clock goes on, and with it what was timed.
   */
  public isReachable(): void {
    const { brewSources, measuredValues, readingPath, scaleLink } = this.parts;
    const times = measuredValues.takenTimes();
    void scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    readingPath.stopRecording();
    brewSources.machineReachable();
    this.parts.replaceRecording();
    measuredValues.mark(times);
  }

  /** It has sent nothing until now, and the scale beside it has weighed in its place. */
  private leaveWeightToMachine(): void {
    const { brewSources, readingPath } = this.parts;
    if (readingPath.standsIn()) {
      readingPath.stopRecording();
      brewSources.machineReachable();
    }
  }

  /** The app waits no longer and the brew runs, with the report of the machine or without. */
  private endWait(by?: StartCause): void {
    const { progress } = this.brew;
    if (progress.awaitsShot()) {
      progress.begins(by);
      progress.tellNow();
    }
  }

  /**
   * The cup is often put on the scale only after the tap. An espresso takes no weight that jumps up
   * like that, nor any that comes after it: as long as it has taken none, the scale can still be
   * tared.
   */
  private tareLateCup(): void {
    const { recorder, scaleLink } = this.parts;
    const taken = recorder.accepted.at(-1)?.weight ?? 0;
    if (taken <= 0 && scaleLink.weight() > 0) {
      void this.brew.start.tare();
    }
  }
}
