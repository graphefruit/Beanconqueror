import { computed, inject, Service, Signal } from '@angular/core';

import { Accessory } from '../../classes/accessory/accessory';
import { IAccessory } from '../../interfaces/accessory/iAccessory';
import { UIAccessoryStorage } from '../../services/uiAccessoryStorage';
import { UILog } from '../../services/uiLog';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, jsonCopy, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';
import { SettingsStore } from '../settings/settings.store';
import { replacedTools } from './accessory-rules';

/**
 * The accessories shared by all preparations, as read-only plain data.
 * Created with its first use, not at app start.
 */
@Service()
export class AccessoryStore extends CollectionStore<IAccessory> {
  private readonly settings = inject(SettingsStore).settings;

  /** Whether the section of the shared accessories is switched on. */
  public readonly shares = computed(
    () => this.settings().show_accessory_section === true,
  );

  /**
   * The shared accessory standing for a tool of a method, by the uuid of the
   * tool: the only source for names, usage, filters and choices. Empty while
   * the section is off, so every tool is then what it was before.
   */
  public readonly replaced: Signal<
    ReadonlyMap<string, DeepReadonly<IAccessory>>
  > = computed(() => replacedTools(this.shares() ? this.entries() : []));

  public constructor() {
    super(
      inject(UIAccessoryStorage),
      ingestAccessory,
      inject(UILog),
      toStoredAccessory,
      inject(StoreHub),
    );
  }
}

/** Fills in what an older entry does not have; the result is plain data. */
function ingestAccessory(json: string): IAccessory {
  return toPlainData<IAccessory>(
    toStoredAccessory(JSON.parse(json) as IAccessory),
  );
}

/** A deep copy of a store entry as an `Accessory`, the form it is saved in. */
function toStoredAccessory(entry: DeepReadonly<IAccessory>): Accessory {
  const accessory = new Accessory();
  accessory.initializeByObject(jsonCopy(entry) as IAccessory);
  return accessory;
}
