import {
  linkedSignal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';

import { Subject } from 'rxjs';

import type {
  BrewAction,
  BrewBusy,
  BrewEvent,
  BrewReading,
  BrewSession,
  BrewSessionOptions,
  BrewState,
  LoadedShot,
  Measured,
  Shot,
  WeightStop,
} from '../brew-session/brew-session';
import type { SilentDevice } from '../brew-session/rules/deviceSilenceHint';
import {
  sourcesOf,
  type ConnectedForBrew,
  type MeasureSources,
} from '../brew-session/rules/measure-sources';
import type { StartCause } from '../brew-session/rules/start-rules';
import type { ClockTime } from '../brew-session/rules/timer-status';
import { SessionClock, type ClockPace } from '../brew-session/session-clock';
import { BrewFlow } from '../classes/brew/brewFlow';
import type { StopProgram } from '../stores/preparations/stop-weight-rules';

type Running = Extract<BrewState, { phase: 'running' }>;

const NOTHING: ConnectedForBrew = {
  machine: undefined,
  machineAway: false,
  scale: false,
  scaleSilent: false,
  twoWeights: false,
  pressureSensor: false,
  thermometer: false,
  espresso: false,
  barista: false,
};
const ZERO: ClockTime = { seconds: 0, milliseconds: 0 };

/** Who measures a brew with these devices, as the session tells it. */
export function measuredBy(devices: Partial<ConnectedForBrew>): MeasureSources {
  return sourcesOf({ ...NOTHING, ...devices });
}

/** A shot that "Done" has ended, with what a test says of it. */
export function shotOf(shot: Partial<Shot> = {}): Shot {
  return {
    measured: {},
    flow: new BrewFlow(),
    averageFlow: 0,
    stoppedBy: 'button',
    machineNotes: [],
    ...shot,
  };
}

const OFFERS: Readonly<Record<BrewState['phase'], readonly BrewAction[]>> = {
  before: ['start'],
  waiting: ['startNow', 'stopWaiting'],
  starting: ['stopWaiting'],
  running: ['finish'],
  done: [],
};

/**
 * What a brew offers that a tap starts, and that has no field for its marks.
 *
 * @param isLoaded its shot was given to load(), it has not ended here
 */
export function usualOffers(
  state: BrewState,
  { weight, pressure, away }: MeasureSources,
  isLoaded: boolean,
): ReadonlySet<BrewAction> {
  const offers = new Set<BrewAction>(['reset', ...OFFERS[state.phase]]);
  if (state.phase === 'done') {
    const { stoppedBy, suppliers } = state.shot;
    // The scale was set to zero since, so the brew would go on from there.
    const isSetBack = isLoaded && suppliers?.weight === 'scale';
    if (stoppedBy === null) {
      offers.add('start');
    } else if (!isSetBack) {
      offers.add('resume');
    }
  }
  if (weight === 'scale' && !away.includes('scale')) {
    if (state.phase === 'running') {
      offers.add(state.weightIgnored ? 'countWeight' : 'ignoreWeight');
    }
    if (state.phase !== 'starting') {
      offers.add('tare');
    }
  }
  if (pressure === 'pressureSensor') {
    offers.add('zeroPressure');
  }
  return offers;
}

/** As long as the session offers the same, a screen gets the same set. */
export function sameOffers(
  before: ReadonlySet<BrewAction>,
  now: ReadonlySet<BrewAction>,
): boolean {
  return (
    before.size === now.size && [...now].every((offer) => before.has(offer))
  );
}

/** Whether a device has sent something that a curve is drawn from. */
function isMeasured({
  weight,
  pressure,
  temperature,
}: Partial<BrewReading>): boolean {
  return [weight, pressure, temperature].some((value) => value !== undefined);
}

function hasCurve(flow: BrewFlow | undefined): boolean {
  return [flow?.weight, flow?.pressureFlow, flow?.temperatureFlow].some(
    (samples) => samples?.length > 0,
  );
}

/**
 * A brew session that hears no device: a test says where the brew stands, what
 * it offers and what is measured. A step such as start() or stop() does what the
 * session does with it, the event included, and what is pressed is only noted.
 */
export class StandInSession implements BrewSession {
  public readonly state = signal<BrewState>({ phase: 'before' });
  public readonly sources: WritableSignal<MeasureSources> = signal(
    measuredBy({}),
  );
  /** The usual ones, or those a test has set, as long as the brew stands there. */
  public readonly offers: WritableSignal<ReadonlySet<BrewAction>> =
    linkedSignal(
      () => usualOffers(this.state(), this.sources(), this.isLoaded()),
      { equal: sameOffers },
    );
  public readonly measured = signal<Measured>({});
  public readonly silent = signal<
    Readonly<Partial<Record<SilentDevice, string>>>
  >({});
  public readonly stopsAt: WritableSignal<WeightStop | null> = signal(null);
  public readonly busy = signal<BrewBusy | null>(null);
  public readonly hasData = signal(false);
  /** Asked at each start of the clock. */
  public pace: ClockPace = { tickMs: 1000, withMilliseconds: false };
  public readonly clock = new SessionClock(() => this.pace);
  public isTaredWithLoad = false;

  /** What the screen has asked for, in order. */
  public readonly pressed: BrewAction[] = [];
  /** How the screen has opened it. */
  public options: BrewSessionOptions | undefined;

  /** The shot in it comes from load(), and no brew has gone on from it since. */
  protected readonly isLoaded = signal(false);
  private readonly told = new Subject<BrewEvent>();
  private readonly sent = new Subject<BrewReading>();
  private latest: BrewReading = { seconds: 0 };
  /** The last weight that the brew has taken. */
  private taken: number | undefined;
  /** How the brew ran before its stop. */
  private ran: Running = {
    phase: 'running',
    startedBy: 'button',
    weightIgnored: false,
  };

  public readonly events$ = this.told.asObservable();
  public readonly readings = {
    latest: () => this.latest,
    changes$: this.sent.asObservable(),
  };

  public press(action: BrewAction): void {
    this.pressed.push(action);
  }

  public enterTime(time: ClockTime): void {
    this.clock.set(time);
    const state = untracked(this.state);
    if (state.phase === 'done') {
      this.end({
        ...state.shot,
        measured: { ...state.shot.measured, time },
      });
    }
  }

  public load(shot: LoadedShot | undefined): boolean {
    const { phase } = untracked(this.state);
    if (phase !== 'before' && phase !== 'done') {
      return false;
    }
    this.empty();
    if (!shot) {
      this.state.set({ phase: 'before' });
      return true;
    }
    this.clock.set(shot.measured.time ?? ZERO);
    this.hasData.set(hasCurve(shot.flow));
    this.end(shotOf({ stoppedBy: null, ...shot }));
    this.isLoaded.set(true);
    return true;
  }

  public shotSoFar(): Shot | undefined {
    const state = untracked(this.state);
    switch (state.phase) {
      case 'done':
        return state.shot;
      case 'waiting':
        return undefined;
      case 'running':
        return this.shotNow({ ...this.recorded(), stoppedBy: null });
      default:
        return this.clock.now().seconds > 0
          ? this.shotNow({ stoppedBy: null })
          : undefined;
    }
  }

  public endForSaving(): Shot | undefined {
    const { phase } = untracked(this.state);
    if (phase === 'running') {
      this.stop({ stoppedBy: 'saving' });
    } else if (phase === 'waiting' || phase === 'starting') {
      const time = this.typedTime();
      this.empty();
      this.clock.set(time);
      this.state.set({ phase: 'before' });
    }
    return this.shotSoFar();
  }

  public taredWithLoad(): boolean {
    return this.isTaredWithLoad;
  }

  /** Tells an event as it is; the steps below tell those of a brew themselves. */
  public tell(event: BrewEvent): void {
    this.told.next(event);
  }

  /**
   * The brew waits: for its first weight after a reset, which tells what shot lay
   * there; for its machine while the clock runs already.
   */
  public wait(what: 'scale' | 'machine'): void {
    if (what === 'scale' && untracked(this.state).phase === 'done') {
      this.reset();
    }
    this.empty();
    this.state.set({ phase: 'waiting', for: what });
    this.tell({ kind: 'waiting', for: what });
    if (what === 'machine') {
      this.clock.start();
    }
  }

  /** It begins, from a time that somebody has typed before. */
  public start(by: StartCause = 'button', program?: StopProgram): void {
    const state = untracked(this.state);
    const from = this.typedTime();
    this.empty();
    this.state.set({
      phase: 'running',
      startedBy: by,
      weightIgnored: false,
      ...(program && { program }),
    });
    this.tell({
      kind: 'started',
      by,
      ...(state.phase === 'waiting' && { waitedFor: state.for }),
    });
    this.clock.start(from);
  }

  /** It is over; `shot` has what a test wants to know of it besides its time. */
  public stop(shot: Partial<Shot> = {}): void {
    const state = untracked(this.state);
    if (state.phase === 'running') {
      this.ran = state;
    }
    const whole = this.wholeShot(shot);
    this.isLoaded.set(false);
    this.end(whole);
    this.tell({ kind: 'stopped', shot: whole });
  }

  /** It goes on with the same recording; its time is again that of the clock. */
  public resume(): void {
    this.measured.update((measured) =>
      Object.fromEntries(
        Object.entries(measured).filter(([name]) => name !== 'time'),
      ),
    );
    this.state.set(this.ran);
    this.clock.resume();
    this.tell({ kind: 'resumed' });
  }

  /** All that was measured is thrown away, as a shot where a brew ran or was over. */
  public reset(): void {
    const { phase } = untracked(this.state);
    const shot = phase === 'running' ? this.wholeShot() : this.shotSoFar();
    this.empty();
    this.state.set({ phase: 'before' });
    this.tell({
      kind: 'reset',
      ...((phase === 'running' || phase === 'done') && { shot }),
    });
  }

  public mark(
    mark: 'bloom' | 'firstDrip',
    by: 'user' | 'scale' = 'user',
  ): void {
    const at = this.clock.now();
    this.measured.update((measured) => ({ ...measured, [mark]: at }));
    this.tell({ kind: 'marked', mark, at, by });
  }

  public ignoreWeight(isIgnored: boolean): void {
    this.state.update((state) =>
      state.phase === 'running'
        ? { ...state, weightIgnored: isIgnored }
        : state,
    );
  }

  /**
   * One reading with all that is measured at this moment: what is left out,
   * nobody sends. What the brew counts of the weight follows from that, unless
   * a test says it, as for a weight that the brew refuses.
   */
  public send(values: Partial<BrewReading>): void {
    const counted = this.countedOf(values);
    if (untracked(this.state).phase === 'running') {
      this.hasData.update((has) => has || isMeasured(values));
    }
    this.latest = {
      seconds: untracked(this.clock.seconds),
      ...values,
      ...(counted !== undefined && { counted }),
    };
    this.sent.next(this.latest);
  }

  public dispose(): void {
    this.clock.dispose();
    this.told.complete();
    this.sent.complete();
  }

  /** What a brew that runs has recorded beside what is measured: here nothing. */
  protected recorded(): Partial<Shot> {
    return {};
  }

  /** A brew that runs ends here: its shot, with what a test says of it. */
  protected wholeShot(shot: Partial<Shot> = {}): Shot {
    this.clock.pause();
    return this.shotNow({ ...this.recorded(), ...shot });
  }

  /** The time that somebody has typed for a brew that is still to begin; that of a shot was measured. */
  private typedTime(): ClockTime {
    const { phase } = untracked(this.state);
    const isToBegin = phase === 'before' || phase === 'starting';
    const isMeasured = untracked(this.measured).time !== undefined;
    return isToBegin && !isMeasured ? this.clock.now() : ZERO;
  }

  /** A shot with all that is measured by now. */
  private shotNow(shot: Partial<Shot>): Shot {
    return shotOf({
      ...shot,
      measured: {
        ...untracked(this.measured),
        time: this.clock.now(),
        ...shot.measured,
      },
    });
  }

  /**
   * The last weight that the brew has taken: none before it has begun and while
   * nobody weighs, the same as before while the scale is ignored and once the
   * brew is over.
   */
  private countedOf({
    weight,
    counted,
  }: Partial<BrewReading>): number | undefined {
    const state = untracked(this.state);
    if (
      weight === undefined ||
      (state.phase !== 'running' && state.phase !== 'done')
    ) {
      return counted;
    }
    const isTaken = state.phase === 'running' && !state.weightIgnored;
    this.taken = counted ?? (isTaken ? weight : this.taken);
    return this.taken;
  }

  private end(shot: Shot): void {
    this.measured.set(shot.measured);
    this.state.set({ phase: 'done', shot });
  }

  private empty(): void {
    this.clock.reset();
    this.measured.set({});
    this.hasData.set(false);
    this.isLoaded.set(false);
    this.latest = { seconds: 0 };
    this.taken = undefined;
  }
}
