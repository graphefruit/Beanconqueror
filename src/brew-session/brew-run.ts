import { computed, signal, untracked } from '@angular/core';

import type { Subscription } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import type { BrewMode } from './brew-modes';
import {
  BrewParts,
  type AppOfBrew,
  type BrewPartsListener,
} from './brew-parts';
import type {
  BrewBusy,
  BrewSession,
  BrewSessionOptions,
  MachineMoment,
} from './brew-session';
import type { BrewStand, FormerForm, FormerFormSession } from './former-form';
import { Passes } from './passes';
import type { SilentDevice } from './rules/deviceSilenceHint';
import { MACHINE_CAPABILITIES } from './rules/machine-capabilities';

/**
 * Runs a brew without a view: it makes the parts, knows where the brew stands, and says in
 * which order things happen. So far it opens and leaves a brew. What starts, stops, resumes and
 * resets one is still done by the graph component, see FormerForm.
 */
export class BrewRun implements FormerFormSession {
  public readonly parts: BrewParts;
  private readonly passes = new Passes();
  /** It changes at once, as the parts ask for it in the middle of a pass. */
  private readonly stand = signal<BrewStand>({ phase: 'before' });
  private readonly isIgnored = signal(false);
  /** The key of the message that the shot starts soon, while the user has to wait for that. */
  private readonly shotSoon = signal<string | undefined>(undefined);
  /** Nothing has happened to the brew yet. */
  private isUntouched = true;
  private form: FormerForm | undefined;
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
    return this.stand().phase === 'before' && this.looksForMachine()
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
    private readonly options: BrewSessionOptions,
    private readonly app: AppOfBrew,
  ) {
    this.parts = new BrewParts(
      {
        ...options,
        app,
        records: () => this.records(),
        awaitsShot: () => this.awaitsShot(),
        ignored: this.isIgnored,
        pass: (work) => this.pass(work),
      },
      this.hearParts(),
    );
    // Before all else that hears a tick, as the brew can be over with it: what shows the time
    // finds the clock standing then.
    this.clock.ticks$.subscribe(() => this.timeChanged());
    this.moments = options.machine?.moments$.subscribe((moment) =>
      this.pass(() => this.machineChangesHands(moment)),
    );
  }

  public get mode(): BrewMode {
    return this.options.mode;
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

  public follow(form: FormerForm): void {
    this.form = form;
  }

  public pass<T>(work: () => T): T {
    return this.passes.run(work);
  }

  public enter(stand: BrewStand): void {
    this.isUntouched = false;
    this.stand.set(stand);
  }

  public records(): boolean {
    return this.stand().phase === 'running' || this.awaitsShot();
  }

  public awaitsShot(): boolean {
    const stand = this.stand();
    return stand.phase === 'waiting' && stand.for === 'machine';
  }

  public ignoreWeight(ignored: boolean): void {
    this.isIgnored.set(ignored);
  }

  public timeChanged(): void {
    this.pass(() => {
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

  public isAsStored(): boolean {
    return this.mode.stored && this.isUntouched;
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
    this.passes.end();
    this.parts.dispose();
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
          this.form?.ends('machineCame');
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
      amount: (amount, grams) => this.form?.amount(amount, grams),
      busy: (key) => {
        this.shotSoon.set(key);
        this.form?.busy(key);
      },
      ends: (cause) => this.form?.ends(cause),
      firstDrip: () => this.form?.firstDrip(),
      named: (program) => this.form?.named(program),
      notice: (key, tone) => this.form?.notice(key, tone),
      reachable: () => this.form?.reachable(),
      sensorStarts: (sensor) => this.form?.sensorStarts(sensor),
      shotBegins: (wasToCome) => this.form?.shotBegins(wasToCome),
      shotStarted: (isFirst) => this.form?.shotStarted(isFirst),
      silent: (...told) => this.form?.silent(...told),
      startsLate: () => this.form?.startsLate() ?? Promise.resolve(),
      stopIsDue: (grams, weight) => this.form?.stopIsDue(grams, weight),
      taken: (values) => this.form?.taken(values),
      unreachable: (type) => this.form?.unreachable(type),
      weightMadeUp: (grams) => this.form?.weightMadeUp(grams),
    };
  }
}
