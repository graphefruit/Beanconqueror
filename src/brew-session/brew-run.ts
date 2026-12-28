import { computed, signal, untracked } from '@angular/core';

import { Subscription, timer } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import { BrewDevices, type ScaleOfBrew } from './brew-devices';
import type { BrewMode } from './brew-modes';
import {
  BrewParts,
  type AppOfBrew,
  type BrewPartsListener,
} from './brew-parts';
import { BrewProgress } from './brew-progress';
import type {
  BrewBusy,
  BrewSession,
  BrewSessionOptions,
  LoadedShot,
  MachineMoment,
  Shot,
} from './brew-session';
import { BrewShot } from './brew-shot';
import { BrewStart } from './brew-start';
import type {
  FormerForm,
  FormerFormOptions,
  FormerFormSession,
} from './former-form';
import { ReportedShot } from './reported-shot';
import type { SilentDevice } from './rules/deviceSilenceHint';
import { MACHINE_CAPABILITIES } from './rules/machine-capabilities';
import type { StopCause } from './rules/machine-stop-rules';
import type { StandingTime, StartCause } from './rules/start-rules';
import type { ClockTime } from './rules/timer-status';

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
    shot: (stoppedBy) => this.shot.soFar(stoppedBy),
  });
  private readonly shot: BrewShot;
  private readonly devices: BrewDevices;
  private readonly brewStart: BrewStart;
  private readonly reported: ReportedShot;
  /** The key of the message that the shot starts soon, while the user has to wait for that. */
  private readonly shotSoon = signal<string | undefined>(undefined);
  private form: Partial<FormerForm> = {};
  /** Closed once the brew was left. */
  private readonly life = new Subscription();
  /** The time of the last brew that has made way for the start which is under way. */
  private madeWay: ClockTime | undefined;
  /** The second after which a series throws the shot that has stopped away. */
  private untilNextShot = Subscription.EMPTY;

  /** The machine of the method was not found yet, so nobody knows what it measures. */
  private readonly looksForMachine = computed(() => {
    const connection = this.options.machine?.connection();
    return !!connection && connection.connected === undefined;
  });

  public readonly busy = computed((): BrewBusy | null => {
    const key = this.shotSoon();
    if (key) {
      return { why: 'machine', key };
    }
    const start = this.brewStart.busy();
    if (start) {
      return start;
    }
    return this.canBegin() &&
      this.looksForMachine() &&
      !this.isOnlyImportedFrom()
      ? { why: 'machine' }
      : null;
  });

  /** Nothing was brewed here yet: also beside a stored or an imported shot. */
  private readonly canBegin = computed(() => {
    const state = this.state();
    return (
      state.phase === 'before' ||
      (state.phase === 'done' && state.shot.stoppedBy === null)
    );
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
    this.shot = new BrewShot(this.parts, {
      withMilliseconds: () => app.settings().brew_milliseconds,
      marks: () => options.marks?.() ?? [],
    });
    this.devices = new BrewDevices(this.parts, {
      app,
      areFree: () => !this.life.closed && !this.progress.records(),
    });
    this.brewStart = this.prepareStart();
    this.reported = this.followReports();
    // Before all else that hears a tick, as the brew can be over with it: what shows the time
    // finds the clock standing then.
    this.clock.ticks$.subscribe(() => this.timeChanged());
    this.life.add(
      options.machine?.moments$.subscribe((moment) =>
        this.progress.pass(() => this.machineChangesHands(moment)),
      ),
    );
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
      if (this.form === form) {
        // A machine can say only then that it has not taken its stop, and brews on.
        this.form = { notice: (key, tone) => form.notice(key, tone) };
      }
    };
  }

  public ignoreWeight(ignored: boolean): void {
    this.isIgnored.set(ignored);
    this.progress.changes();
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
    const isMachineKnown = !this.looksForMachine();
    untracked(() => {
      if (!this.parts.triggers().scaleWeight) {
        // A machine was chosen or connected whose shot begins another way, or the scale went.
        this.endWaitForWeight();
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
    if (by === 'startNow' && this.progress.awaitsShot()) {
      // The clock runs already, and the machine is told nothing.
      this.reported.begins(by);
      return Promise.resolve();
    }
    return this.brewStart.ask(by);
  }

  public waitForScale(): Promise<void> {
    return this.brewStart.waitForWeight();
  }

  /** What the clock has counted in the wait for the machine is no brew. */
  public stopWaiting(): void {
    if (this.progress.awaitsShot()) {
      void this.reset();
    } else {
      this.takeStartBack();
      this.progress.givesUpWait();
    }
  }

  /** The brew begins, or its wait for the machine. All but the clock, which comes last. */
  private record(by: StartCause): void {
    const { machineLink, weightStops } = this.parts;
    if (machineLink.prepareStart(by) === 'awaited') {
      this.progress.waits('machine', by);
    } else {
      this.progress.begins(by);
    }
    weightStops.start();
    this.devices.hold();
    // A live view has to open before the first tick, or it lags.
    this.progress.tellNow();
    this.devices.begin(by);
  }

  public stop(cause: StopCause): void {
    if (!this.clock.status().running) {
      return;
    }
    const hasWaited = this.progress.awaitsShot();
    this.progress.pass(() => {
      this.clock.pause();
      this.progress.stops();
      this.shot.ends(cause, hasWaited);
      this.form.stops?.();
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
      this.form.goesOn?.();
      this.clock.resume();
      this.clockIsSet();
    });
  }

  public async reset(): Promise<void> {
    const hadData = this.parts.recorder.hasData();
    const scale = this.progress.pass(() => {
      this.brewStart.takeBack();
      return this.throwAway();
    });
    if (!hadData && !this.parts.hasDevice()) {
      await this.devices.setBack(scale);
      return;
    }
    await this.cover(() => this.setBack(scale));
  }

  public endForSaving(): Shot | undefined {
    this.takeStartBack();
    this.progress.givesUpWait();
    this.stop('saving');
    return this.shotSoFar();
  }

  public shotSoFar(): Shot | undefined {
    const state = this.state();
    switch (state.phase) {
      case 'running':
        return this.shot.soFar(null);
      case 'done': {
        const { shot } = state;
        // Somebody can have entered another time since, of which only the clock knows so far.
        const measured = { ...shot.measured, time: this.clock.now() };
        return { ...shot, measured };
      }
      default:
        return undefined;
    }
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
    this.takeStartBack();
    // Its timer never ran along with such a brew.
    if (!this.isAsStored()) {
      void this.parts.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  /** For good: from then on nothing runs, is sent or told. */
  public dispose(): void {
    this.life.unsubscribe();
    this.brewStart.takeBack();
    this.progress.end();
    this.parts.dispose();
  }

  private prepareStart(): BrewStart {
    const { options, progress } = this;
    return new BrewStart(
      this.parts,
      {
        app: this.app,
        runs: () => this.clock.status().running,
        mayBegin: () => options.showsTime?.() ?? true,
        standingTime: () => this.standingTime(),
        cover: (work, secondsLeft) => this.cover(work, secondsLeft),
        countsDown: (secondsLeft) => options.countsDown?.(secondsLeft),
        uncover: () => options.uncover?.() ?? Promise.resolve(),
      },
      {
        refused: (why) =>
          progress.pass(() => {
            // Nobody waits for the first weight any more, which would be refused as well.
            progress.givesUpWait();
            progress.tell({ kind: 'startRefused', why });
          }),
        starts: (makesWay) =>
          progress.pass(() => {
            this.madeWay = makesWay ? this.clock.now() : undefined;
            if (makesWay) {
              this.clock.reset();
              this.clockIsSet();
            }
            progress.starts();
          }),
        tares: () => this.devices.forgetBrewBefore(),
        fails: () => this.takeStartBack(),
        begins: (by) =>
          progress.pass(() => {
            this.record(by);
            this.clock.start();
            this.clockIsSet();
          }),
        waits: () => this.beginWaitForWeight(),
        listens: () => this.form.listensForWeight?.(),
        givesUpWait: () => progress.givesUpWait(),
      },
    );
  }

  private followReports(): ReportedShot {
    return new ReportedShot(this.parts, {
      isSeries: this.mode.shots === 'series',
      progress: this.progress,
      start: this.brewStart,
      record: (by) => this.record(by),
      clockIsSet: () => this.clockIsSet(),
      logError: (line) => this.app.logError(line),
    });
  }

  private standingTime(): StandingTime {
    return {
      seconds: this.clock.now().seconds,
      stored: this.mode.stored,
      measured: this.progress.phase() === 'done',
      entered: this.options.timeIsEntered?.() ?? false,
      suppliers: this.sources(),
    };
  }

  /** It begins with a reset, but a sensor can start the brew before the scale is set back. */
  private beginWaitForWeight(): () => Promise<void> {
    this.parts.sensorLinks.zeroPressure();
    const scale = this.progress.pass(() => {
      const thrownAway = this.throwAway();
      this.progress.waits('scale');
      return thrownAway;
    });
    return () => this.setBack(scale);
  }

  /** What stood there before it is there again, and no machine hears of it. */
  private takeStartBack(): void {
    if (!this.brewStart.takeBack()) {
      return;
    }
    this.progress.pass(() => {
      this.parts.brewSources.release();
      if (this.madeWay) {
        this.clock.show(this.madeWay);
        this.clockIsSet();
      }
      this.progress.takesStartBack();
    });
  }

  private endWaitForWeight(): void {
    this.brewStart.endWait();
    this.progress.givesUpWait();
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
    this.options.clockSetBySession?.();
    this.timeChanged();
  }

  /** At once, as the next brew can begin while the devices are still set back. */
  private throwAway(): ScaleOfBrew {
    this.untilNextShot.unsubscribe();
    const { measuredValues, readingPath } = this.parts;
    // The shot that a view gets of it is made of these.
    if (this.progress.phase() === 'running') {
      this.clock.pause();
      readingPath.takeLastAmount();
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

  /** Its machine has no part in a brew, so no start waits until it is found. */
  private isOnlyImportedFrom(): boolean {
    const { type } = this.options.machine?.connection() ?? {};
    return MACHINE_CAPABILITIES[type]?.importOnly === true;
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
        this.form.busy?.(key);
      },
      ends: (cause) => this.endsByItself(cause),
      firstDrip: () => this.form.firstDrip?.(),
      named: (program) => {
        this.progress.changes();
        this.form.named?.(program);
      },
      notice: (key, tone) => {
        this.progress.tell({ kind: 'notice', key, tone });
        this.form.notice?.(key, tone);
      },
      reachable: () => this.reported.isReachable(),
      sensorStarts: (sensor) => this.brewStart.sensorReached(sensor),
      shotBegins: (wasToCome) => this.reported.begins('machine', wasToCome),
      shotStarted: (isFirst) => this.reported.started(isFirst),
      silent: (device, hint, name, cameBack) => {
        this.progress.tell({ kind: 'silent', device, name, hint });
        this.form.silent?.(device, hint, name, cameBack);
      },
      startsLate: () => this.reported.startsLate(),
      stopIsDue: (grams, weight) => this.weightIsReached(grams, weight),
      unreachable: (type) => this.reported.isUnreachable(type),
      weightMadeUp: (grams) => this.form.weightMadeUp?.(grams),
    };
  }
}
