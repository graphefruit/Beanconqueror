import { inject, Service } from '@angular/core';

import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { PreparationStore } from './preparation.store';

/**
 * The writes of the preparation area. Each resolves whether it was saved;
 * when not, the stored method is as it was. Asking, toasts and tracking stay
 * with the caller. Deleting goes through `DeleteCommands`, as it takes the
 * brews along.
 */
@Service()
export class PreparationCommands {
  private readonly preparations = inject(PreparationStore);

  /**
   * The storage gives the new method its uuid and time. Resolves the uuid,
   * or undefined when it was not saved: adding a machine goes on with
   * connecting it.
   */
  public add(preparation: IPreparation): Promise<string | undefined> {
    return this.preparations.add(preparation);
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(preparation: IPreparation): Promise<boolean> {
    const fields: Partial<IPreparation> = JSON.parse(
      JSON.stringify(preparation),
    ) as IPreparation;
    delete fields.config;
    return this.preparations.update(preparation.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.preparations.update(uuid, (preparation) => {
      preparation.finished = true;
    });
  }
}
