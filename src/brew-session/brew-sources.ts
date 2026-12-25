import { computed, signal, untracked, type Signal } from '@angular/core';

import {
  recordingSources,
  sourcesOf,
  type ConnectedForBrew,
  type MeasureSources,
} from './rules/measure-sources';

/**
 * Which device each value of an open brew comes from. Before a recording that
 * follows whatever is connected and chosen; from hold() until release() whoever
 * measures a value goes on with it.
 */
export class BrewSources {
  /** The last answer of a recording, undefined without one. */
  private readonly held = signal<MeasureSources | undefined>(undefined);
  /** The brew began without its machine, which has sent nothing since. */
  private readonly machineMissing = signal(false);
  public readonly current: Signal<MeasureSources> = computed(() => {
    const held = this.held();
    const connected = this.connected();
    const machineMissing = this.machineMissing();
    const now = {
      ...connected,
      machineAway: connected.machineAway || machineMissing,
      machineMissing,
    };
    return held ? recordingSources(held, now) : sourcesOf(now);
  });

  /** @param connected what is connected and chosen now, read from signals */
  constructor(private readonly connected: () => ConnectedForBrew) {}

  /** A recording begins with what is connected now, whatever the one before held. */
  public hold(): void {
    this.held.set(undefined);
    this.held.set(untracked(this.current));
  }

  /**
   * To call whenever a device came or went, so that one which has joined the
   * recording is held as well: when it fails, nobody else takes over from it.
   */
  public follow(): void {
    if (untracked(this.held)) {
      this.held.set(untracked(this.current));
    }
  }

  /**
   * The machine of the brew that begins, or is about to, is out of reach. As long as
   * it has measured nothing of it, whatever stands beside it or connects does that in
   * its place, as far as it can, also once the machine answers.
   */
  public machineUnreachable(): void {
    this.machineMissing.set(true);
    this.follow();
  }

  /** It sends something: the brew takes from it what nobody else measures. */
  public machineAnswered(): void {
    this.machineMissing.set(false);
    if (untracked(this.held)?.machineMissing) {
      this.follow();
    }
  }

  /** It answers a moment after the start, so the recording begins with it after all. */
  public machineReachable(): void {
    this.machineAnswered();
    this.hold();
  }

  public release(): void {
    this.machineMissing.set(false);
    this.held.set(undefined);
  }
}
