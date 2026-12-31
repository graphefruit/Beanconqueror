import { inject, Service } from '@angular/core';

import { IAccessory } from '../../interfaces/accessory/iAccessory';
import { finishedAs, withFields } from '../core/collection-store';
import { withPhotosFirst } from '../photo-rules';
import { AccessoryStore } from './accessory.store';

/**
 * The writes of the shared accessories; deleting is DeleteCommands'. Each
 * resolves whether it was saved; when not, the stored accessory is as it
 * was. Asking and toasts stay with the caller.
 */
@Service()
export class AccessoryCommands {
  private readonly accessories = inject(AccessoryStore);

  /**
   * The storage gives the new accessory its uuid and time. Resolves the uuid,
   * or undefined when it was not saved.
   */
  public add(accessory: IAccessory): Promise<string | undefined> {
    return this.accessories.add(accessory);
  }

  /** Writes the fields the form changed. */
  public edit(uuid: string, fields: Partial<IAccessory>): Promise<boolean> {
    return this.accessories.update(uuid, withFields(fields));
  }

  /** Puts the photos `paths` first, the first as the cover photo. */
  public addPhotos(uuid: string, paths: readonly string[]): Promise<boolean> {
    return this.accessories.update(uuid, withPhotosFirst(paths));
  }

  public archive(uuid: string): Promise<boolean> {
    return this.accessories.update(uuid, finishedAs(true));
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.accessories.update(uuid, finishedAs(false));
  }
}
