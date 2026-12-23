import { interval } from 'rxjs';

import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { MeticulousShotData } from '../../classes/preparationDevice/meticulous/meticulousShotData';
import { machineFlow } from '../../stores/brews/shot-end-rules';
import { roundedNumber } from '../../stores/core/rounded-number';
import type { MachineFrame, MachineListener } from './brew-machine';
import type { MachineListening } from './machine-listening';

/** It reports about as often; the driver keeps the last report and tells nobody. */
const READ_EVERY_MS = 100;

/** What is read of the driver. */
export type MeticulousReportSource = Pick<
  MeticulousDevice,
  'connectToSocket' | 'getActualShotData'
>;

/** What the driver holds now. It goes on changing that object, so a brew gets one of its own. */
function frameOf(shot: MeticulousShotData): MachineFrame {
  const flow = machineFlow(shot.gravimetric_flow);
  return {
    pressure: roundedNumber(shot.pressure, 2),
    weight: {
      actual: shot.weight,
      old: shot.oldWeight,
      smoothed: shot.smoothedWeight,
      oldSmoothed: shot.oldSmoothedWeight,
      notMutatedWeight: shot.weight,
    },
    ...(flow !== undefined && { flow }),
  };
}

/**
 * Reads a Meticulous for one listener: tells it each shot, and what the machine
 * measures while one runs. It has the only timer for that.
 */
export class MeticulousReader {
  /** At the last look; undefined before the first one of a resumed brew, which knows its shot. */
  private shotRuns: boolean | undefined;

  public constructor(
    private readonly driver: MeticulousReportSource,
    private readonly listening: MachineListening,
    resumed: boolean,
  ) {
    this.shotRuns = resumed ? undefined : false;
  }

  public begin(): void {
    this.listening.follow(interval(READ_EVERY_MS), () => this.read());
  }

  /** Undefined once it is over, also when a report has just ended it. */
  private get listener(): MachineListener | undefined {
    return this.listening.ended ? undefined : this.listening.listener;
  }

  private read(): void {
    const shot = this.driver.getActualShotData();
    if (!shot) {
      // It has reported nothing since the app connected.
      return;
    }
    this.noteShot(shot);
    if (this.shotRuns) {
      this.listener?.frame(frameOf(shot));
    }
  }

  private noteShot({ extracting, loaded_profile }: MeticulousShotData): void {
    const before = this.shotRuns;
    this.shotRuns = extracting ?? before;
    if (before === undefined || before === this.shotRuns) {
      return;
    }
    const { listener, listening } = this;
    if (this.shotRuns) {
      listener?.shotStarted(
        { profile: loaded_profile },
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
      );
      return;
    }
    listening.end();
    listener?.shotEnded();
    listener?.notice('PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED');
  }
}
