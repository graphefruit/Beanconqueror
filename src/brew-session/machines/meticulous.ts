import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IMeticulousParams } from '../../interfaces/preparationDevices/meticulous/iMeticulousParams';
import { shotStart } from '../rules/start-rules';
import type { WeightStopTarget } from '../rules/weight-stop';
import type {
  BrewMachine,
  MachineFrame,
  MachineListener,
  MachineOptions,
  MachineStopResult,
} from './brew-machine';
import { MachineListening } from './machine-listening';
import {
  frameOf,
  MeticulousReader,
  type MeticulousReportSource,
} from './meticulous-reader';

/**
 * Longer than a profile takes to load. Somebody may have their hands at the
 * machine by then, so it does not begin any more.
 */
const START_WITHIN_MS = 20_000;

/** What a brew needs of the driver. */
export type MeticulousDriver = MeticulousReportSource &
  Pick<MeticulousDevice, 'loadProfileByID' | 'startExecute'>;

/** For a request that failed the driver gives nothing, else what the machine answered: that can be an error, too. */
function isRefusal(answer: unknown): boolean {
  return (
    answer === undefined ||
    (answer as { error?: unknown } | null)?.error !== undefined
  );
}

/**
 * A Meticulous. It weighs the coffee itself, reports each shot, also one that
 * was started at it, and ends each by its profile: the app cannot stop it.
 */
export class MeticulousBrewMachine implements BrewMachine {
  public readonly type = PreparationDeviceType.METICULOUS;
  private listening: MachineListening | undefined;
  /** That of the last listening, which knows of a loss also after the end. */
  private reader: MeticulousReader | undefined;
  /** Settled once the start is through; undefined as long as the brew has given none. */
  private starting: Promise<void> | undefined;

  constructor(
    private readonly driver: MeticulousDriver,
    private readonly options: MachineOptions<IMeticulousParams>,
  ) {}

  public isAway(): boolean {
    return !this.driver.isConnected();
  }

  /**
   * Loads the chosen profile, then starts it, but not for a brew that ended
   * meanwhile, nor long after the tap. Without a profile it does nothing. Its
   * driver does not tell when the machine refuses the start itself.
   */
  public start(): Promise<void> {
    this.starting = this.startProfile(this.listening);
    return this.starting;
  }

  public listen(listener: MachineListener, resumed: boolean): () => void {
    const listening = MachineListening.inPlaceOf(this.listening, listener);
    this.listening = listening;
    this.starting = undefined;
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

  /** Its driver keeps the last report also while the connection is away. */
  public standing(): MachineFrame | undefined {
    const isGone = this.isAway() || this.reader?.isSilent();
    const report = isGone ? undefined : this.driver.getActualShotData();
    return report && frameOf(report);
  }

  private async startProfile(
    listening: MachineListening | undefined,
  ): Promise<void> {
    const choice: Partial<IMeticulousParams> = this.options.choice() ?? {};
    if (shotStart({ type: this.type, choice }) !== 'app') {
      return;
    }
    const asked = Date.now();
    const answer = await this.driver.loadProfileByID(choice.chosenProfileId);
    if (listening?.ended) {
      return;
    }
    // After a refusal it would brew with the profile that was loaded before.
    if (isRefusal(answer) || Date.now() - asked > START_WITHIN_MS) {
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
    const wasAway = this.isAway();
    // The driver says yes at once while an attempt from before is still open.
    const connected = (await this.driver.connectToSocket()) && !this.isAway();
    if (connected && wasAway && !resumed) {
      listening.current?.reachable?.();
    }
    // A shot that runs while the profile still loads is not the one of the
    // brew. After a start that failed one may still be started at the machine.
    const started = connected && (await this.isStarted());
    if (listening.ended) {
      return;
    }
    if (!connected) {
      listening.listener.unreachable();
    } else if (!resumed) {
      listening.listener.awaitsShot?.(
        started
          ? 'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_LOADED_SHOT_STARTING'
          : undefined,
      );
    }
    this.reader = new MeticulousReader(this.driver, listening, {
      resumed,
      toldLost: !connected,
      before: this.reader,
    });
    this.reader.begin();
  }

  /** Waits for the start. False once that has failed, true also where the brew has given none. */
  private isStarted(): Promise<boolean> {
    return (this.starting ?? Promise.resolve()).then(
      () => true,
      () => false,
    );
  }
}
