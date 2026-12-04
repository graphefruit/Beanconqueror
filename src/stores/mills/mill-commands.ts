import { inject, Service } from '@angular/core';

import { IMill } from '../../interfaces/mill/iMill';
import { MillStore } from './mill.store';

/**
 * The writes of the grinder area. Each resolves whether it was saved; when
 * not, the stored grinder is as it was. Asking, toasts and tracking stay
 * with the caller. Deleting goes through `DeleteCommands`, as it takes the
 * brews along.
 */
@Service()
export class MillCommands {
  private readonly mills = inject(MillStore);

  /** The storage gives the new grinder its uuid and time. */
  public async add(mill: IMill): Promise<boolean> {
    return (await this.mills.add(mill)) !== undefined;
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(mill: IMill): Promise<boolean> {
    const fields: Partial<IMill> = JSON.parse(JSON.stringify(mill)) as IMill;
    delete fields.config;
    return this.mills.update(mill.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, true);
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, false);
  }

  private setFinished(uuid: string, finished: boolean): Promise<boolean> {
    return this.mills.update(uuid, (mill) => {
      mill.finished = finished;
    });
  }
}
