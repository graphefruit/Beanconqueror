import { interval } from 'rxjs';

import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { MeticulousShotData } from '../../classes/preparationDevice/meticulous/meticulousShotData';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IMeticulousParams } from '../../interfaces/preparationDevices/meticulous/iMeticulousParams';
import { machineFlow } from '../../stores/brews/shot-end-rules';
import { roundedNumber } from '../../stores/core/rounded-number';
import { shotStart } from '../rules/start-rules';
import type {
  BrewMachine,
  MachineFrame,
  MachineListener,
  MachineOptions,
  MachineStopResult,
  WeightStopTarget,
} from './brew-machine';
import { MachineListening } from './machine-listening';

const READ_MS = 100;

/** What a brew needs of the driver. */
export type MeticulousDriver = Pick<
  MeticulousDevice,
  'connectToSocket' | 'getActualShotData' | 'loadProfileByID' | 'startExecute'
>;

/** For a request that failed the driver gives nothing, else what the machine answered: that can be an error, too. */
function isRefusal(answer: unknown): boolean {
  return (
    answer === undefined ||
    (answer as { error?: unknown } | null)?.error !== undefined
  );
}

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
 * A Meticulous. It weighs the coffee itself, reports each shot, also one that
 * was started at it, and ends each by its profile: the app cannot stop it.
 */
export class MeticulousBrewMachine implements BrewMachine {
  public readonly type = PreparationDeviceType.METICULOUS;
  private listening: MachineListening | undefined;
  /** Settled once the start is through; undefined as long as the brew has given none. */
  private starting: Promise<void> | undefined;
  /** At the last look; undefined before the first one of a resumed brew, which knows its shot. */
  private shotRuns: boolean | undefined;

  constructor(
    private readonly driver: MeticulousDriver,
    private readonly options: MachineOptions<IMeticulousParams>,
  ) {}

  /**
   * Loads the chosen profile, then starts it, but not for a brew that ended
   * meanwhile. Without a profile it does nothing. Its driver does not tell when
   * the machine refuses the start itself.
   */
  public start(): Promise<void> {
    this.starting = this.startProfile(this.listening);
    return this.starting;
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    const listening = MachineListening.inPlaceOf(this.listening, listener);
    this.listening = listening;
    this.starting = undefined;
    this.shotRuns = resumed ? undefined : false;
    void this.awaitShot(listening, resumed);
    return listening.end;
  }

  /** Sends nothing. */
  public stop(): Promise<MachineStopResult> {
    return Promise.resolve('notRunning');
  }

  public weightStop(): WeightStopTarget | null {
    return null;
  }

  private async startProfile(
    listening: MachineListening | undefined,
  ): Promise<void> {
    const choice: Partial<IMeticulousParams> = this.options.choice() ?? {};
    if (shotStart({ type: this.type, choice }) !== 'app') {
      return;
    }
    const answer = await this.driver.loadProfileByID(choice.chosenProfileId);
    if (listening?.ended) {
      return;
    }
    if (isRefusal(answer)) {
      // It would brew with the profile that was loaded before.
      listening?.listener.notice(
        'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_NOT_LOADED',
      );
      throw new Error(`No profile "${choice.chosenProfileId}" was loaded`);
    }
    await this.driver.startExecute();
  }

  private async awaitShot(
    listening: MachineListening,
    resumed: boolean,
  ): Promise<void> {
    const connected = await this.driver.connectToSocket();
    // A shot that runs while the profile still loads is not the one of the
    // brew. After a start that failed one may still be started at the machine.
    const started = connected && (await this.isStarted());
    if (listening.ended) {
      return;
    }
    if (!connected) {
      listening.listener.unreachable();
      return;
    }
    if (started && !resumed) {
      listening.listener.awaitsShot?.(
        'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_LOADED_SHOT_STARTING',
      );
    }
    listening.follow(interval(READ_MS), () => this.read(listening));
  }

  /** Waits for the start. False once that has failed, true also where the brew has given none. */
  private isStarted(): Promise<boolean> {
    return (this.starting ?? Promise.resolve()).then(
      () => true,
      () => false,
    );
  }

  private read(listening: MachineListening): void {
    const shot = this.driver.getActualShotData();
    if (!shot) {
      // It has reported nothing since the app connected.
      return;
    }
    this.noteShot(listening, shot);
    if (this.shotRuns && !listening.ended) {
      listening.listener.frame(frameOf(shot));
    }
  }

  private noteShot(
    { listener, end }: MachineListening,
    { extracting, loaded_profile }: MeticulousShotData,
  ): void {
    const before = this.shotRuns;
    this.shotRuns = extracting ?? before;
    if (before === undefined || before === this.shotRuns) {
      return;
    }
    if (this.shotRuns) {
      listener.shotStarted(
        { profile: loaded_profile },
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
      );
    } else {
      end();
      listener.shotEnded();
      listener.notice('PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED');
    }
  }
}
