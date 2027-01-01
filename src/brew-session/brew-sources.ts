import { computed, signal, untracked, type Signal } from '@angular/core';

import {
  recordingSources,
  sourcesOf,
  type ConnectedForBrew,
  type MeasureSources,
} from './rules/measure-sources';

/**
 * What a brew knows of its machine beyond the connection to it, which only says how the last
 * search for it went.
 */
type MachineNews =
  /** It could not be reached as the brew began, and has sent nothing since. */
  | 'unreachable'
  /** It answers no more, which its connection does not say. */
  | 'lost'
  /** It sends something, though the last search for it was in vain. */
  | 'sends';

/**
 * Which device each value of an open brew comes from. Before a recording that
 * follows whatever is connected and chosen; from hold() until release() whoever
 * measures a value goes on with it.
 */
export class BrewSources {
  /** The last answer of a recording, undefined without one. */
  private readonly held = signal<MeasureSources | undefined>(undefined);
  /** Undefined where its connection says all. */
  private readonly machineNews = signal<MachineNews | undefined>(undefined);
  private readonly now = computed(() => {
    const connected = this.connected();
    const news = this.machineNews();
    return {
      ...connected,
      machineAway: news ? news !== 'sends' : connected.machineAway,
      machineUnreachable: news === 'unreachable',
    };
  });
  public readonly current: Signal<MeasureSources> = computed(() => {
    const held = this.held();
    return held ? recordingSources(held, this.now()) : sourcesOf(this.now());
  });

  /** @param connected what is connected and chosen now, read from signals */
  constructor(private readonly connected: () => ConnectedForBrew) {}

  /**
   * A recording begins with what is connected now, whatever the one before held. A machine that
   * sends something by then, though it was looked for in vain, measures it as well.
   *
   * @param machineIsAway as its driver says, see BrewMachine. One that was out of reach at the
   *   tap can be back by the start: then its connection counts again, and it measures all of it
   */
  public hold(machineIsAway = false): void {
    const sends = untracked(this.machineNews) === 'sends';
    if (sends === machineIsAway) {
      // Its driver knows better by now.
      this.machineNews.set(undefined);
    }
    this.held.set(sourcesOf(untracked(this.now)));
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
    this.machineNews.set('unreachable');
    this.follow();
  }

  /**
   * It answers no more, though it may count as connected: its values have a gap until it sends
   * something again.
   */
  public machineLost(): void {
    // Of one that could not be reached this is no news.
    if (untracked(this.machineNews) !== 'unreachable') {
      // A connection that says so itself also says that the machine is back.
      const { machineAway } = untracked(this.connected);
      this.machineNews.set(machineAway ? undefined : 'lost');
    }
  }

  /**
   * To call as it is let go, because it is looked for again or another method was chosen: what
   * was heard of it says nothing of the next one. A recording that could not reach it stays one
   * that has begun without its machine.
   */
  public machineGoes(): void {
    const isRecorded = untracked(this.held) !== undefined;
    if (!isRecorded || untracked(this.machineNews) !== 'unreachable') {
      this.machineNews.set(undefined);
    }
  }

  /** It sends something: the brew takes from it what nobody else measures. */
  public machineAnswered(): void {
    const { machineAway } = untracked(this.connected);
    this.machineNews.set(machineAway ? 'sends' : undefined);
    if (untracked(this.held)?.machineMissing) {
      this.follow();
    }
  }

  /**
   * It answers a moment after the start, so the recording begins with it after all. It stays the
   * kind of brew that it began as.
   */
  public machineReachable(): void {
    this.machineNews.set('sends');
    const kind = untracked(this.held)?.kind;
    this.held.set(sourcesOf({ ...untracked(this.now), ...kind }));
  }

  /** That the machine has gone stays known, as its connection does not say so. */
  public release(): void {
    if (untracked(this.machineNews) !== 'lost') {
      this.machineNews.set(undefined);
    }
    this.held.set(undefined);
  }
}
