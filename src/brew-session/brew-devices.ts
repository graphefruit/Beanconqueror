import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import type { AppOfBrew, BrewParts } from './brew-parts';
import type { BrewAtItsEnd, StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';

/**
 * What scale, sensors and machine are told as a brew opens, stops and goes on, and from when on
 * they are heard. In which moment of the brew that is, and what is recorded of it by then, is the
 * affair of whoever runs it.
 */
export class BrewDevices {
  constructor(
    private readonly parts: BrewParts,
    private readonly app: Pick<AppOfBrew, 'hasBluetooth' | 'settings'>,
  ) {}

  /**
   * The scale is set back, then it is read and the sensors begin. Beside a `stored` brew they are
   * told nothing, but the scale is read. Resolves whether the brew is still there then.
   */
  public async open(stored: boolean): Promise<boolean> {
    const { readingPath, scaleLink, sensorLinks } = this.parts;
    if (!this.app.hasBluetooth || scaleLink.connected()) {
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

  public stop(cause: StopCause): void {
    const { machineLink, madeUpReadings, readingPath, scaleLink, sensorLinks } =
      this.parts;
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

  private setScaleBack(): Promise<boolean> {
    const settings = this.app.settings();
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
        this.app.settings()
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      hasTarget: weightStops.isStoppedAtWeight(),
      // The files of the first graphs lack the series.
      bar: recorder.flow.pressureFlow?.at(-1)?.actual_pressure ?? 0,
    };
  }
}
