import { inject, Service, Signal, signal } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { readSettled, StoreHub } from '../core/store-hub';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { beanUuidsOfBrew, hasBeanParts } from './brew-bean-rules';

/**
 * What the brews made with one grinder, one preparation method or one water
 * add up to.
 */
export interface EquipmentUsage {
  readonly brews: number;
  /** Sum of `grind_weight`, in grams. */
  readonly grindWeight: number;
  /** Sum of the beverage quantity, of the brew quantity where there is none. */
  readonly quantity: number;
  /** The different beans of the brews: `bean`, or each of several. */
  readonly beans: ReadonlySet<unknown>;
  /**
   * The stored brew with the latest `config.unix_timestamp`; of several
   * with that time the one stored first, as a stable sort leaves it in front.
   */
  readonly lastBrew: Record<string, unknown>;
  /** Whether a brew has a grinder speed, or a grinding time, above 0. */
  readonly speedUsed: boolean;
  readonly timerUsed: boolean;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

type EquipmentKey = 'mill' | 'method_of_preparation' | 'water';

/** The field of a stored brew that names its bean, grinder, method or water. */
export type BrewRefKey = 'bean' | EquipmentKey;

/**
 * The usage of every grinder (`mill`), preparation method
 * (`method_of_preparation`) or water (`water`) that has brews, keyed by its uuid, in one pass
 * over the brews in their stored form. A field a stored brew does not have
 * counts with its default in `new Brew()`, as for the brew instances of
 * legacy code. An entry that is no object is skipped.
 */
export function buildEquipmentUsage(
  storedBrews: readonly unknown[],
  key: EquipmentKey,
): ReadonlyMap<string, EquipmentUsage> {
  const usage = new Map<
    string,
    Mutable<EquipmentUsage> & { beans: Set<unknown>; lastAt: unknown }
  >();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const at = (
      field(brew, 'config', { unix_timestamp: 0 }) as {
        unix_timestamp?: unknown;
      } | null
    )?.unix_timestamp;
    const uuid = field(brew, key, '') as string;
    let sum = usage.get(uuid);
    if (!sum) {
      sum = {
        brews: 0,
        grindWeight: 0,
        quantity: 0,
        beans: new Set(),
        lastBrew: brew,
        lastAt: at,
        speedUsed: false,
        timerUsed: false,
      };
      usage.set(uuid, sum);
    } else if ((at as number) > (sum.lastAt as number)) {
      sum.lastBrew = brew;
      sum.lastAt = at;
    }
    sum.brews++;
    sum.speedUsed ||= above0(field(brew, 'mill_speed', 0));
    sum.timerUsed ||=
      above0(field(brew, 'mill_timer', 0)) ||
      above0(field(brew, 'mill_timer_milliseconds', 0));
    sum.grindWeight += field(brew, 'grind_weight', 0) as number;
    const beverage = field(brew, 'brew_beverage_quantity', 0) as number;
    sum.quantity +=
      beverage > 0 ? beverage : (field(brew, 'brew_quantity', 0) as number);
    if (hasBeanParts(brew)) {
      for (const bean of beanUuidsOfBrew(brew)) {
        sum.beans.add(bean);
      }
    } else {
      sum.beans.add(field(brew, 'bean', ''));
    }
  }
  return usage;
}

function above0(value: unknown): boolean {
  return typeof value === 'number' && value > 0;
}

/**
 * When a grinder, method or water was used last: the time of its last brew,
 * -1 when that brew has none (damaged import), undefined without brews.
 */
export function lastUseOf(
  usage: EquipmentUsage | undefined,
): number | undefined {
  if (!usage) {
    return undefined;
  }
  const config = usage.lastBrew.config as { unix_timestamp?: number } | null;
  return config?.unix_timestamp ?? -1;
}

function addTo(
  byRef: Map<unknown, unknown[]>,
  ref: unknown,
  brew: Record<string, unknown>,
): void {
  const brews = byRef.get(ref);
  if (brews) {
    brews.push(brew);
  } else {
    byRef.set(ref, [brew]);
  }
}

/**
 * The stored brews of every bean (`bean`), grinder, preparation method or
 * water, keyed by its uuid, in stored order. A brew of several beans is one
 * of each of them. An entry that is no object is skipped.
 */
export function buildBrewsByRef(
  storedBrews: readonly unknown[],
  key: BrewRefKey,
): ReadonlyMap<unknown, readonly unknown[]> {
  const byRef = new Map<unknown, unknown[]>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    if (key === 'bean' && hasBeanParts(brew)) {
      for (const bean of beanUuidsOfBrew(brew)) {
        addTo(byRef, bean, brew);
      }
    } else {
      addTo(byRef, field(brew, key, ''), brew);
    }
  }
  return byRef;
}

/**
 * Brew count, weights, beans and last brew of every grinder, preparation
 * method and water for their cards, and the brews of each of them and of each
 * bean, from the stored brews without building brew instances. Recomputed
 * once after each change of the brews, when it is read next.
 */
@Service()
export class BrewUsageStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly hub = inject(StoreHub);
  private readonly version = signal(0);

  public readonly byMill = this.usageBy('mill');
  public readonly byPreparation = this.usageBy('method_of_preparation');
  public readonly byWater = this.usageBy('water');

  private readonly brewsByRef: Record<
    BrewRefKey,
    Signal<ReadonlyMap<unknown, readonly unknown[]>>
  > = {
    bean: this.brewsBy('bean'),
    mill: this.brewsBy('mill'),
    method_of_preparation: this.brewsBy('method_of_preparation'),
    water: this.brewsBy('water'),
  };

  public constructor() {
    const markStale = () => this.version.update((version) => version + 1);
    // Stores live as long as the app, so there is nothing to unsubscribe.
    this.brews.attachOnEvent().subscribe(markStale);
    // The first read of the brews sends no event.
    this.brews.storageReady().then(markStale, markStale);
  }

  /**
   * The brews of one bean, grinder, method or water as new instances, built
   * as `UIBrewStorage.getAllEntries()` builds them, for legacy code: only
   * these brews are built, and nothing keeps them.
   */
  public brewsOf(key: BrewRefKey, uuid: string): Brew[] {
    return (this.brewsByRef[key]().get(uuid) ?? []).map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as IBrew);
      return brew;
    });
  }

  /**
   * The stored brews of one bean, grinder, method or water, as they are
   * stored and read-only, for the rules of new code.
   */
  public storedBrewsOf(key: BrewRefKey, uuid: string): readonly unknown[] {
    return this.brewsByRef[key]().get(uuid) ?? [];
  }

  private brewsBy(
    key: BrewRefKey,
  ): Signal<ReadonlyMap<unknown, readonly unknown[]>> {
    return readSettled(
      this.hub,
      this.brews,
      this.version,
      () => buildBrewsByRef(this.brews.getRawEntries(), key),
      new Map<unknown, readonly unknown[]>(),
    );
  }

  private usageBy(
    key: EquipmentKey,
  ): Signal<ReadonlyMap<string, EquipmentUsage>> {
    return readSettled(
      this.hub,
      this.brews,
      this.version,
      () => buildEquipmentUsage(this.brews.getRawEntries(), key),
      new Map<string, EquipmentUsage>(),
    );
  }
}
