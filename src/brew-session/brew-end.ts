import { signal } from '@angular/core';

import type { StopCause } from './rules/machine-stop-rules';

/**
 * What has ended a brew. Its shot ends once, but the coffee drips on after that, and
 * the brew is recorded until this is over, too. So what has ended the shot first is
 * the reason, whatever ends the recording.
 */
export class BrewEnd {
  private readonly reason = signal<StopCause | null>(null);
  /** Null while the brew runs, and where nothing was recorded. */
  public readonly stoppedBy = this.reason.asReadonly();
  /** The shot is over by then, while the recording goes on. */
  private shotEndedBy: StopCause | undefined;
  private isMachineDone = false;

  /** The machine has reported the end of the shot, so all that comes now drips. */
  public get machineIsDone(): boolean {
    return this.isMachineDone;
  }

  public machineEnded(): void {
    this.isMachineDone = true;
    this.shotEndedBy ??= 'machineEnded';
  }

  /** The app tells the machine to stop, as the weight is reached. */
  public weightReached(): void {
    this.shotEndedBy ??= 'weightReached';
  }

  /** That stop was not taken, or the machine had ended the shot by itself. */
  public weightStoppedNothing(): void {
    if (this.shotEndedBy === 'weightReached') {
      this.shotEndedBy = undefined;
    }
  }

  /** The recording is over. */
  public stopped(by: StopCause): void {
    this.reason.update((before) => before ?? this.shotEndedBy ?? by);
  }

  /** The brew goes on, also with another shot, or its recording is gone. */
  public forget(): void {
    this.shotEndedBy = undefined;
    this.isMachineDone = false;
    this.reason.set(null);
  }
}
