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
  public readonly current: Signal<MeasureSources> = computed(() => {
    const held = this.held();
    const now = this.connected();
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

  public release(): void {
    this.held.set(undefined);
  }
}
