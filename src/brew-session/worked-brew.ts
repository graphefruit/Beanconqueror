import type { BrewProgress } from './brew-progress';
import type { BrewSession } from './brew-session';
import type { StopCause } from './rules/machine-stop-rules';
import type { StartCause } from './rules/start-rules';

/** What takes a brew from one phase to the next. A part that works the brew gets of it what it needs. */
export interface WorkedBrew extends Pick<BrewSession, 'state'> {
  readonly progress: BrewProgress;
  /**
   * Resolves once the brew has begun or waits for its machine, or does not: see BrewStart.ask().
   * 'startNow' in the wait for the machine begins it without.
   */
  start(by: StartCause): Promise<void>;
  /** The first weight starts the brew. Resolves once the scale is ready for it. */
  waitForScale(): Promise<void>;
  /** For the first weight or for the machine, or takes a start back whose clock does not run yet. */
  stopWaiting(): void;
  /** Nothing, where the brew does not run: a machine goes on to report its end, also after "Done". */
  stop(cause: StopCause): void;
  /**
   * Goes on after a stop with the same recording, and starts no machine. Nothing beside a shot that
   * was loaded and cannot go on: its clock has not started, as `clock.status()` says.
   */
  resume(by: StartCause): void;
  /** Resolves once the devices are ready for the next brew, which can begin before that. */
  reset(): Promise<void>;
  ignoreWeight(ignored: boolean): void;
  /** Until its first start, wait or reset a stored brew is as it was stored, and no device has a part in it. */
  isAsStored(): boolean;
}
