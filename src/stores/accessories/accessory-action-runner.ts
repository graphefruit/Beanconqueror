import { inject, Service } from '@angular/core';

import { BrewUsageStore } from '../brews/brew-usage.store';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { AccessoryBrews } from './accessory-action-rules';
import { AccessoryCommands } from './accessory-commands';

/**
 * Archiving, restoring and deleting a shared accessory from its card, menu
 * or detail, each with Undo (`EquipmentActionRunner`). Deleting keeps the
 * brews made with it, without it. Shared accessories are not tracked.
 */
@Service()
export class AccessoryActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(AccessoryCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly usage = inject(BrewUsageStore);

  protected readonly tracking = undefined;
  protected readonly undoTexts = {
    archived: 'ACCESSORY.ARCHIVED_UNDO',
    unarchived: 'ACCESSORY.UNARCHIVED_UNDO',
    deleted: 'ACCESSORY.DELETED_UNDO',
  };

  /** Only the brew filters name an accessory; the others stay. */
  protected forget(uuid: string): Promise<boolean> {
    return this.settings.forgetAccessory(uuid);
  }

  /**
   * Deletes the accessory once Undo is gone, always after a backup of all
   * data. With brews `ask` explains the count of the card, also when all of
   * them keep it as the tool of their method; without any the plain question
   * is asked. `hidden` is called once the accessory has left the lists, while
   * Undo is offered.
   */
  public delete(
    accessory: EquipmentRef,
    ask: (brews: AccessoryBrews) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    const named = () => this.deletes.accessoryBrewCount(accessory.uuid);
    const onCard = this.usage.byAccessory().get(accessory.uuid)?.brews ?? 0;
    const taken = Math.max(onCard - named(), 0);
    return this.remove(accessory, {
      brews: named,
      ask: (brews) => ask({ named: brews, taken }),
      asksAlways: taken > 0,
      backupAlways: true,
      run: () => this.deletes.deleteAccessory(accessory.uuid),
      hidden,
    });
  }
}
