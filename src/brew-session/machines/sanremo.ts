import type { SanremoShotReference } from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type { SanremoShotData } from '../../classes/preparationDevice/sanremo/sanremoShotData';
import type {
  SanremoStopResult,
  SanremoYOUDevice,
} from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import {
  sanremoProgramTarget,
  sanremoWeightStopArmed,
} from '../../stores/brews/sanremo-brew-rules';
import { positiveDecimal } from '../../stores/core/number-text';
import {
  brewStopProgram,
  type StopProgram,
} from '../../stores/preparations/stop-weight-rules';
import type { MachineStopCause } from '../rules/machine-stop-rules';
import { shotStart } from '../rules/start-rules';
import type { WeightStopTarget } from '../rules/weight-stop';
import type {
  BrewMachine,
  LateMachineOptions,
  MachineFrame,
  MachineListener,
  MachineStopResult,
  ReportedShot,
} from './brew-machine';
import { hearerOf, MachineListening } from './machine-listening';
import {
  frameOf,
  programOf,
  reportedShot,
  SanremoReader,
  shotNow,
  type SanremoStatusSource,
} from './sanremo-reader';
import { SanremoStop, type SanremoStopDriver } from './sanremo-stop';
import { mayBrewOn, ShotStop } from './shot-stop';

/** What a brew needs of the driver. */
export type SanremoDriver = SanremoStatusSource &
  SanremoStopDriver &
  Pick<
    SanremoYOUDevice,
    'startShot' | 'startSlot' | 'holdWeightStop' | 'sendYoumodFinalWeight'
  >;

/** What a Sanremo YOU needs of the brew besides its choice. */
export interface SanremoOptions extends LateMachineOptions<ISanremoYOUParams> {
  /** Seconds the coffee runs on after a stop of this program; `single` is a place. */
  readonly lag: (program: StopProgram) => number;
  readonly scaleConnected: () => boolean;
  /** A shot with the paddle counts like one of a program. */
  readonly paddleCounts: boolean;
  /** Each program stops at a weight of its own; else one weight holds for all. */
  readonly weightPerProgram: boolean;
}

const STOP_RESULT: Readonly<Record<SanremoStopResult, MachineStopResult>> = {
  confirmed: 'confirmed',
  sent_over_http: 'sent',
  failed: 'failed',
  not_connected: 'notConnected',
  connection_lost: 'connectionLost',
  not_running: 'notRunning',
  aborted: 'aborted',
};

/**
 * A Sanremo YOU, with its own firmware or with YOUmod. The driver tells the two
 * apart: only YOUmod hears that the app holds a weight, and what was in the
 * cup. The first has to reach it before the shot, so a brew listens before it
 * starts one.
 */
export class SanremoBrewMachine implements BrewMachine {
  public readonly type = PreparationDeviceType.SANREMO_YOU;
  /**
   * The last one. What becomes of a start or a stop is told also after its
   * end: "Done" ends the listening at once, while the stop takes seconds.
   */
  private listening: MachineListening | undefined;
  /** That of the last listening, which knows its shots also after the end. */
  private reader: SanremoReader | undefined;
  private shotStop = new ShotStop();
  /** The shot that was shown when its stop was asked for. */
  private stoppedShot: SanremoShotReference | undefined;
  /** What the machine had reported when that went out last. */
  private statusAtStop: SanremoShotData | undefined;
  /** The one that has to wait, until it goes out; aborted where nobody wants its shot any more. */
  private waitingStart: AbortController | undefined;
  private readonly safeStop: SanremoStop;

  public constructor(
    private readonly driver: SanremoDriver,
    private readonly options: SanremoOptions,
  ) {
    this.safeStop = new SanremoStop(driver);
  }

  /** Rejects when the machine did not take it, after the user was told so. */
  public async start(): Promise<void> {
    if (!this.startsShots()) {
      return;
    }
    this.shotStop = new ShotStop();
    const { underWatch } = this.safeStop;
    if (underWatch !== undefined && !(await this.isWantedAfter(underWatch))) {
      return;
    }
    const hearer = hearerOf(this.listening, this.options);
    const { selectedMode, slot } = this.options.choice();
    const start =
      selectedMode === SanremoYOUMode.SLOT_CONTROLLING
        ? this.driver.startSlot(slot)
        : this.driver.startShot(selectedMode);
    this.safeStop.expectShot(start);
    try {
      await start;
    } catch (error) {
      hearer.notice('PREPARATION_DEVICE.SHOT_START_FAILED');
      throw error;
    }
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    const listening = MachineListening.inPlaceOf(this.listening, listener);
    this.listening = listening;
    const { shotStop: lastStop, stoppedShot, statusAtStop } = this;
    this.shotStop = new ShotStop();
    if (resumed) {
      this.safeStop.takeBack();
    }
    listening.onEnd(this.driver.holdWeightStop(() => this.holdsWeight()));
    this.reader = new SanremoReader(this.driver, listening, {
      paddleCounts: this.options.paddleCounts,
      resumed,
      // The shot of the brew before may show for a moment longer. After a break of the
      // connection nobody knows whether the machine has taken its stop, nor whether it is
      // that one at all, as the driver has not seen another one begin. Where the app
      // starts them, it is the one of this brew, but none before that start has gone out.
      isOver: (status) =>
        this.startWaits() ||
        (this.driver.getShotReference() === stoppedShot &&
          (status.reconnectionCounter === statusAtStop.reconnectionCounter
            ? lastStop.isSent
            : !this.startsShots() && !hasBegunAnew(statusAtStop, status))),
    });
    this.reader.begin();
    return listening.end;
  }

