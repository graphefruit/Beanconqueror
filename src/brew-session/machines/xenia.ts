import { elementAt, share, timer, type Observable } from 'rxjs';

import type { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IXeniaParams } from '../../interfaces/preparationDevices/iXeniaParams';
import { positiveDecimal } from '../../stores/core/number-text';
import { roundedNumber } from '../../stores/core/rounded-number';
import type { MachineStopCause } from '../rules/machine-stop-rules';
import { shotStart } from '../rules/start-rules';
import type { WeightStopTarget } from '../rules/weight-stop';
import type {
  BrewMachine,
  MachineListener,
  MachineOptions,
  MachineStopResult,
} from './brew-machine';
import { MachineListening } from './machine-listening';
import { ShotStop } from './shot-stop';

/** It is read at once and then with every beat of one timer. */
const BEAT_MS = 500;
/** The beat, from the start on, with which the app looks whether the script runs: after 2 s. */
const LOOK_BEAT = 4;
/** That with which it asks for the temperature the machine is set to: after 2.5 s, to give it time. */
const TARGET_TEMPERATURE_BEAT = 5;
/** With so many beats after its last value, four seconds, its connection counts as lost. */
const BEATS_UNTIL_LOST = 8;
/** A machine that is set to no more than this is not set to brew. */
const STANDBY_CELSIUS = 70;
/** What a Xenia that runs a script gives as its MA_STATUS. */
const RUNS_SCRIPT = 3;
/** The scripts up to this one are on every Xenia; the others are those of its owner. */
export const LAST_GENERAL_SCRIPT = 2;

/** How the note of a brew calls the ways to end a script. */
const STOP_NOTE: Readonly<Record<MachineStopCause, string>> = {
  weightReached: 'Stop script (Weight reached)',
  ranDry: 'Stop script (No more flow)',
  brewOver: 'Stop script (Pause button)',
};

/** What a brew needs of the driver, which knows both versions of the interface. */
export type XeniaDriver = Pick<
  XeniaDevice,
  | 'scriptList'
  | 'startScript'
  | 'stopScript'
  | 'getOverview'
  | 'fetchPressureAndTemperature'
  | 'getPressure'
  | 'getTemperature'
  | 'fetchAndSetDeviceTemperature'
  | 'getDevicetemperature'
  | 'getResidualLagTime'
>;

/** The scripts the user chose, 0 for none, and the weight for the last of them. */
export interface XeniaChoice extends IXeniaParams {
  /** The stop goes out ahead of the weight. */
  brew_by_weight_active?: boolean;
}

export interface XeniaOptions extends MachineOptions<XeniaChoice> {
  /** What the app calls a script that is on every Xenia, and the stop of one. */
  readonly nameOfGeneral: (script: number | 'STOP') => string;
}

/** Undefined where an answer lacks it, as one with an error lacks everything. */
function toHundredth(value: unknown): number | undefined {
  return value === undefined || value === null
    ? undefined
    : roundedNumber(value, 2);
}

/**
 * A Xenia, which brews by scripts: the app runs one at the start, one at the
 * first drip and one at the weight, or stops the one that runs. It reports no
 * shot, so the app looks whether its script runs. The note of the brew lists
 * what the machine was told, also what it did not take.
 */
export class XeniaBrewMachine implements BrewMachine {
  public readonly type = PreparationDeviceType.XENIA;
  private listening: MachineListening | undefined;
  /** The beats of the listening. What comes once waits for one of them, so there is one timer for all. */
  private beat$: Observable<number> | undefined;
  /** The stop, or the script in its place. */
  private shotStop = new ShotStop();
  /**
   * It was started for this shot and not told to stop since, as far as this part
   * knows. In every other brew, as one that goes on after "Done" or that came to
   * this machine in the middle, it may stand, and a script would start it.
   */
  private brews = false;
  /** The brew has told of the first drip of the shot. */
  private hasDripped = false;
  /** Beats since its last value, or since the first beat. */
  private quietFor = 0;

  constructor(
    private readonly driver: XeniaDriver,
    private readonly options: XeniaOptions,
  ) {}

  /**
   * Runs the script chosen for the start. Without one it does nothing. While a
   * brew listens, a script that does not run is started once more, also after
   * the rejection.
   */
  public async start(): Promise<void> {
    if (!this.isStartedByApp()) {
      return;
    }
    const { listening } = this;
    this.expectShot();
    this.brews = true;
    listening?.follow(
      this.beat$.pipe(elementAt(LOOK_BEAT)),
      () => void this.startAgain(listening),
    );
    await this.run('Start script', this.choice().scriptStartId);
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    const listening = MachineListening.inPlaceOf(this.listening, listener);
    this.listening = listening;
    if (resumed) {
      this.shotStop = this.shotStop.next();
    } else {
      this.expectShot();
    }
    // At once, but after a start in the same turn: its script goes out first.
    const beat$ = timer(0, BEAT_MS).pipe(share());
    this.beat$ = beat$;
    if (!resumed) {
      listening.follow(beat$.pipe(elementAt(TARGET_TEMPERATURE_BEAT)), () =>
        this.readTargetTemperature(listening),
      );
    }
    listening.follow(beat$, (beat) => this.read(listening, beat));
    return listening.end;
  }

