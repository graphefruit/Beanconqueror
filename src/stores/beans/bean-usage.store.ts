import { inject, Service, signal } from '@angular/core';

import { usedBeanWeight } from '../../services/beanUsage/used-bean-weight';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import {
  beanPartsOfBrew,
  doseOfPart,
  hasBeanParts,
} from '../brews/brew-bean-rules';
import { readSettled, StoreHub } from '../core/store-hub';
import { field, isStoredObject } from '../core/stored-entry-fields';

/** What the brews of one bean add up to. */
export interface BeanUsage {
  readonly brews: number;
  /** Grams used, by the rule of `usedBeanWeight`. */
  readonly grams: number;
  /**
   * The latest `config.unix_timestamp` of the brews, in seconds; undefined
   * when no brew has one that is a number.
   */
  readonly lastBrewAt: number | undefined;
}

export const NO_USAGE: BeanUsage = {
  brews: 0,
  grams: 0,
  lastBrewAt: undefined,
};

/**
 * The usage of every bean that has brews, keyed by bean uuid, in one pass
 * over the brews in their stored form. A brew of several beans counts for
 * each of them with its share. A field a stored brew does not have
 * counts with its default in `new Brew()`, as for the brew instances of
 * legacy code: no bean, no weights, time 0. An entry that is no object is
 * skipped.
 */
export function buildBeanUsage(
  storedBrews: readonly unknown[],
): ReadonlyMap<string, BeanUsage> {
  const usage = new Map<string, Mutable<BeanUsage>>();
  const add = (_bean: string, _grams: number, _at: unknown) => {
    let sum = usage.get(_bean);
    if (!sum) {
      sum = { ...NO_USAGE };
      usage.set(_bean, sum);
    }
    sum.brews++;
    sum.grams += _grams;
    if (
      typeof _at === 'number' &&
      Number.isFinite(_at) &&
      (sum.lastBrewAt === undefined || _at > sum.lastBrewAt)
    ) {
      sum.lastBrewAt = _at;
    }
  };
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const config = field(brew, 'config', { unix_timestamp: 0 }) as {
      unix_timestamp?: unknown;
    } | null;
    const at = config?.unix_timestamp;
    if (!hasBeanParts(brew)) {
      add(
        field(brew, 'bean', '') as string,
        usedBeanWeight({
          bean_weight_in: field(brew, 'bean_weight_in', 0) as number,
          grind_weight: field(brew, 'grind_weight', 0) as number,
        }),
        at,
      );
      continue;
    }
    // Each bean is charged its share; a part whose bean is gone, nobody.
    for (const part of beanPartsOfBrew(brew)) {
      if (part.bean !== '') {
        add(part.bean, doseOfPart(part), at);
      }
    }
  }
  return usage;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Brew count, grams used and last brew of every bean for new code, from the
 * stored brews without building brew instances. Recomputed once after each
 * change of the brews, when it is read next.
 */
@Service()
export class BeanUsageStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly version = signal(0);

  public readonly usage = readSettled(
    inject(StoreHub),
    this.brews,
    this.version,
    () => buildBeanUsage(this.brews.getRawEntries()),
    new Map<string, BeanUsage>(),
  );

  public constructor() {
    const markStale = () => this.version.update((version) => version + 1);
    // Stores live as long as the app, so there is nothing to unsubscribe.
    this.brews.attachOnEvent().subscribe(markStale);
    // The first read of the brews sends no event.
    this.brews.storageReady().then(markStale, markStale);
  }
}
