import { inject, Service } from '@angular/core';

import ROASTING_MACHINE_TRACKING from '../../data/tracking/roastingMachineTracking';
import { DeleteCommands } from '../delete-commands';
import { UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { RoastingMachineCommands } from './roasting-machine-commands';

/**
 * Archiving, taking out of the archive and deleting a roasting machine from
 * its card, menu or detail, each with Undo (`EquipmentActionRunner`).
 * Deleting asks nothing, but backs up all data first: the roasted beans keep
 * their roast without the machine.
 */
@Service()
export class RoastingMachineActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(RoastingMachineCommands);
  private readonly deletes = inject(DeleteCommands);

  protected readonly tracking = ROASTING_MACHINE_TRACKING;
  protected readonly undoTexts = {
    archived: 'ROASTING_MACHINE_ARCHIVED_UNDO',
    unarchived: 'ROASTING_MACHINE_UNARCHIVED_UNDO',
    deleted: 'ROASTING_MACHINE_DELETED_UNDO',
  };

  /** No filter names a roasting machine. */
  protected forget(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Deletes the machine once Undo is gone. `roasts` follows the name in the
   * message with Undo: how many roasts stay without the machine, '' for
   * none. `hidden` is called once the machine has left the lists.
   */
  public delete(
    machine: EquipmentRef,
    roasts: string,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(machine, {
      brews: () => 0,
      ask: () => Promise.resolve(undefined),
      run: () => this.deletes.deleteRoastingMachine(machine.uuid),
      hidden,
      backupAlways: true,
      unasked: true,
      undoParams: { roasts },
    });
  }
}
