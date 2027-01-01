import { computed, signal, untracked } from '@angular/core';

import { Subscription, timer } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import { BrewActions } from './brew-actions';
import { BrewBeginning } from './brew-beginning';
import { BrewDevices, type ScaleOfBrew } from './brew-devices';
import type { BrewMode } from './brew-modes';
import {
  BrewParts,
  type AppOfBrew,
  type BrewPartsListener,
} from './brew-parts';
import { BrewProgress } from './brew-progress';
import type {
  BrewAction,
  BrewBusy,
  BrewSession,
  BrewSessionOptions,
  LoadedShot,
  MachineMoment,
  Shot,
} from './brew-session';
import { BrewShot } from './brew-shot';
import { DeviceWatch } from './device-watch';
import type {
  FormerForm,
  FormerFormOptions,
  FormerFormSession,
} from './former-form';
import type { SilentDevice } from './rules/deviceSilenceHint';
import {
  holdsUpStart,
  isLookedFor,
  MACHINE_CAPABILITIES,
} from './rules/machine-capabilities';
import type { StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';
import type { ClockTime } from './rules/timer-status';
import { TakenTimes } from './taken-times';

/** So long after its stop a series looks for the next shot of its machine. */
const NEXT_SHOT_MS = 1000;

/**
 * Runs a brew without a view: it makes the parts and says in which order things happen. What a
 * view does of it so far is in FormerForm.
 */
export class BrewRun implements FormerFormSession {
  public readonly parts: BrewParts;
  private readonly isIgnored = signal(false);
  public readonly progress = new BrewProgress({
    ignored: this.isIgnored,
    program: () => this.parts.weightStops.program,
    endedShot: () => this.shot.atItsEnd(),
    shot: (stoppedBy) => this.shot.soFar(stoppedBy),
  });
  private readonly shot: BrewShot;
  private readonly devices: BrewDevices;
  private readonly beginning: BrewBeginning;
  private readonly deviceWatch: DeviceWatch;
  private readonly actions: BrewActions;
  private readonly times: TakenTimes;
  /** Somebody has entered the time that stands there. */
  private isTimeEntered = false;
  private wasMachineGone = false;
  /** The key of the message that the shot starts soon, while the user has to wait for that. */
  private readonly shotSoon = signal<string | undefined>(undefined);
  private form: Partial<FormerForm> = {};
  /** Closed once the brew was left. */
  private readonly life = new Subscription();
  /** The second after which a series throws the shot that has stopped away. */
  private untilNextShot = Subscription.EMPTY;

  public readonly busy = computed((): BrewBusy | null => {
    const key = this.shotSoon();
    if (key) {
      return { why: 'machine', key };
    }
    const start = this.beginning.busy();
    if (start) {
      return start;
    }
    return this.actions.canBegin() &&
      holdsUpStart(this.options.machine?.connection())
      ? { why: 'machine' }
      : null;
  });

  public readonly silent = computed(
    (): Readonly<Partial<Record<SilentDevice, string>>> => {
      const scale = this.parts.readingPath.silenceHint();
      const pressure = this.parts.sensorLinks.silenceHint();
      return { ...(scale && { scale }), ...(pressure && { pressure }) };
    },
  );

  constructor(
    private readonly options: BrewSessionOptions & Partial<FormerFormOptions>,
    private readonly app: AppOfBrew,
  ) {
    this.parts = new BrewParts(
      {
        ...options,
        app,
        records: () => this.progress.records(),
        awaitsShot: () => this.progress.awaitsShot(),
        isToBegin: () => this.isToBegin(),
        ignored: this.isIgnored,
        pass: (work) => this.progress.pass(work),
      },
      this.hearParts(),
    );
    this.times = new TakenTimes(this.parts, this.progress);
    this.shot = new BrewShot(this.parts, {
      withMilliseconds: () => app.settings().brew_milliseconds,
      marks: () => options.marks?.() ?? this.times.seconds(),
    });
    this.devices = new BrewDevices(this.parts, {
      app,
      areFree: () => !this.life.closed && !this.progress.records(),
    });
    this.beginning = new BrewBeginning(this.parts, {
      app,
      options,
      progress: this.progress,
      devices: this.devices,
      cover: (work, secondsLeft) => this.cover(work, secondsLeft),
      clockIsSet: () => this.clockIsSet(),
      throwAway: () => {
        const scale = this.throwAway();
        return () => this.setBack(scale);
      },
      reset: () => this.reset(),
      timeIsEntered: () => this.isTimeEntered,
    });
    this.actions = new BrewActions(this.parts, this, {
      ...options,
      times: this.times,
      logError: app.logError,
      ignored: this.isIgnored,
    });
    // Before all else that hears a tick, as the brew can be over with it: what shows the time
    // finds the clock standing then.
    this.clock.ticks$.subscribe(() => this.timeChanged());
    this.life.add(
      options.machine?.moments$.subscribe((moment) =>
        this.progress.pass(() => this.machineChangesHands(moment)),
      ),
    );
    this.deviceWatch = new DeviceWatch(this.parts, {
      app,
      brew: this,
      followed: (change) => this.form.deviceFollowed?.(change),
    });
  }

  public get mode(): BrewMode {
    return this.options.mode;
  }
  public get state(): BrewSession['state'] {
    return this.progress.state;
  }
  public get events$(): BrewSession['events$'] {
    return this.progress.events$;
  }
  public get clock(): FormerFormSession['clock'] {
    return this.parts.clock;
  }
  public get measured(): BrewSession['measured'] {
    return this.parts.measuredValues.measured;
  }
  public get sources(): BrewSession['sources'] {
    return this.parts.sources;
  }
  public get offers(): BrewSession['offers'] {
    return this.actions.offers;
  }
  public get stopsAt(): BrewSession['stopsAt'] {
    return this.parts.weightStops.stopsAt;
  }
  public get hasData(): BrewSession['hasData'] {
    return this.parts.recorder.hasData;
  }
  public get readings(): BrewSession['readings'] {
    return this.parts.readingPath;
  }
  public taredWithLoad(): boolean {
    return this.parts.scaleLink.taredWithLoad;
  }

  public follow(form: FormerForm): () => void {
    this.form = form;
    return () => {
      this.form = this.form === form ? {} : this.form;
    };
  }

  public ignoreWeight(ignored: boolean): void {
    this.isIgnored.set(ignored);
    this.progress.changes();
  }

  public press(action: BrewAction): void {
    this.actions.press(action);
  }

  public enterTime(time: ClockTime): void {
    this.isTimeEntered = true;
    this.progress.pass(() => {
      this.clock.set(time);
      if (this.progress.phase() === 'done') {
        this.parts.measuredValues.stopped(time);
        this.progress.correctsTime(time);
      }
      this.clockIsSet();
    });
  }

  public clearFirstDrip(): void {
    this.times.clearFirstDrip();
  }

  public timeChanged(): void {
    this.progress.pass(() => {
      this.parts.readingPath.ticked();
      this.parts.measuredValues.ticked();
    });
  }

  /**
   * To call in an effect, so again whenever something of it has changed: another device or
   * method can change what a device measures, and another choice at the machine whether it
   * starts the brew.
   */
  public followSources(): void {
    this.parts.sources();
    this.parts.triggers();
    const isMachineGone = this.parts.sources().machineMissing;
    const isMachineKnown = !isLookedFor(this.options.machine?.connection());
    untracked(() => {
      if (isMachineGone && !this.wasMachineGone) {
        this.parts.sensorLinks.machineHasGone();
      }
      this.wasMachineGone = isMachineGone;
      if (!this.parts.triggers().scaleWeight) {
        // A machine was chosen or connected whose shot begins another way, or the scale went.
        this.beginning.endWait();
      }
      void this.parts.sensorLinks.sourcesChanged();
      if (isMachineKnown) {
        void this.parts.scaleLink.sourcesChanged();
      }
    });
  }

  public open(): Promise<boolean> {
    return this.devices.open(this.mode.stored);
  }

  public start(by: StartCause): Promise<void> {
    return this.beginning.ask(by);
  }

  public waitForScale(): Promise<void> {
    return this.beginning.waitForWeight();
  }

  /** What the clock has counted in the wait for the machine is no brew. */
  public stopWaiting(): void {
    if (this.progress.awaitsShot()) {
      void this.reset();
    } else {
      this.beginning.takeBack();
    }
  }

  public stop(cause: StopCause): void {
    if (!this.clock.status().running) {
      return;
    }
    const hasWaited = this.progress.awaitsShot();
    this.progress.pass(() => {
      this.parts.weighInItsPlace(true);
      this.clock.pause();
      this.beginning.stops();
      this.progress.stops();
      this.shot.ends(cause, hasWaited);
      this.devices.stop(cause);
      this.clockIsSet();
    });
    if (this.mode.shots === 'series' && this.parts.machineLink.part()) {
      this.untilNextShot = timer(NEXT_SHOT_MS).subscribe(
        () => void this.reset(),
      );
      this.life.add(this.untilNextShot);
    }
  }

  public resume(by: StartCause): void {
    const { running, started } = this.clock.status();
    if (running || !started) {
      return;
    }
    this.untilNextShot.unsubscribe();
    this.progress.pass(() => {
      this.shot.goesOn();
      this.progress.goesOn();
      this.devices.goOn(by);
      this.clock.resume();
      this.clockIsSet();
    });
  }

  public async reset(): Promise<void> {
    const hadData = this.parts.recorder.hasData();
    const scale = this.progress.pass(() => {
      this.beginning.drop();
      return this.throwAway();
    });
    if (!hadData && !this.parts.hasDevice()) {
      await this.devices.setBack(scale);
      return;
    }
    await this.cover(() => this.setBack(scale));
  }

  public endForSaving(): Shot | undefined {
    this.beginning.takeBack();
    this.stop('saving');
    return this.shotSoFar();
  }

  public shotSoFar(): Shot | undefined {
    const state = this.state();
    if (state.phase === 'done') {
      return state.shot;
    }
    return state.phase === 'running' ? this.shot.soFar(null) : undefined;
  }

  public load(shot: LoadedShot | undefined): boolean {
    const phase = this.progress.phase();
    const isFree = phase === 'before' || phase === 'done';
    // The machine of a series can begin its next shot at any time, and that would go into this one.
    if (!isFree || this.mode.shots === 'series') {
      return false;
    }
    this.progress.pass(() => {
      const canGoOn = this.devices.canGoOnWith(shot);
      this.progress.shows(this.shot.show(shot, canGoOn));
      this.devices.show(shot, canGoOn);
      this.timeChanged();
    });
    return true;
  }

  public isAsStored(): boolean {
    return this.mode.stored && this.progress.isUntouched();
  }

  public leave(): void {
    this.beginning.takeBack();
    // Its timer never ran along with such a brew.
    if (!this.isAsStored()) {
      void this.parts.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  /** For good: from then on nothing runs, is sent or told. */
  public dispose(): void {
    this.life.unsubscribe();
    this.deviceWatch.dispose();
    this.beginning.drop();
    this.progress.end();
    this.parts.dispose();
    this.app.noteRecording(false);
  }

  private async setBack(scale: ScaleOfBrew): Promise<void> {
    if (await this.devices.setBack(scale)) {
      await this.form.isSetBack?.();
    }
  }

  private cover(
    work: () => Promise<void>,
    secondsLeft?: number,
  ): Promise<void> {
    const { cover } = this.options;
    return cover ? cover(work, secondsLeft) : work();
  }

  /** No tick says that it was started, stopped or reset. */
  private clockIsSet(): void {
    this.app.noteRecording(this.clock.status().running);
    this.options.clockSetBySession?.();
    this.timeChanged();
  }

  /** At once, as the next brew can begin while the devices are still set back. */
  private throwAway(): ScaleOfBrew {
    this.untilNextShot.unsubscribe();
    const { machineLink, measuredValues, readingPath } = this.parts;
    // The shot that a view gets of it is made of these.
    if (this.progress.phase() === 'running') {
      this.parts.weighInItsPlace(true);
      this.clock.pause();
      readingPath.takeLastAmount();
      machineLink.brewThrownAway();
    }
    measuredValues.tell();
    this.progress.resets();
    this.isIgnored.set(false);
    const scale = this.devices.release();
    this.shot.clear();
    this.clockIsSet();
    return scale;
  }

  /** The reports of its machine would go on into the finished brew, so that is read no more first. */
  private endsByItself(cause: StopCause): void {
    this.parts.machineLink.leave();
    this.stop(cause);
  }

  /** The machine is stopped at the `grams` that are held for it, with `weight` in the cup. */
  private weightIsReached(grams: number, weight: number): void {
    const { brewEnd, machineLink } = this.parts;
    this.app.log(`Stop of the machine at ${weight} g`);
    brewEnd.weightReached();
    machineLink.stopAt(grams);
    // Else the last drips are recorded, as always in a series: that looks for the next shot
    // after this one, and would take the machine that still runs for it.
    if (
      this.mode.lastDrips === 'asSet' &&
      this.app.settings().bluetooth_scale_espresso_stop_on_no_weight_change ===
        false
    ) {
      this.endsByItself('weightReached');
    }
  }

  /** The brew, or in one that runs the shot of its machine: until then that tells nothing by itself. */
  private isToBegin(): boolean {
    switch (this.progress.phase()) {
      case 'running':
        return this.parts.machineLink.awaitsReadings();
      case 'done':
        return false;
      default:
        return !this.isAsStored();
    }
  }

  /** Told before it happens, so the listening ends on a machine that is still there. */
  private machineChangesHands(moment: MachineMoment): void {
    switch (moment.kind) {
      case 'comes':
        if (MACHINE_CAPABILITIES[moment.type]?.endsRunningBrew) {
          this.endsByItself('machineCame');
        }
        break;
      case 'ready':
        this.parts.machineLink.listenBetweenShots();
        break;
      case 'goes':
        this.parts.machineGoes();
        break;
    }
  }

  /** All that still belongs to the form goes on to it. */
  private hearParts(): BrewPartsListener {
    return {
      busy: (key) => {
        this.shotSoon.set(key);
        this.options.coversUntilShot?.(key);
      },
      ends: (cause) => this.endsByItself(cause),
      firstDrip: (seconds) =>
        this.times.take(
          'firstDrip',
          'scale',
          seconds === undefined ? undefined : { seconds, milliseconds: 0 },
        ),
      named: () => this.progress.changes(),
      notice: (key, tone) => {
        if (this.life.closed) {
          // A machine can say only then that it has not taken its stop, and brews on.
          this.app.noticeAfterEnd(key, tone);
        } else {
          this.progress.tell({ kind: 'notice', key, tone });
        }
      },
      reachable: () => this.beginning.reported.isReachable(),
      sensorStarts: (sensor) => this.beginning.sensorReached(sensor),
      shotBegins: (wasToCome) =>
        this.beginning.reported.begins('machine', wasToCome),
      shotStarted: (isFirst) => this.beginning.reported.started(isFirst),
      silent: (device, hint, name) =>
        this.progress.tell({ kind: 'silent', device, name, hint }),
      startsLate: () => this.beginning.reported.startsLate(),
      stopIsDue: (grams, weight) => this.weightIsReached(grams, weight),
      unreachable: (type) => this.beginning.reported.isUnreachable(type),
    };
  }
}
