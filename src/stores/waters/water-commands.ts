import { inject, Service } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { StorageClass } from '../../classes/storageClass';
import { IWater } from '../../interfaces/water/iWater';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UILog } from '../../services/uiLog';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { Deletion } from '../delete-commands';
import { WaterStore } from './water.store';

/**
 * The writes of the water area. Each resolves whether it was saved; when
 * not, the stored water is as it was. Asking, toasts and tracking stay with
 * the caller.
 */
@Service()
export class WaterCommands {
  private readonly waters = inject(WaterStore);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiLog = inject(UILog);

  /** The storage gives the new water its uuid and time. */
  public async add(water: IWater): Promise<boolean> {
    return (await this.waters.add(water)) !== undefined;
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(water: IWater): Promise<boolean> {
    const fields: Partial<IWater> = JSON.parse(JSON.stringify(water)) as IWater;
    delete fields.config;
    return this.waters.update(water.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.waters.update(uuid, (water) => {
      water.finished = true;
    });
  }

  /**
   * Takes the water out of all brews with one save, then deletes it; the
   * brews stay. Never rejects; after `reported` a collection has told the
   * user. The brews keep the water when they could not be saved; only when
   * the water could not be deleted after them, it is left without brews and
   * can be deleted again.
   */
  public async delete(uuid: string): Promise<Deletion> {
    const shown = StorageClass.getMessagesShown();
    if (await this.remove(uuid)) {
      return 'deleted';
    }
    return StorageClass.getMessagesShown() === shown ? 'failed' : 'reported';
  }

  private async remove(uuid: string): Promise<boolean> {
    try {
      // An empty list removes nothing but tells whether the waters take
      // writes, before the brews are changed.
      if (!(await this.uiWaterStorage.removeManyByUUID([]))) {
        return false;
      }
      // Copies: the brews of the storage stay as they are when the save
      // fails.
      const brews = this.uiBrewStorage
        .getAllEntries()
        .filter((brew) => brew.water === uuid)
        .map((brew) => {
          const changed = new Brew();
          changed.initializeByObject(brew);
          changed.water = '';
          return changed;
        });
      return (
        (await this.uiBrewStorage.updateMany(brews)) &&
        (await this.waters.remove(uuid))
      );
    } catch (ex) {
      this.uiLog.error('Water - Delete - Unsuccessfully', ex);
      return false;
    }
  }
}
