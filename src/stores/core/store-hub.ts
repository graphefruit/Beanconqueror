import { computed, linkedSignal, Service, Signal, signal } from '@angular/core';

import type { Observable } from 'rxjs';

export type StoreLoadState = 'ready' | 'reloading';

/**
 * What the stores share. While an import reads all collections anew, every
 * store keeps what it showed before, and all of them change together once
 * the reload has ended, also when it failed.
 */
@Service()
export class StoreHub {
  private readonly reloads = signal(0);
  private waiting: (() => void)[] = [];

  public readonly loadState: Signal<StoreLoadState> = computed(() =>
    this.reloads() > 0 ? 'reloading' : 'ready',
  );

  /** Runs `work`, which replaces the stored data and reads it anew. */
  public async reload<R>(work: () => Promise<R>): Promise<R> {
    this.reloads.update((reloads) => reloads + 1);
    try {
      return await work();
    } finally {
      this.reloads.update((reloads) => reloads - 1);
      if (this.reloads() === 0) {
        const waiting = this.waiting;
        this.waiting = [];
        waiting.forEach((resume) => resume());
      }
    }
  }

  /**
   * Resolves once no reload runs. A write that starts from what a store
   * showed before the reload would put that back over the new data.
   */
  public idle(): Promise<void> {
    return this.reloads() === 0
      ? Promise.resolve()
      : new Promise((resume) => this.waiting.push(resume));
  }
}

/**
 * Runs the writes handed to it one after the other, so each one starts from
 * what the one before saved, and none while the stores reload: the data in
 * memory is the one from before the import, and saving it would put it back
 * over the imported data. The reload itself must not wait for such a write.
 */
export function writesInTurn(
  hub: StoreHub,
): <R>(write: () => Promise<R>) => Promise<R> {
  let lastWrite: Promise<unknown> = Promise.resolve();
  return (write) => {
    const result = lastWrite.then(() => hub.idle()).then(write);
    lastWrite = result.catch(() => undefined);
    return result;
  };
}

/**
 * `read` once after each `version` of a collection. While the stores reload,
 * and while the collection is not read, the last value stays: a collection
 * that is being read, or could not be read, is not an empty one.
 */
export function readSettled<V>(
  hub: StoreHub,
  collection: { isRead(): boolean },
  version: Signal<number>,
  read: (previous: V | undefined) => V,
  initial: V,
): Signal<V> {
  return linkedSignal<unknown, V>({
    source: () => [version(), hub.loadState()],
    computation: (_source, previous) =>
      hub.loadState() === 'ready' && collection.isRead()
        ? read(previous?.value)
        : (previous?.value ?? initial),
  });
}

/**
 * Counts the changes of a collection for `readSettled`. The first read sends
 * no event, so its end counts as well, unless it was done before.
 */
export function collectionVersion(source: {
  attachOnEvent(): Observable<unknown>;
  storageReady(): Promise<unknown>;
  isRead(): boolean;
}): Signal<number> {
  const version = signal(0);
  const markStale = () => version.update((count) => count + 1);
  // Stores live as long as the app, so there is nothing to unsubscribe.
  source.attachOnEvent().subscribe(markStale);
  if (!source.isRead()) {
    source.storageReady().then(markStale, markStale);
  }
  return version.asReadonly();
}
