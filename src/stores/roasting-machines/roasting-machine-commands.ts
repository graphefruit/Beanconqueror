import { inject, Service } from '@angular/core';

import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { RoastingMachineStore } from './roasting-machine.store';

/**
 * The writes of the roasting machine area; deleting is DeleteCommands'.
 * Add, edit and archive resolve whether it was saved; when not, the stored
 * machine is as it was. Asking, toasts and tracking stay with the caller.
 */
@Service()
export class RoastingMachineCommands {
  private readonly machines = inject(RoastingMachineStore);

  /** The storage gives the new machine its uuid and time. */
  public async add(machine: IRoastingMachine): Promise<boolean> {
    return (await this.machines.add(machine)) !== undefined;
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
    return this.machines.update(uuid, (machine) => {
      machine.finished = true;
    });
  }
}
