import { inject, Service } from '@angular/core';

import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { finishedAs } from '../core/collection-store';
import { RoastingMachineStore } from './roasting-machine.store';

/**
 * The writes of the roasting machine area; deleting is DeleteCommands'.
 * Edit and archiving resolve whether it was saved; when not, the stored
 * machine is as it was. Asking, toasts and tracking stay with the caller.
 */
@Service()
export class RoastingMachineCommands {
  private readonly machines = inject(RoastingMachineStore);

  /**
   * The storage gives the new machine its uuid and time; resolves with the
   * uuid, undefined when it was not saved.
   */
  public add(machine: IRoastingMachine): Promise<string | undefined> {
    return this.machines.add(machine);
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(machine: IRoastingMachine): Promise<boolean> {
    const fields: Partial<IRoastingMachine> = JSON.parse(
      JSON.stringify(machine),
    ) as IRoastingMachine;
    delete fields.config;
    return this.machines.update(machine.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.machines.update(uuid, finishedAs(true));
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.machines.update(uuid, finishedAs(false));
  }
}
