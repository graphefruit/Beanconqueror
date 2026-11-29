import { inject, Service, Signal, signal } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { field } from '../beans/bean-usage.store';
import { readSettled, StoreHub } from '../core/store-hub';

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
  /** The different `bean` values of the brews. */
  readonly beans: ReadonlySet<unknown>;
  /**
   * The stored brew with the latest `config.unix_timestamp`; of several
   * with that time the one stored first, as a stable sort leaves it in front.
   */
  readonly lastBrew: Record<string, unknown>;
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
 * legacy code.
 */
export function buildEquipmentUsage(
  storedBrews: readonly unknown[],
  key: EquipmentKey,
): ReadonlyMap<string, EquipmentUsage> {
  const usage = new Map<
    string,
    Mutable<EquipmentUsage> & { beans: Set<unknown>; lastAt: unknown }
  >();
  for (const entry of storedBrews) {
    const brew = entry as Record<string, unknown>;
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
      };
      usage.set(uuid, sum);
    } else if ((at as number) > (sum.lastAt as number)) {
      sum.lastBrew = brew;
      sum.lastAt = at;
    }
    sum.brews++;
    sum.grindWeight += field(brew, 'grind_weight', 0) as number;
    const beverage = field(brew, 'brew_beverage_quantity', 0) as number;
    sum.quantity +=
      beverage > 0 ? beverage : (field(brew, 'brew_quantity', 0) as number);
    sum.beans.add(field(brew, 'bean', ''));
  }
  return usage;
}

/**
 * The stored brews of every bean (`bean`), grinder, preparation method or
 * water, keyed by its uuid, in stored order. An entry that is no object
 * counts with the defaults of `new Brew()`, as the empty brew legacy code
 * builds from it.
 */
export function buildBrewsByRef(
  storedBrews: readonly unknown[],
  key: BrewRefKey,
): ReadonlyMap<unknown, readonly unknown[]> {
  const byRef = new Map<unknown, unknown[]>();
  for (const entry of storedBrews) {
    const brew =
      entry !== null && typeof entry === 'object'
        ? (entry as Record<string, unknown>)
        : {};
    const ref = field(brew, key, '');
    const brews = byRef.get(ref);
    if (brews) {
      brews.push(entry);
    } else {
      byRef.set(ref, [entry]);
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
