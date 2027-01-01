import { inject, Injector, Service, Signal } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { accessoriesOfBrew } from '../accessories/accessory-rules';
import { AccessoryStore } from '../accessories/accessory.store';
import { collectionVersion, readSettled, StoreHub } from '../core/store-hub';
import {
  field,
  isStoredObject,
  numberField,
} from '../core/stored-entry-fields';
import { beanUuidsOfBrew, hasBeanParts } from './brew-bean-rules';
import { referencedGraph, type EquipmentUsage } from './brew-usage-rules';

// The type of what the store's signals hold, for the pages that read them.
export type { EquipmentUsage } from './brew-usage-rules';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

type EquipmentKey = 'mill' | 'method_of_preparation' | 'water' | 'vessel';

/** The usage of the reference curves of the library, keyed as the others. */
type UsageKey = EquipmentKey | 'graph';

/**
 * The field of a stored brew that names its bean, grinder, method, water or
 * vessel.
 */
export type BrewRefKey = 'bean' | EquipmentKey;

/**
 * The usage of every grinder (`mill`), preparation method
 * (`method_of_preparation`), water (`water`), vessel or reference curve
 * (`graph`) that has brews, keyed by its uuid, in one pass
 * over the brews in their stored form. A field a stored brew does not have
 * counts with its default in `new Brew()`, as for the brew instances of
 * legacy code. An entry that is no object is skipped.
 */
export function buildEquipmentUsage(
  storedBrews: readonly unknown[],
  key: UsageKey,
): ReadonlyMap<string, EquipmentUsage> {
  return buildUsage(storedBrews, (brew) => [
    key === 'graph' ? referencedGraph(brew) : (field(brew, key, '') as string),
  ]);
}

/**
 * The usage of what `uuidsOf` names of each stored brew, as
 * `buildEquipmentUsage` counts it; a brew counts for each uuid it has.
 */
function buildUsage(
  storedBrews: readonly unknown[],
  uuidsOf: (brew: Record<string, unknown>) => Iterable<string>,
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
    for (const uuid of uuidsOf(brew)) {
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
      sum.grindWeight += numberField(brew, 'grind_weight');
      const beverage = numberField(brew, 'brew_beverage_quantity');
      sum.quantity +=
        beverage > 0 ? beverage : numberField(brew, 'brew_quantity');
      const beans = hasBeanParts(brew)
        ? beanUuidsOfBrew(brew)
        : [field(brew, 'bean', '')];
      for (const bean of beans) {
        // A brew without a bean adds none.
        if (bean) {
          sum.beans.add(bean);
        }
      }
    }
  }
  return usage;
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
  const isBean = key === 'bean';
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    if (isBean && hasBeanParts(brew)) {
      for (const bean of beanUuidsOfBrew(brew)) {
        addTo(byRef, bean, brew);
      }
    } else {
      const ref = Object.hasOwn(brew, key) ? brew[key] : '';
      addTo(byRef, ref, brew);
    }
  }
  return byRef;
}

/**
 * Brew count, weights, beans and last brew of every grinder, preparation
 * method, water and shared accessory for their cards, and the brews of each
 * bean and of the equipment, from the stored brews without building brew
 * instances. Recomputed once after each change of the brews, when it is read
 * next.
 */
@Service()
export class BrewUsageStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly hub = inject(StoreHub);
  private readonly injector = inject(Injector);
  private readonly version = collectionVersion(this.brews);

  public readonly byMill = this.usageBy('mill');
  public readonly byPreparation = this.usageBy('method_of_preparation');
  public readonly byWater = this.usageBy('water');
  public readonly byVessel = this.usageBy('vessel');
  /** The brews brewed against each reference curve of the library. */
  public readonly byGraph = this.usageBy('graph');
  /**
   * The brews made with each shared accessory: those that name it and those
   * made with a tool it stands for, each once.
   */
  public readonly byAccessory = this.settledUsage(() => {
    // Created late: most screens that count brews ask for no accessory.
    const replaced = this.injector.get(AccessoryStore).replaced();
    return buildUsage(this.brews.getRawEntries(), (brew) =>
      accessoriesOfBrew(brew, replaced),
    );
  });

  private readonly brewsByRef: Record<
    BrewRefKey,
    Signal<ReadonlyMap<unknown, readonly unknown[]>>
  > = {
    bean: this.brewsBy('bean'),
    mill: this.brewsBy('mill'),
    method_of_preparation: this.brewsBy('method_of_preparation'),
    water: this.brewsBy('water'),
    vessel: this.brewsBy('vessel'),
  };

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

  /** The stored brews of one bean, grinder, method or water, as stored. */
  public storedBrewsOf(key: BrewRefKey, uuid: string): readonly unknown[] {
    return this.brewsByRef[key]().get(uuid) ?? [];
  }

  /** One brew, as stored. */
  public storedBrew(uuid: string): unknown {
    // Read, so that whoever asks in a signal asks again once the brews have changed.
    this.version();
    return this.brews.getByUUID(uuid) as unknown;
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

  private usageBy(key: UsageKey): Signal<ReadonlyMap<string, EquipmentUsage>> {
    return this.settledUsage(() =>
      buildEquipmentUsage(this.brews.getRawEntries(), key),
    );
  }

  private settledUsage(
    read: () => ReadonlyMap<string, EquipmentUsage>,
  ): Signal<ReadonlyMap<string, EquipmentUsage>> {
    return readSettled(
      this.hub,
      this.brews,
      this.version,
      read,
      new Map<string, EquipmentUsage>(),
    );
  }
}
