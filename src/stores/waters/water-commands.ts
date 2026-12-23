import { inject, Service } from '@angular/core';

import { IWater } from '../../interfaces/water/iWater';
import { finishedAs } from '../core/collection-store';
import { jsonCopy } from '../core/read-only';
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
   * Writes the fields the form changed onto the water as it is stored now, so
   * a change made elsewhere since the form opened stays. The change info
   * stays the stored one and is counted up by the storage.
   */
  public edit(uuid: string, fields: Partial<IWater>): Promise<boolean> {
    const changed = jsonCopy(fields);
    delete changed.config;
    return this.waters.update(uuid, (stored) => {
      Object.assign(stored, changed);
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
