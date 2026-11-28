import { inject, Service } from '@angular/core';

import { Bean } from '../../classes/bean/bean';
import { StorageClass } from '../../classes/storageClass';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UILog } from '../../services/uiLog';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { Deletion } from '../delete-commands';
import { roastedOn } from './roasting-machine-rules';
import { RoastingMachineStore } from './roasting-machine.store';

/**
 * The writes of the roasting machine area. Add, edit and archive resolve
 * whether it was saved; when not, the stored machine is as it was. Asking,
 * toasts and tracking stay with the caller.
 */
@Service()
export class RoastingMachineCommands {
  private readonly machines = inject(RoastingMachineStore);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiLog = inject(UILog);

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

  /**
   * Takes the machine out of the beans roasted on it with one save, then
   * deletes it; the beans stay. Nothing changes when the machines take no
   * writes or the beans could not be saved. Only when the machine could not
   * be deleted after them, it is left without beans and can be deleted again.
   * After `reported` a collection has told the user.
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
      // An empty list removes nothing but tells whether the machines take
      // writes, before the beans are changed.
      if (!(await this.uiRoastingMachineStorage.removeManyByUUID([]))) {
        return false;
      }
      // Copies: the beans of the storage stay as they are when the save
      // fails.
      const beans = roastedOn(this.uiBeanStorage.getAllEntries(), uuid).map(
        (bean) => {
          const changed = new Bean();
          changed.initializeByObject(bean);
          changed.bean_roast_information.roaster_machine = '';
          return changed;
        },
      );
      return (
        (await this.uiBeanStorage.updateMany(beans)) &&
        (await this.uiRoastingMachineStorage.removeManyByUUID([uuid]))
      );
    } catch (ex) {
      this.uiLog.error('Roasting machine - Delete - Unsuccessfully', ex);
      return false;
    }
  }
}
