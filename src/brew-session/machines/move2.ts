import { interval } from 'rxjs';

import type {
  Move2Device,
  Move2Params,
} from '../../classes/preparationDevice/move2/move2Device';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { positiveDecimal } from '../../stores/core/number-text';
import { roundedNumber } from '../../stores/core/rounded-number';
import type { MachineStopCause } from '../rules/machine-stop-rules';
import type { WeightStopTarget } from '../rules/weight-stop';
import type {
  BrewMachine,
  LateMachineOptions,
  MachineFrame,
  MachineListener,
  MachineStopResult,
} from './brew-machine';
import { hearerOf, MachineListening } from './machine-listening';
import { ShotStop } from './shot-stop';

const READ_MS = 100;

/** What a brew needs of the driver, which looks for a lost connection by itself. */
export type Move2Driver = Pick<
  Move2Device,
  | 'startShot'
  | 'stopShot'
  | 'getPressure'
  | 'getTemperature'
  | 'getResidualLagTime'
>;

export interface Move2Options extends LateMachineOptions<Move2Params> {
  /** Out of reach, the driver keeps the values from before. */
  readonly inReach: () => boolean;
}

/** Before its first report it counts as 0 bar. */
function frameOf(
  pressure: number | undefined,
  temperature: number | undefined,
): MachineFrame {
  return {
    pressure: roundedNumber(pressure, 2),
    ...(temperature !== undefined && { temperature }),
  };
}

/**
 * A Move 2. The app starts and stops its shots, as it reports none of them,
 * and reads its pressure.
 */
export class Move2BrewMachine implements BrewMachine {
  public readonly type = PreparationDeviceType.MOVE2;
  private listening: MachineListening | undefined;
  /**
   * The temperature of the boiler before the shot. It drops while water leaves
   * the boiler, so this one counts for the whole shot.
   */
  private startTemperature: number | undefined;
  /** At the last look of who listens; a brew that begins without it has lost nothing. */
  private wasInReach = false;
  private shotStop = new ShotStop();

  constructor(
    private readonly driver: Move2Driver,
    private readonly options: Move2Options,
  ) {}

  public async start(): Promise<void> {
    const hearer = hearerOf(this.listening, this.options);
    this.shotStop = this.shotStop.next();
    try {
      await this.driver.startShot(this.options.choice());
    } catch (error) {
      hearer.notice('PREPARATION_DEVICE.SHOT_START_FAILED');
      throw error;
    }
    if (this.shotStop.asked) {
      // A start is several writes, and the last of them begins the shot: a stop
      // that came meanwhile was too early.
      this.shotStop = this.shotStop.next();
      await this.stop('brewOver');
    }
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    const listening = MachineListening.inPlaceOf(this.listening, listener);
    this.listening = listening;
    this.shotStop = this.shotStop.next();
    this.wasInReach = false;
    if (!resumed) {
      this.startTemperature = undefined;
    }
    listening.follow(interval(READ_MS), () => this.read(listener));
    return listening.end;
  }

  public stop(cause: MachineStopCause): Promise<MachineStopResult> {
    return this.shotStop.insist(() => this.sendStop(cause));
  }

  public weightStop(): WeightStopTarget | null {
    // As long as its field has the focus, the weight is still text.
    const grams = positiveDecimal(this.options.choice()?.stopAtWeight);
    return grams > 0
      ? {
          grams,
          lag: this.driver.getResidualLagTime(),
          ahead: true,
        }
      : null;
  }

  public standing(): MachineFrame | undefined {
    const pressure = this.driver.getPressure();
    return this.options.inReach() && pressure !== undefined
      ? frameOf(pressure, this.driver.getTemperature())
      : undefined;
  }

  private read(listener: MachineListener): void {
    const { wasInReach } = this;
    this.wasInReach = this.options.inReach();
    if (!this.wasInReach) {
      if (wasInReach) {
        listener.lost();
      }
      return;
    }
    this.startTemperature ??= this.driver.getTemperature();
    listener.frame(frameOf(this.driver.getPressure(), this.startTemperature));
  }

  private async sendStop(cause: MachineStopCause): Promise<MachineStopResult> {
    const hearer = hearerOf(this.listening, this.options);
    try {
      await this.driver.stopShot();
    } catch {
      hearer.notice('PREPARATION_DEVICE.SHOT_STOP_FAILED');
      return 'failed';
    }
    if (cause !== 'brewOver') {
      hearer.notice('PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED');
    }
    return 'sent';
  }
}
