import type { BrewFlow } from '../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import type { AppOfBrew, BrewParts } from './brew-parts';
import type { LoadedShot } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import type { BrewAtItsEnd, StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';
import type { WeightStops } from './weight-stops';

export interface BrewDevicesOptions {
  readonly app: Pick<AppOfBrew, 'hasBluetooth' | 'settings'>;
  /** No brew has begun by now, and nobody has left. */
  readonly areFree: () => boolean;
}

/** Those that hear a device or tell it something. What is held of the shot is only read here. */
type PartsWithDevices = Pick<
  BrewParts,
  | 'brewSources'
  | 'holdScale'
  | 'machineLink'
  | 'madeUpReadings'
  | 'readingPath'
  | 'scaleLink'
  | 'sensorLinks'
  | 'sources'
  | 'standingReadings'
> & {
  readonly recorder: Pick<FlowRecorder, 'accepted' | 'flow'>;
  readonly weightStops: Pick<WeightStops, 'isStoppedAtWeight'>;
};

/** The scale beside a brew: 'weighed' has the coffee of that on it, 'idle' was only there. */
export type ScaleOfBrew = 'weighed' | 'idle' | undefined;

/**
 * What scale, sensors and machine are told as a brew opens, begins, stops, goes on and is thrown
 * away, and from when on they are heard. In which moment of the brew that is, and what is recorded
 * of it by then, is the affair of whoever runs it.
 */
export class BrewDevices {
  /**
   * The recording that has stopped last: what lies on the scale is of that, until the scale is set
   * back.
   */
  private lastStopped: BrewFlow | null = null;
  /** They are held for a brew that has stopped and can go on. Its scale is not read by then. */
  private isPaused = false;

  constructor(
    private readonly parts: PartsWithDevices,
    private readonly options: BrewDevicesOptions,
  ) {}

  /**
   * The scale is set back, then it is read and the sensors begin. Beside a `stored` brew they are
   * told nothing, but the scale is read. Resolves whether the brew is still there then.
   */
  public async open(stored: boolean): Promise<boolean> {
    const { readingPath, scaleLink, sensorLinks, standingReadings } =
      this.parts;
    standingReadings?.open();
    if (!this.options.app.hasBluetooth || scaleLink.connected()) {
      if (!stored && !(await this.setScaleBack())) {
        return false;
      }
      readingPath.showScale();
    }
    if (!stored) {
      sensorLinks.open();
    }
    return true;
  }

  /**
   * The brew begins, and keeps whoever measures it from now on. A machine that was away at the tap
   * can be back by the start, and measures all of it then.
   */
  public hold(): void {
    const { brewSources, machineLink, readingPath, scaleLink } = this.parts;
    scaleLink.releaseRecording();
    this.parts.holdScale();
    brewSources.hold(machineLink.part()?.isAway?.());
    readingPath.hold();
  }

  /** They measure it, and its machine gets the start. */
  public begin(by: StartCause): void {
    const { machineLink, madeUpReadings, readingPath, scaleLink, sensorLinks } =
      this.parts;
    madeUpReadings?.start();
    // The timer of the scale runs already where its button has started the brew.
    if (by !== 'scaleButton') {
      void scaleLink.timer(SCALE_TIMER_COMMAND.START);
    }
    readingPath.recordScale();
    readingPath.beside.begins();
    sensorLinks.start(by);
    machineLink.begin();
  }

  /** The scale is tared, so what lies on it is not that of the brew any more that has stopped last. */
  public forgetBrewBefore(): void {
    this.lastStopped = null;
  }

  public stop(cause: StopCause): void {
    const { machineLink, madeUpReadings, readingPath, scaleLink, sensorLinks } =
      this.parts;
    this.lastStopped = this.parts.recorder.flow;
    this.isPaused = true;
    scaleLink.doubleWeight(false);
    void scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    // In the very pass of the stop, or a cup that is lifted with it would stand in view.
    readingPath.leaveScale();
    sensorLinks.pause();
    machineLink.brewStopped(cause, this.atItsEnd());
    // Told to stop or not, it goes on to report, and would report its next shot: neither
    // belongs to a brew that is over. A series reads it anew with its reset.
    machineLink.leave();
    madeUpReadings?.stop();
  }

  public goOn(by: StartCause): void {
    const { machineLink, readingPath, scaleLink, sensorLinks } = this.parts;
    this.isPaused = false;
    // That of the recording stays, also where it dropped in the pause.
    this.parts.holdScale();
    if (scaleLink.readsConnected()) {
      if (by !== 'scaleButton') {
        void scaleLink.timer(SCALE_TIMER_COMMAND.START);
      }
      readingPath.recordScale();
    }
    sensorLinks.resume();
    machineLink.resume();
  }

  /**
   * Whether that shot can go on once it is shown: one that something has stopped can. Not where a
   * scale has weighed it that was set back since, or in another session, as it would count from 0 g
   * again.
   */
  public canGoOnWith(shot: LoadedShot | undefined): boolean {
    const { flow, stoppedBy = null, suppliers } = shot ?? {};
    return (
      stoppedBy !== null &&
      (suppliers?.weight !== 'scale' || flow === this.lastStopped)
    );
  }

  /**
   * That shot is there by now in place of what was here, or none, of which no device is told. One
   * that `canGoOn` is measured by what is there now, as in its pause. Beside any other they are as
   * before a brew, so the scale is read again that the one before has left with its stop.
   */
  public show(shot: LoadedShot | undefined, canGoOn: boolean): void {
    const { brewSources, readingPath, scaleLink, sensorLinks } = this.parts;
    brewSources.release();
    if (!shot) {
      // Beside another one the scale of the brew before stays its own, as that can come back.
      scaleLink.releaseRecording();
      sensorLinks.forgetBrew();
    }
    if (canGoOn) {
      brewSources.hold();
      readingPath.hold();
    }
    if (canGoOn && !this.isPaused) {
      readingPath.returnToBrew();
    } else if (!canGoOn && this.isPaused) {
      // What it has told last was still of that brew.
      readingPath.lose('scale');
      readingPath.showScale();
    }
    this.isPaused = canGoOn;
  }

  /**
   * The brew that has held them is thrown away. Returns the scale that has to be set back after
   * it: from now on another one can be heard, which had no part in that brew.
   */
  public release(): ScaleOfBrew {
    const { brewSources, machineLink, madeUpReadings } = this.parts;
    const { readingPath, scaleLink, sources } = this.parts;
    this.lastStopped = null;
    this.isPaused = false;
    machineLink.leave();
    madeUpReadings?.stop();
    readingPath.stopRecording();
    scaleLink.doubleWeight(false);
    const weighs = sources().weight === 'scale' ? 'weighed' : 'idle';
    const scale = scaleLink.readsConnected() ? weighs : undefined;
    scaleLink.releaseRecording();
    brewSources.release();
    return scale;
  }

  /**
   * They get ready for the next brew, which can begin before that. Resolves to false if it has, or
   * if nobody is there any more.
   */
  public async setBack(scale: ScaleOfBrew): Promise<boolean> {
    const { machineLink, readingPath, scaleLink, sensorLinks } = this.parts;
    if (scale) {
      await (scale === 'weighed'
        ? scaleLink.setBackAfterBrew()
        : scaleLink.setBack());
    }
    // A series does so only once the scale is set back. That gives a shot the time to end which
    // the app has not told to stop, or not with success: it would count as the next. Of any
    // other the part of the machine knows that it is over.
    machineLink.listenBetweenShots();
    // A brew that began meanwhile has its devices from its start on.
    if (!this.options.areFree()) {
      return false;
    }
    readingPath.showScale();
    sensorLinks.reset();
    return true;
  }

  private setScaleBack(): Promise<boolean> {
    const settings = this.options.app.settings();
    return this.parts.scaleLink.setBack({
      tare: settings.bluetooth_scale_tare_on_brew === true,
      stopTimer: settings.bluetooth_scale_stop_timer_on_brew === true,
      resetTimer: settings.bluetooth_scale_reset_timer_on_brew === true,
    });
  }

  /** What tells whether the machine has to be stopped where the brew has ended by itself. */
  private atItsEnd(): BrewAtItsEnd {
    const { recorder, scaleLink, weightStops } = this.parts;
    return {
      weights: recorder.accepted,
      heardFor: scaleLink.heardFor(),
      minFlow:
        this.options.app.settings()
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      hasTarget: weightStops.isStoppedAtWeight(),
      // The files of the first graphs lack the series.
      bar: recorder.flow.pressureFlow?.at(-1)?.actual_pressure ?? 0,
    };
  }
}
