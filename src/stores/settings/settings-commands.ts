import { inject, Service } from '@angular/core';

import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { mergedFilter } from '../mills/merge-rules';
import { ConnectedDevice, recordConnected } from './known-device-rules';
import {
  applyPatch,
  repairImportedSettings,
  resetFilters,
  SettingsPatch,
} from './settings-rules';
import { SettingsStore } from './settings.store';

/**
 * A patch, or how to build it from the settings as they are once the writes
 * before have ended: a patch that replaces a whole list (the known devices,
 * the scale setups) then keeps what a write still being saved put in it.
 */
export type SettingsChange =
  SettingsPatch | ((current: DeepReadonly<ISettings>) => SettingsPatch);

/**
 * The writes of the settings page. Each resolves whether it was saved; when
 * not, the settings are as they were. Asking, messages and the services a
 * setting switches stay with the caller.
 */
@Service()
export class SettingsCommands {
  private readonly settings = inject(SettingsStore);

  /** Stores the fields of `change` and what follows from them (`applyPatch`). */
  public change(change: SettingsChange): Promise<boolean> {
    return this.settings.update((draft) =>
      applyPatch(draft, typeof change === 'function' ? change(draft) : change),
    );
  }

  /** A device the user connected: `patch` holds it as the one in use, and it is noted in the known devices. */
  public connected(
    patch: SettingsPatch,
    device: ConnectedDevice,
    nowSec: number,
  ): Promise<boolean> {
    return this.settings.update((draft) => {
      applyPatch(draft, patch);
      recordConnected(draft, device, nowSec);
    });
  }

  /**
   * Empties the brew and bean filters, which may name an entry that was just
   * archived or deleted.
   */
  public resetFilters(): Promise<boolean> {
    return this.settings.update((draft) => {
      resetFilters(draft);
    });
  }

  /** The brew filters name `target` instead of the grinders merged into it. */
  public mergeMillFilters(
    sources: ReadonlySet<string>,
    target: string,
  ): Promise<boolean> {
    return this.settings.update((draft) => {
      for (const filter of [
        draft.brew_filter.OPEN,
        draft.brew_filter.ARCHIVED,
      ]) {
        filter.mill = mergedFilter(filter.mill ?? [], sources, target);
      }
    });
  }

  /**
   * The brew filters no longer name the water `uuid`, which was archived or
   * deleted; the other filters stay as they are.
   */
  public forgetWater(uuid: string): Promise<boolean> {
    return this.forgetInBrewFilters('water', uuid);
  }

  /** The same for a shared accessory, which the filters name among the tools. */
  public forgetAccessory(uuid: string): Promise<boolean> {
    return this.forgetInBrewFilters('method_of_preparation_tools', uuid);
  }

  /** After an import, see `repairImportedSettings`. */
  public repairAfterImport(): Promise<boolean> {
    return this.settings.update(repairImportedSettings);
  }

  private forgetInBrewFilters(
    field: 'water' | 'method_of_preparation_tools',
    uuid: string,
  ): Promise<boolean> {
    return this.settings.update((draft) => {
      for (const filter of [
        draft.brew_filter.OPEN,
        draft.brew_filter.ARCHIVED,
      ]) {
        filter[field] = (filter[field] ?? []).filter((one) => one !== uuid);
      }
    });
  }
}