  public stop(cause: MachineStopCause): Promise<MachineStopResult> {
    const script =
      cause === 'weightReached' && this.mayRunScripts()
        ? this.choice().scriptAtWeightReachedId
        : 0;
    // It may stand from now on, whatever becomes of the stop.
    this.brews = false;
    return this.shotStop.insist(() => this.sendStop(cause, script));
  }

  public weightStop(): WeightStopTarget | null {
    const { scriptAtWeightReachedNumber, brew_by_weight_active } =
      this.choice();
    // As long as its field has the focus, the weight is still text.
    const grams = positiveDecimal(scriptAtWeightReachedNumber);
    return grams > 0 && this.isStartedByApp()
      ? {
          grams,
          lag: this.driver.getResidualLagTime(),
          ahead: brew_by_weight_active === true,
        }
      : null;
  }

  public async brewsOn(): Promise<boolean> {
    try {
      return (await this.status()) === RUNS_SCRIPT;
    } catch {
      return false;
    }
  }

  /** Rejects as start() does. A time that is taken back can bring another one in the same shot. */
  public async firstDrip(): Promise<void> {
    const { scriptAtFirstDripId } = this.choice();
    if (
      scriptAtFirstDripId > 0 &&
      this.listening?.current &&
      !this.hasDripped &&
      this.mayRunScripts()
    ) {
      this.hasDripped = true;
      await this.run('First drip script', scriptAtFirstDripId);
    }
  }

  /** Nothing of the shot before counts for the next one. */
  private expectShot(): void {
    this.shotStop = this.shotStop.next();
    this.brews = false;
    this.hasDripped = false;
  }

  private choice(): Readonly<Partial<XeniaChoice>> {
    return this.options.choice() ?? {};
  }

  private isStartedByApp(): boolean {
    return shotStart({ type: this.type, choice: this.choice() }) === 'app';
  }

  private mayRunScripts(): boolean {
    return this.brews && this.isStartedByApp();
  }

  private read(listening: MachineListening, beat: number): void {
    this.quietFor = beat === 0 ? 0 : this.quietFor + 1;
    if (this.quietFor === BEATS_UNTIL_LOST) {
      listening.current?.lost();
    }
    void this.driver.fetchPressureAndTemperature(
      listening.untilEnd(() => {
        const pressure = toHundredth(this.driver.getPressure());
        const temperature = toHundredth(this.driver.getTemperature());
        if (pressure !== undefined || temperature !== undefined) {
          this.quietFor = 0;
          listening.listener.frame({
            ...(pressure !== undefined && { pressure }),
            ...(temperature !== undefined && { temperature }),
          });
        }
      }),
    );
  }

  private readTargetTemperature(listening: MachineListening): void {
    void this.driver.fetchAndSetDeviceTemperature(
      listening.untilEnd(() => {
        const celsius = this.driver.getDevicetemperature();
        if (celsius > STANDBY_CELSIUS) {
          listening.listener.frame({
            targetTemperature: roundedNumber(celsius, 2),
          });
        }
      }),
    );
  }

  /** Undefined where the answer is an error, which says nothing about the script. */
  private async status(): Promise<number | undefined> {
    const { MA_STATUS } = (await this.driver.getOverview()) as {
      MA_STATUS?: number;
    };
    return MA_STATUS;
  }

  /** Starts a script that does not run a second time, but not a third. */
  private async startAgain(listening: MachineListening): Promise<void> {
    try {
      const status = await this.status();
      if (
        status !== undefined &&
        status !== RUNS_SCRIPT &&
        !listening.ended &&
        this.mayRunScripts()
      ) {
        listening.listener.notice(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_RETRY',
        );
        await this.run('Start script - again', this.choice().scriptStartId);
      }
    } catch {
      // Without an answer nobody knows whether it runs, and a start that failed was told.
    }
  }

  /** @param script the one to run in place of the stop; 0 for none */
  private async sendStop(
    cause: MachineStopCause,
    script: number,
  ): Promise<MachineStopResult> {
    try {
      if (script > 0) {
        await this.run('Weight reached script', script);
      } else {
        await this.give(
          this.driver.stopScript(),
          `${STOP_NOTE[cause]} - ${this.options.nameOfGeneral('STOP')} (0)`,
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_STOP_FAILED',
        );
      }
      return 'sent';
    } catch {
      return 'failed';
    }
  }

  private run(what: string, script: number): Promise<void> {
    return this.give(
      this.driver.startScript(script),
      `${what} - ${this.nameOf(script)} (${script})`,
      'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
    );
  }

  /** The user is told also after the end when the machine did not take an order: it may run on. */
  private async give(
    order: Promise<unknown>,
    note: string,
    failed: string,
  ): Promise<void> {
    const listener = this.listening?.listener;
    listener?.note?.(note, order);
    try {
      await order;
    } catch (error) {
      listener?.notice(failed);
      throw error;
    }
  }

  /** Its owner can have deleted a script that the brew still names. */
  private nameOf(script: number): string {
    return script <= LAST_GENERAL_SCRIPT
      ? this.options.nameOfGeneral(script)
      : (this.driver.scriptList.find(({ INDEX }) => INDEX === script)?.TITLE ??
          'Script not found');
  }
}
