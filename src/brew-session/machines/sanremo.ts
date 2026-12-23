import { sanremoProgramLag } from '../../classes/preparationDevice/sanremo/sanremo-programs';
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
import { sanremoBrewLag } from '../../stores/preparations/machine-rules';
import {
  brewStopProgram,
  type StopProgram,
} from '../../stores/preparations/stop-weight-rules';
import { shotStart } from '../rules/start-rules';
import type {
  BrewMachine,
  MachineListener,
  MachineStopCause,
  MachineStopResult,
  WeightStopTarget,
} from './brew-machine';
import {
  programOf,
  SanremoReader,
  shotNow,
  type SanremoStatusSource,
} from './sanremo-reader';

/** What a brew needs of the driver. */
export type SanremoDriver = SanremoStatusSource &
  Pick<
    SanremoYOUDevice,
    | 'startShot'
    | 'startSlot'
    | 'stopActualShot'
    | 'holdWeightStop'
    | 'sendYoumodFinalWeight'
  >;

/** What changes while the form is open is asked for each time it is needed. */
export interface SanremoOptions {
  /** Mode, place and weights the user chose; undefined while the brew has none. */
  readonly choice: () => Readonly<ISanremoYOUParams> | undefined;
  /** What the machine page stores, the lags among it. */
  readonly customParams: () => Readonly<Record<string, unknown>>;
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
  private endListening: (() => void) | undefined;
  /**
   * Who listened last. What becomes of a start or a stop is told also after
   * the end: "Done" ends the listening at once, while the stop takes seconds.
   */
  private listener: MachineListener | undefined;

  public constructor(
    private readonly driver: SanremoDriver,
    private readonly options: SanremoOptions,
  ) {}

  /** Rejects when the machine did not take it, after the user was told so. */
  public async start(): Promise<void> {
    const choice: Partial<ISanremoYOUParams> = this.options.choice() ?? {};
    if (shotStart({ type: this.type, choice }) !== 'app') {
      return;
    }
    const { listener } = this;
    try {
      await (choice.selectedMode === SanremoYOUMode.SLOT_CONTROLLING
        ? this.driver.startSlot(choice.slot)
        : this.driver.startShot(choice.selectedMode));
    } catch (error) {
      listener?.notice('PREPARATION_DEVICE.SHOT_START_FAILED');
      throw error;
    }
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    this.endListening?.();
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

  /**
   * The driver sends nothing to a machine that stands, as the same command
   * would start it. An app that only records stops nothing either.
   */
  public async stop(cause: MachineStopCause): Promise<MachineStopResult> {
    if (this.options.choice()?.selectedMode === SanremoYOUMode.LISTENING) {
      return 'notRunning';
    }
    const { listener } = this;
    const answer = await this.driver.stopActualShot(() =>
      listener?.notice(
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_IGNORED_RESENT',
      ),
    );
    const result = STOP_RESULT[answer];
    const notice = stopNotice(result, cause);
    if (notice) {
      listener?.notice(notice);
    }
    return result;
  }

  public weightStop(): WeightStopTarget | null {
    const choice = this.options.choice();
    if (!choice || choice.selectedMode === SanremoYOUMode.LISTENING) {
      return null;
    }
    return this.options.weightPerProgram
      ? this.stopOfRunningProgram(choice)
      : this.stopOfBrew(choice);
  }

  public finalWeight(grams: number): void {
    this.driver.sendYoumodFinalWeight(grams);
  }

  private stopOfBrew({
    selectedMode,
    stopAtWeight,
  }: Readonly<ISanremoYOUParams>): WeightStopTarget | null {
    const program = brewStopProgram(this.type, selectedMode);
    const lag = sanremoBrewLag(this.options.customParams(), program);
    return stopAt(stopAtWeight, program, lag);
  }

  private stopOfRunningProgram(
    choice: Readonly<ISanremoYOUParams>,
  ): WeightStopTarget | null {
    const target = sanremoProgramTarget(shotNow(this.driver), choice);
    if (!target) {
      return null;
    }
    const lag = sanremoProgramLag(this.options.customParams(), target.program);
    return stopAt(target.targetWeight, programOf(target.program), lag);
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

/** A place is none of the programs. Its stop is that of a machine without any, with the one lag of all brews. */
function stopAt(
  weight: unknown,
  program: StopProgram | undefined,
  lag: number,
): WeightStopTarget | null {
  // As long as its field has the focus, the weight is still text.
  const grams = positiveDecimal(weight);
  return grams > 0
    ? { program: program ?? 'single', grams, lag, ahead: true }
    : null;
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
