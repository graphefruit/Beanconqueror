import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { wholeSecondPauseStart } from '../../stores/brews/timer-pause-rules';
import type { DeepReadonly } from '../../stores/core/read-only';
import type { FormerForm, FormerFormSession } from '../former-form';
import { firstDripTime } from '../rules/first-drip';
import type { StopCause } from '../rules/machine-stop-rules';
import {
  isTap,
  scaleButtonStarts,
  type StartCause,
} from '../rules/start-rules';
import type { ClockTime } from '../rules/timer-status';

const notYet = (what: string) => (): never => {
  throw new Error(`A brew without a form cannot do that yet: ${what}`);
};
const nothing = () => undefined;

/**
 * What the graph component still does of running a brew, done here for a session that has no form,
 * in the same order and as far as the played brews need it. Each step that the session takes over
 * from that component takes its part out of here as well, until nothing is left.
 */
export class BrewByHand implements FormerForm {
  /** That of this brew: the session does not keep it yet. */
  public drip: ClockTime | undefined;
  private nextShot: ReturnType<typeof setTimeout> | undefined;

  // What a view does with it.
  public readonly busy = nothing;
  public readonly named = nothing;
  public readonly notice = nothing;
  public readonly silent = nothing;
  public readonly weightMadeUp = nothing;
  // What no played brew has needed so far.
  public readonly reachable = notYet('its machine answers after all');
  public readonly sensorStarts = notYet('a sensor starts it');
  public readonly unreachable = notYet('its machine cannot be reached');

  constructor(
    private readonly session: FormerFormSession,
    private readonly settings: () => DeepReadonly<ISettings>,
  ) {
    session.follow(this);
    session.parts.scaleLink.read({
      button: (command) =>
        session.progress.pass(() => this.scaleButtonPressed(command)),
    });
  }

  public async start(by: StartCause): Promise<void> {
    const { parts, progress } = this.session;
    progress.starts();
    await this.getReady(by);
    progress.pass(() => {
      this.begin(by);
      parts.clock.start();
      this.session.timeChanged();
    });
  }

  public stop(by: StopCause): void {
    const { clock, progress } = this.session;
    if (clock.status().running) {
      progress.pass(() => {
        clock.pause();
        this.end(by);
        this.session.timeChanged();
      });
    }
  }

  public resume(by: StartCause): void {
    const { parts, progress } = this.session;
    progress.pass(() => {
      parts.brewEnd.forget();
      parts.recorder.closePause();
      parts.readingPath.resumed();
      progress.goesOn();
      parts.weightStops.resume();
      this.listenToScale(by);
      parts.sensorLinks.resume();
      parts.machineLink.resume();
      parts.clock.resume();
      this.session.timeChanged();
    });
  }

  public async reset(): Promise<void> {
    const { parts, progress } = this.session;
    const { brewEnd, brewSources, machineLink, readingPath, scaleLink } = parts;
    const isRead = scaleLink.readsConnected();
    const hasWeighed = parts.sources().weight === 'scale';
    progress.pass(() => {
      parts.measuredValues.tell();
      progress.resets();
      parts.weightStops.forget();
      readingPath.stopRecording();
      scaleLink.releaseRecording();
      brewSources.release();
      this.forgetRecorded();
      brewEnd.forget();
      machineLink.reset();
      this.drip = undefined;
      parts.clock.reset();
      this.session.timeChanged();
    });
    if (isRead) {
      await (hasWeighed ? scaleLink.setBackAfterBrew() : scaleLink.setBack());
    }
    machineLink.listenBetweenShots();
    if (!progress.records()) {
      readingPath.showScale();
      parts.sensorLinks.reset();
    }
  }

  public scaleCame(): void {
    const { parts, clock } = this.session;
    parts.brewSources.follow();
    parts.readingPath.followDevices();
    parts.scaleLink.followScale();
    if (clock.status().running) {
      parts.readingPath.recordScale();
    } else {
      parts.readingPath.showScale();
    }
  }

  public scaleWent(): void {
    const { parts, progress } = this.session;
    progress.pass(() => {
      parts.brewSources.follow();
      parts.readingPath.followDevices();
      parts.scaleLink.followScale();
      parts.readingPath.leaveScale();
      parts.readingPath.takeLastAmount();
      parts.measuredValues.tell();
    });
  }

  /** The brew is left, so its next shot is waited for no more. */
  public dispose(): void {
    clearTimeout(this.nextShot);
  }

  public ends(by: StopCause): void {
    this.session.parts.machineLink.leave();
    this.stop(by);
  }

  public firstDrip(): void {
    const { clock, parts, progress } = this.session;
    const at = firstDripTime(clock.now());
    this.drip = at;
    parts.machineLink.firstDrip(at.seconds);
    progress.tell({ kind: 'marked', mark: 'firstDrip', at, by: 'scale' });
  }

  public shotStarted(isFirst: boolean): void {
    const { brewEnd, scaleLink } = this.session.parts;
    brewEnd.forget();
    if (isFirst && this.isSeries() && scaleLink.weight() !== 0) {
      void scaleLink.tare();
    }
  }