  /**
   * An app that only records stops nothing, also when it sees the shot. One
   * that someone starts at the machine in the same brew gets a stop of its own.
   *
   * A dry coffee stops only the shot it belongs to, and only where nothing has asked
   * for its stop before: once that was not confirmed, the user is at the machine, and
   * the button and this one together would start it again.
   */
  public stop(cause: MachineStopCause): Promise<MachineStopResult> {
    this.waitingStart?.abort();
    const isDry = cause === 'ranDry';
    if (this.onlyRecords() || (isDry && this.reader?.anotherSeen)) {
      return Promise.resolve('notRunning');
    }
    const shot = this.driver.getShotReference();
    if (shot !== this.stoppedShot) {
      this.stoppedShot = shot;
      this.shotStop = new ShotStop();
    }
    return isDry && this.shotStop.asked
      ? Promise.resolve('notRunning')
      : this.shotStop.ask(() => this.sendStop(cause));
  }

  public startWaits(): boolean {
    return this.waitingStart?.signal.aborted === false;
  }

  public weightStop(): WeightStopTarget | null {
    const choice = this.options.choice();
    if (!choice || this.onlyRecords()) {
      return null;
    }
    if (!this.options.weightPerProgram) {
      const program = brewStopProgram(this.type, choice.selectedMode);
      // A place is none of the programs. It counts as that of a machine without any.
      return this.stopAt(choice.stopAtWeight, program ?? 'single');
    }
    const target = sanremoProgramTarget(shotNow(this.driver), choice);
    return target
      ? this.stopAt(target.targetWeight, programOf(target.program))
      : null;
  }

  public runningShot(): ReportedShot | undefined {
    return this.driver.getActualShotData().statusPhase === 0
      ? undefined
      : reportedShot(this.driver);
  }

  /** The form leaves its connection closed until a brew listens, so before that nothing is known. */
  public standing(): MachineFrame | undefined {
    return this.driver.hasStatus()
      ? frameOf(this.driver.getActualShotData())
      : undefined;
  }

  public endsUnseen(): boolean {
    return (
      !this.driver.hasStatus() &&
      this.shotStop.asked &&
      this.driver.getShotReference() === this.stoppedShot
    );
  }

  public finalWeight(grams: number): void {
    if (!this.onlyRecords()) {
      this.driver.sendYoumodFinalWeight(grams);
    }
  }

  /** The app does so for this brew, and nobody at the machine. */
  private startsShots(): boolean {
    const choice = this.options.choice() ?? {};
    return shotStart({ type: this.type, choice }) === 'app';
  }

  /**
   * A start waits for the stop of the shot before, see `underWatch`, and then until the
   * brew is ready for it. Resolves whether it is still wanted: a stop and the end of the
   * brew take it back, and so does another choice that the app starts nothing for.
   */
  private async isWantedAfter(stop: Promise<unknown>): Promise<boolean> {
    const { listening } = this;
    const start = new AbortController();
    this.waitingStart = start;
    listening?.onEnd(() => start.abort());
    const isWanted = () => !start.signal.aborted && this.startsShots();
    await stop;
    if (isWanted() && (await listening?.listener.startsLate?.()) === false) {
      start.abort();
    }
    if (this.waitingStart === start) {
      this.waitingStart = undefined;
    }
    return isWanted();
  }

  private onlyRecords(): boolean {
    return this.options.choice()?.selectedMode === SanremoYOUMode.LISTENING;
  }

  private async sendStop(cause: MachineStopCause): Promise<MachineStopResult> {
    this.statusAtStop = this.driver.getActualShotData();
    const hearer = hearerOf(this.listening, this.options);
    const onResend = () =>
      hearer.notice('PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_IGNORED_RESENT');
    const answer = await (cause === 'ranDry'
      ? this.safeStop.sendIfItBrewsOn(onResend)
      : this.safeStop.send(onResend));
    const result = STOP_RESULT[answer];
    const notice = stopNotice(result, cause);
    if (notice) {
      hearer.notice(notice);
    }
    return result;
  }

  private stopAt(
    weight: unknown,
    program: StopProgram,
  ): WeightStopTarget | null {
    // As long as its field has the focus, the weight is still text.
    const grams = positiveDecimal(weight);
    return grams > 0
      ? { grams, lag: this.options.lag(program), ahead: true }
      : null;
  }

  /** YOUmod gives up its own limit for a shot only while this is true. */
  private holdsWeight(): boolean {
    const choice = this.options.choice();
    return (
      !!choice &&
      sanremoWeightStopArmed({
        mode: choice.selectedMode,
        baristaMode: this.options.weightPerProgram,
        scaleConnected: this.options.scaleConnected(),
        params: choice,
        shot: this.driver.getActualShotData().statusPhase
          ? this.driver.getShotReference()
          : undefined,
      })
    );
  }
}

/**
 * Whether another shot runs than the one of `before`: each counts its volume from 0 on. As
 * in hasSanremoVolumeRestarted(), a 0 itself tells nothing: it may be cleared at the end.
 */
function hasBegunAnew(before: SanremoShotData, now: SanremoShotData): boolean {
  return now.counterVol > 0 && now.counterVol < before.counterVol;
}

/** What the user is told of a stop that did not come from a tap, by what became of it. */
const STOP_NOTICE: Readonly<Partial<Record<MachineStopResult, string>>> = {
  confirmed: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED',
  // Over HTTP nobody confirms it.
  sent: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_SENT',
};

/** What the user has to know of a stop: that the shot is over, or that it may run on. */
function stopNotice(
  result: MachineStopResult,
  cause: MachineStopCause,
): string | undefined {
  if (mayBrewOn(result)) {
    return 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_NOT_CONFIRMED';
  }
  return cause === 'brewOver' ? undefined : STOP_NOTICE[result];
}
