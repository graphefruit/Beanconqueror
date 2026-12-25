import { computed, signal, untracked } from '@angular/core';

import type { Subscription } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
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
import type {
  FormerForm,
  FormerFormOptions,
  FormerFormSession,
} from './former-form';
import type { SilentDevice } from './rules/deviceSilenceHint';
import { MACHINE_CAPABILITIES } from './rules/machine-capabilities';
import type { BrewAtItsEnd, StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';

/**
 * Runs a brew without a view: it makes the parts and says in which order things happen. So far it
 * opens, stops, resumes and leaves a brew. What starts and resets one is still done by the graph
 * component, see FormerForm.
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
  /** The key of the message that the shot starts soon, while the user has to wait for that. */
  private readonly shotSoon = signal<string | undefined>(undefined);
  private form: Partial<FormerForm> = {};
  private readonly moments: Subscription | undefined;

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
        ignored: this.isIgnored,
        pass: (work) => this.progress.pass(work),
      },
      this.hearParts(),
    );
    this.shot = new BrewShot(this.parts, {
      withMilliseconds: () => app.settings().brew_milliseconds,
      marks: () => options.marks?.() ?? [],
    });
    // Before all else that hears a tick, as the brew can be over with it: what shows the time
    // finds the clock standing then.
    this.clock.ticks$.subscribe(() => this.timeChanged());
    this.moments = options.machine?.moments$.subscribe((moment) =>
      this.progress.pass(() => this.machineChangesHands(moment)),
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
      void this.parts.sensorLinks.sourcesChanged();
      if (isMachineKnown) {
        void this.parts.scaleLink.sourcesChanged();
      }
    });
  }

  /** The scale is set back, then it is read and the sensors begin. */
  public async open(): Promise<boolean> {
    const { readingPath, scaleLink, sensorLinks } = this.parts;
    const { stored } = this.mode;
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
    if (!this.clock.status().running) {
      return;
    }
    const hasWaited = this.progress.awaitsShot();
    this.progress.pass(() => {
      this.clock.pause();
      this.progress.stops();
      this.shot.ends(cause, hasWaited);
      this.form.stops?.();
      this.stopDevices(cause);
      this.clockChanged();
    });
  }

  public resume(by: StartCause): void {
    if (this.clock.status().running) {
      return;
    }
    this.progress.pass(() => {
      const { machineLink, sensorLinks, weightStops } = this.parts;
      this.shot.goesOn();
      this.progress.goesOn();
      weightStops.resume();
      // That of the recording stays, also where it dropped in the pause.
      this.parts.holdScale();
      this.recordScale(by);
      sensorLinks.resume();
      machineLink.resume();
      this.form.goesOn?.();
      this.clock.resume();
      this.clockChanged();
    });
  }

  /**
   * What only waits for the first weight or gets ready for its start is still ended by the form,
   * as it closes.
   */
  public endForSaving(): Shot | undefined {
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
    if (phase !== 'before' && phase !== 'done') {
      return false;
    }
    this.progress.pass(() => {
      this.progress.shows(this.shot.show(shot));
      this.timeChanged();
    });
    return true;
  }

  public isAsStored(): boolean {
    return this.mode.stored && this.progress.isUntouched();
  }

  public leave(): void {
    // Its timer never ran along with such a brew.
    if (!this.isAsStored()) {
      void this.parts.scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  /** For good: from then on nothing runs, is sent or told. */
  public dispose(): void {
    this.moments?.unsubscribe();
    this.progress.end();
    this.parts.dispose();
  }

  /** No tick says that it was started or stopped. */
  private clockChanged(): void {
    this.options.clockChanged?.();
    this.timeChanged();
  }

  /** Its timer runs along with the brew, and does so already where that has begun it. */
  private recordScale(by: StartCause): void {
    const { readingPath, scaleLink } = this.parts;
    if (scaleLink.readsConnected()) {
      if (by !== 'scaleButton') {
        void scaleLink.timer(SCALE_TIMER_COMMAND.START);
      }
      readingPath.recordScale();
    }
  }

  private stopDevices(cause: StopCause): void {
    const { machineLink, madeUpReadings, readingPath, scaleLink, sensorLinks } =
      this.parts;
    scaleLink.doubleWeight(false);
    void scaleLink.timer(SCALE_TIMER_COMMAND.STOP);
    // In this very pass, or the cup that is lifted now would stand in view.
    readingPath.leaveScale();
    sensorLinks.pause();
    machineLink.brewStopped(cause, this.atItsEnd());
    // Told to stop or not, it goes on to report, and would report its next shot: neither
    // belongs to a brew that is over. A series reads it anew with its reset.
    machineLink.leave();
    madeUpReadings?.stop();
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

  /** Its machine has no part in a brew, so no start waits until it is found. */
  private isOnlyImportedFrom(): boolean {
    const { type } = this.options.machine?.connection() ?? {};
    return MACHINE_CAPABILITIES[type]?.importOnly === true;
  }

  private setScaleBack(): Promise<boolean> {
    const settings = this.app.settings();
    return this.parts.scaleLink.setBack({
      tare: settings.bluetooth_scale_tare_on_brew === true,
      stopTimer: settings.bluetooth_scale_stop_timer_on_brew === true,
      resetTimer: settings.bluetooth_scale_reset_timer_on_brew === true,
    });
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
        this.parts.machineLink.leave();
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
      reachable: () => this.form.reachable?.(),
      sensorStarts: (sensor) => this.form.sensorStarts?.(sensor),
      shotBegins: (wasToCome) => this.form.shotBegins?.(wasToCome),
      shotStarted: (isFirst) => this.form.shotStarted?.(isFirst),
      silent: (device, hint, name, cameBack) => {
        this.progress.tell({ kind: 'silent', device, name, hint });
        this.form.silent?.(device, hint, name, cameBack);
      },
      startsLate: () => this.form.startsLate?.() ?? Promise.resolve(),
      stopIsDue: (grams, weight) => this.weightIsReached(grams, weight),
      unreachable: (type) => this.form.unreachable?.(type),
      weightMadeUp: (grams) => this.form.weightMadeUp?.(grams),
    };
  }
}
