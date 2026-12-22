import { inject, Service } from '@angular/core';

import { IWater } from '../../interfaces/water/iWater';
import { finishedAs } from '../core/collection-store';
import { withNewCover } from '../photo-rules';
import { WaterStore } from './water.store';

/**
 * The writes of the water area; deleting is DeleteCommands'. Each resolves
 * whether it was saved; when not, the stored water is as it was. Asking,
 * toasts and tracking stay with the caller.
 */
@Service()
export class WaterCommands {
  private readonly waters = inject(WaterStore);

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

  /** Puts the photos `paths` first, the first as the cover photo. */
  public addPhotos(uuid: string, paths: readonly string[]): Promise<boolean> {
    return this.waters.update(uuid, (stored) => {
      stored.attachments = withNewCover(stored.attachments ?? [], paths);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.waters.update(uuid, finishedAs(true));
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.waters.update(uuid, finishedAs(false));
  }
}
