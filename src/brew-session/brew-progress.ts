import { signal, untracked } from '@angular/core';

import { Subject } from 'rxjs';

import type { StopProgram } from '../stores/preparations/stop-weight-rules';
import type { BrewEvent, BrewState, Shot } from './brew-session';
import { Passes } from './passes';
import type { StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';
import type { ClockTime } from './rules/timer-status';

type Waiting = Extract<BrewState, { phase: 'waiting' }>;
/** Where a brew stands, without what a view gets to see beside it. */
type Stand =
  | Exclude<BrewState, { phase: 'done' | 'running' }>
  | { readonly phase: 'running' }
  /** Its shot is made as somebody asks for it first, and is the same for all who ask later. */
  | { readonly phase: 'done'; readonly shot: () => Shot };

/** What the progress asks the brew each time it needs it. */
export interface BrewProgressOptions {
  /** The user has the brew ignore the scale. */
  readonly ignored: () => boolean;
  /** Of the shot that runs, once its machine has named it. */
  readonly program: () => StopProgram | undefined;
  /** That of the brew that has stopped. Asked for once for each stop. */
  readonly endedShot: () => Shot;
  /** All that a brew has by now which `stoppedBy` ends without a stop of its own. */
  readonly shot: (stoppedBy: StopCause) => Shot;
}

/**
 * Where a brew stands, and who hears of it when. The brew itself goes by it at once. A view gets
 * the state and each event only once the pass is through that has caused them (see Passes), in the
 * order in which things have happened. Whoever runs the brew says here what happens to it.
 */
export class BrewProgress {
  private readonly passes = new Passes();
  /** It changes at once, as the parts ask for it in the middle of a pass. */
  private readonly stand = signal<Stand>({ phase: 'before' });
  private readonly told = signal<BrewState>({ phase: 'before' });
  private readonly events = new Subject<BrewEvent>();
  private waitedFor: Waiting['for'] | undefined;
  private startedBy: StartCause = 'button';
  private isTouched = false;
  /** What a start that is under way gives back once it is taken back. */
  private beforeStart: Stand = { phase: 'before' };

  public readonly state = this.told.asReadonly();
  public readonly events$ = this.events.asObservable();

  constructor(private readonly brew: BrewProgressOptions) {}

  /** Also in the middle of a pass, in which `state` is still that of before. */
  public phase(): BrewState['phase'] {
    return this.stand().phase;
  }

  /** From the start of the brew to its stop: the clock runs, or is about to. */
  public records(): boolean {
    return this.phase() === 'running' || this.awaitsShot();
  }

  /** It waits for a shot that somebody starts at its machine; the clock runs already. */
  public awaitsShot(): boolean {
    const stand = this.stand();
    return stand.phase === 'waiting' && stand.for === 'machine';
  }

  /** It was not started since the session is open, nor reset. */
  public isUntouched(): boolean {
    return !this.isTouched;
  }

  /** Does `work` as a pass, or as a part of the one that goes on. */
  public pass<T>(work: () => T): T {
    return this.passes.run(work);
  }

  /** What somebody asks for who listens: a pass of its own, once this one is through and told. */
  public next(work: () => void): void {
    this.passes.next(work);
  }

  /** What changes where the brew stands has a method of its own below, and is told by that. */
  public tell(event: BrewEvent): void {
    this.passes.tell(() => this.events.next(event));
  }

  /** Tells all that has happened so far, in the middle of the pass: before a device hears of it. */
  public tellNow(): void {
    this.passes.tellNow();
  }

  /** `by` has asked for a start that has to wait. */
  public waits(on: Waiting['for'], by: StartCause = 'button'): void {
    this.startedBy = by;
    this.enter({ phase: 'waiting', for: on });
    this.waitedFor = on;
    this.tell({ kind: 'waiting', for: on });
  }

  /** Somebody or something has asked for the start, and the devices get ready for it. */
  public starts(): void {
    const { waitedFor } = this;
    const stand = untracked(this.stand);
    // A wait has thrown away what was here before it.
    this.beforeStart = stand.phase === 'done' ? stand : { phase: 'before' };
    this.enter({ phase: 'starting' });
    this.waitedFor = waitedFor;
  }

  /** The brew runs. Without a cause it is begun by who has asked for the start before the wait. */
  public begins(by: StartCause = this.startedBy): void {
    const { waitedFor } = this;
    this.startedBy = by;
    this.enter({ phase: 'running' });
    this.tell({ kind: 'started', by, ...(waitedFor && { waitedFor }) });
  }

  /**
   * The brew is over. Its shot has all that comes in until the end of this pass, unless it is
   * thrown away before that.
   */
  public stops(): void {
    let made: Shot | undefined;
    const shot = () => (made ??= this.brew.endedShot());
    this.enter({ phase: 'done', shot });
    this.passes.tell(() => this.events.next({ kind: 'stopped', shot: shot() }));
  }

  /** It runs again after its stop, with the same recording. */
  public goesOn(): void {
    this.enter({ phase: 'running' });
    this.tell({ kind: 'resumed' });
  }

  /** To call before anything is thrown away: what a brew has had goes with the event. */
  public resets(): void {
    const shot = this.shotToThrowAway();
    this.enter({ phase: 'before' });
    this.tell({ kind: 'reset', ...(shot && { shot }) });
  }

  /**
   * Another shot is shown in place of what was here, or none. Nothing of that has happened to this
   * brew, so only the state says it.
   */
  public shows(shot: Shot | undefined): void {
    const stand: Stand = shot
      ? { phase: 'done', shot: () => shot }
      : { phase: 'before' };
    this.stand.set(stand);
    this.publish(stand);
  }

  /** Somebody has put the time right of the brew that is over, and with it that of its shot. */
  public correctsTime(time: ClockTime): void {
    const stand = untracked(this.stand);
    if (stand.phase === 'done') {
      const shot = stand.shot();
      this.shows({ ...shot, measured: { ...shot.measured, time } });
    }
  }

  /**
   * Nobody wants the start that is under way any more. A shot that was shown until then is there
   * again. No event says it, as none has said that it starts.
   */
  public takesStartBack(): void {
    if (this.phase() === 'starting') {
      this.waitedFor = undefined;
      this.stand.set(this.beforeStart);
      this.publish(this.beforeStart);
    }
  }

  /** The first weight is waited for no more. Nothing, where the brew has gone on from that by now. */
  public givesUpWait(): void {
    const stand = untracked(this.stand);
    if (stand.phase === 'waiting' && stand.for === 'scale') {
      this.enter({ phase: 'before' });
    }
  }

  /** To call when what the state names beside the phase is another one now. */
  public changes(): void {
    const stand = untracked(this.stand);
    if (stand.phase === 'running') {
      this.publish(stand);
    }
  }

  /** For good: nobody is told anything any more. */
  public end(): void {
    this.passes.end();
    this.events.complete();
  }

  private enter(stand: Stand): void {
    this.isTouched ||= stand.phase !== 'starting';
    this.waitedFor = undefined;
    this.stand.set(stand);
    this.publish(stand);
  }

  private publish(stand: Stand): void {
    this.passes.tell(() => this.told.set(this.stateOf(stand)));
  }

  private stateOf(stand: Stand): BrewState {
    switch (stand.phase) {
      case 'done':
        return { phase: 'done', shot: stand.shot() };
      case 'running': {
        const program = this.brew.program();
        return {
          phase: 'running',
          startedBy: this.startedBy,
          weightIgnored: this.brew.ignored(),
          ...(program && { program }),
        };
      }
      default:
        return stand;
    }
  }

  /** A brew that runs counts as ended by hand. One that has only waited has nothing to bring back. */
  private shotToThrowAway(): Shot | undefined {
    const stand = untracked(this.stand);
    switch (stand.phase) {
      case 'running':
        return this.brew.shot('button');
      case 'done':
        return stand.shot();
      default:
        return undefined;
    }
  }
}