  public shotBegins(wasToCome: boolean): void {
    this.countFromShot('machine', wasToCome);
  }

  /** Nothing of what was weighed since the tap is of this shot. */
  public async startsLate(): Promise<void> {
    const { machineLink } = this.session.parts;
    const { listening } = machineLink;
    await this.getReady('button');
    if (machineLink.listening === listening) {
      this.session.progress.pass(() => {
        this.forgetRecorded();
        this.countFromShot('button', false);
      });
    }
  }

  private countFromShot(by: StartCause, wasToCome: boolean): void {
    const { parts, progress } = this.session;
    const hasWaited = wasToCome || progress.awaitsShot();
    if (progress.phase() === 'running') {
      progress.tell({ kind: 'countsAnew' });
    } else if (progress.awaitsShot()) {
      progress.begins(by);
      progress.tellNow();
    }
    this.drip = undefined;
    parts.clock.reset();
    if (this.isSeries()) {
      this.begin(by);
    }
    parts.clock.start();
    this.session.timeChanged();
    if (hasWaited) {
      this.forgetRecorded();
      if (this.taresAtStart()) {
        void parts.scaleLink.tare();
      }
    }
  }

  /** Without a word on the last drips the recording ends with the order to stop. */
  public stopIsDue(grams: number): void {
    const { mode, parts } = this.session;
    parts.brewEnd.weightReached();
    parts.machineLink.stopAt(grams);
    if (
      mode.lastDrips === 'asSet' &&
      !this.settings().bluetooth_scale_espresso_stop_on_no_weight_change
    ) {
      this.ends('weightReached');
    }
  }

  /** A tap waits until the scale is tared. */
  private async getReady(by: StartCause): Promise<void> {
    if (isTap(by) && this.taresAtStart()) {
      await this.session.parts.scaleLink.settleAtZero();
    }
  }

  /** Null where one button starts and stops. */
  private scaleButtonPressed(command: SCALE_TIMER_COMMAND | null): void {
    const { clock, progress, sources } = this.session;
    const { running, started } = clock.status();
    if (sources().weight !== 'scale') {
      return;
    }
    if (command === SCALE_TIMER_COMMAND.RESET) {
      progress.tell({ kind: 'resetAtScale' });
    } else if (running && command !== SCALE_TIMER_COMMAND.START) {
      this.stop('scaleButton');
    } else if (
      !running &&
      command !== SCALE_TIMER_COMMAND.STOP &&
      scaleButtonStarts(sources())
    ) {
      if (started) {
        this.resume('scaleButton');
      } else {
        void this.start('scaleButton');
      }
    }
  }

  /** All but the clock, which comes last. */
  private begin(by: StartCause): void {
    const { parts, progress } = this.session;
    const { brewSources, machineLink, sensorLinks, weightStops } = parts;
    if (machineLink.prepareStart(by) === 'awaited') {
      progress.waits('machine', by);
    } else {
      progress.begins(by);
    }
    weightStops.start();
    parts.scaleLink.releaseRecording();
    this.listenToScale(by, () => {
      brewSources.machineAnswered();
      brewSources.hold();
      progress.tellNow();
    });
    sensorLinks.start(by);
    machineLink.begin();
  }

  /** The brew keeps the scale that it has now; its timer runs along, unless that has begun it. */
  private listenToScale(by: StartCause, once: () => void = nothing): void {
    const { readingPath, scaleLink } = this.session.parts;
    scaleLink.holdForRecording();
    once();
    if (by !== 'scaleButton') {
      void scaleLink.timer(SCALE_TIMER_COMMAND.START);
    }
    readingPath.recordScale();
  }

  private end(by: StopCause): void {
    const { parts, progress } = this.session;
    const { machineLink, readingPath, recorder } = parts;
    progress.stops();
    parts.brewEnd.stopped(by);
    parts.weightStops.stop();
    recorder.openPause(wholeSecondPauseStart(parts.clock.now().seconds, []));
    readingPath.takeLastAmount();
    parts.measuredValues.tell();
    void parts.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    readingPath.leaveScale();
    parts.sensorLinks.pause();
    machineLink.brewStopped(by, {
      weights: recorder.accepted,
      heardFor: parts.scaleLink.heardFor(),
      minFlow:
        this.settings()
          .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow,
      hasTarget: parts.weightStops.isStoppedAtWeight(),
      bar: recorder.flow.pressureFlow.at(-1)?.actual_pressure ?? 0,
    });
    machineLink.leave();
    if (this.isSeries()) {
      this.nextShot = setTimeout(() => void this.reset(), 1000);
    }
  }

  private forgetRecorded(): void {
    const { measuredValues, readingPath, recorder } = this.session.parts;
    recorder.clear();
    readingPath.forget();
    measuredValues.clear();
  }

  private isSeries(): boolean {
    return this.session.mode.shots === 'series';
  }

  private taresAtStart(): boolean {
    const { scaleLink } = this.session.parts;
    return (
      this.settings().bluetooth_scale_tare_on_start_timer &&
      scaleLink.canTare() &&
      scaleLink.weight() !== 0
    );
  }
}
