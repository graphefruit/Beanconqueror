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
import { shotStart } from '../rules/start-rules';
import type {
  BrewMachine,
  MachineListener,
  MachineOptions,
  MachineStopCause,
  MachineStopResult,
  ReportedShot,
  WeightStopTarget,
} from './brew-machine';
import {
  programOf,
  reportedShot,
  SanremoReader,
  shotNow,
  type SanremoStatusSource,
} from './sanremo-reader';
import { SanremoStop, type SanremoStopDriver } from './sanremo-stop';

/** What a brew needs of the driver. */
export type SanremoDriver = SanremoStatusSource &
  SanremoStopDriver &
  Pick<
    SanremoYOUDevice,
    'startShot' | 'startSlot' | 'holdWeightStop' | 'sendYoumodFinalWeight'
  >;

/** What a Sanremo YOU needs of the brew besides its choice. */
export interface SanremoOptions extends MachineOptions<ISanremoYOUParams> {
  /** Seconds the coffee runs on after a stop of this program; `single` is a place. */
  readonly lag: (program: StopProgram) => number;
  readonly scaleConnected: () => boolean;
  /** A shot with the paddle counts like one of a program. */
  readonly paddleCounts: boolean;
  /** Each program stops at a weight of its own; else one weight holds for all. */
  readonly weightPerProgram: boolean;
  /**
   * Gets what becomes of a start or a stop as long as nobody has listened yet:
   * a brew can end on a machine that was chosen in the middle of it.
   */
  readonly notice: MachineListener['notice'];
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
  private endListening: (() => void) | undefined;
  /**
   * Who listened last. What becomes of a start or a stop is told also after
   * the end: "Done" ends the listening at once, while the stop takes seconds.
   */
  private listener: MachineListener | undefined;
  private readonly shotStop: SanremoStop;

  public constructor(
    private readonly driver: SanremoDriver,
    private readonly options: SanremoOptions,
  ) {
    this.shotStop = new SanremoStop(driver);
  }

  /** Rejects when the machine did not take it, after the user was told so. */
  public async start(): Promise<void> {
    const choice: Partial<ISanremoYOUParams> = this.options.choice() ?? {};
    if (shotStart({ type: this.type, choice }) !== 'app') {
      return;
    }
    const told = this.listener ?? this.options;
    const start =
      choice.selectedMode === SanremoYOUMode.SLOT_CONTROLLING
        ? this.driver.startSlot(choice.slot)
        : this.driver.startShot(choice.selectedMode);
    this.shotStop.expectShot(start);
    try {
      await start;
    } catch (error) {
      told.notice('PREPARATION_DEVICE.SHOT_START_FAILED');
      throw error;
    }
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    this.endListening?.();
    if (resumed) {
      this.shotStop.takeBack();
    }
    this.listener = listener;
    const letGo = this.driver.holdWeightStop(() => this.holdsWeight());
    const reader = new SanremoReader(
      this.driver,
      listener,
      this.options.paddleCounts,
      resumed,
    );
    void reader.begin();
    const end = () => {
      // Another listener may have taken its place.
      if (this.endListening === end) {
        this.endListening = undefined;
        reader.end();
        letGo();
      }
    };
    this.endListening = end;
    return end;
  }

  /** An app that only records stops nothing, also when it sees the shot. */
  public async stop(cause: MachineStopCause): Promise<MachineStopResult> {
    if (this.onlyRecords()) {
      return 'notRunning';
    }
    const told = this.listener ?? this.options;
    const answer = await this.shotStop.send(() =>
      told.notice('PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_IGNORED_RESENT'),
    );
    const result = STOP_RESULT[answer];
    const notice = stopNotice(result, cause);
    if (notice) {
      told.notice(notice);
    }
    return result;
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

  public finalWeight(grams: number): void {
    if (!this.onlyRecords()) {
      this.driver.sendYoumodFinalWeight(grams);
    }
  }

  private onlyRecords(): boolean {
    return this.options.choice()?.selectedMode === SanremoYOUMode.LISTENING;
  }

  private stopAt(
    weight: unknown,
    program: StopProgram,
  ): WeightStopTarget | null {
    // As long as its field has the focus, the weight is still text.
    const grams = positiveDecimal(weight);
    return grams > 0
      ? { program, grams, lag: this.options.lag(program), ahead: true }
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

/** What the user has to know of a stop: that the shot is over, or that it may run on. */
function stopNotice(
  result: MachineStopResult,
  cause: MachineStopCause,
): string | undefined {
  switch (result) {
    case 'confirmed':
      return cause === 'weightReached'
        ? 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED'
        : undefined;
    case 'failed':
    case 'notConnected':
    case 'connectionLost':
      return 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_NOT_CONFIRMED';
    default:
      return undefined;
  }
}
