import { inject, Service } from '@angular/core';

import { errorSummary } from '../../classes/log/logSummary';
import { UILog } from '../../services/uiLog';
import { BrewUsageStore } from '../brews/brew-usage.store';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { VesselCommands } from './vessel-commands';

/**
 * How merging ended. On `backup` nothing was changed; on `failed` no brew
 * was lost, but they may point at the kept vessel already: merging again
 * finishes it.
 */
export type VesselMergeResult = 'merged' | 'backup' | 'failed';

/**
 * Archiving, restoring and deleting a vessel from its card, menu or detail,
 * each with Undo (`EquipmentActionRunner`), and merging vessels after a
 * backup. Deleting leaves the brews of the vessel without one. Vessels are
 * not tracked.
 */
@Service()
export class VesselActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(VesselCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly usage = inject(BrewUsageStore);
  private readonly uiLog = inject(UILog);

  protected readonly tracking = undefined;
  protected readonly undoTexts = {
    archived: 'VESSEL.ARCHIVED_UNDO',
    unarchived: 'VESSEL.UNARCHIVED_UNDO',
    deleted: 'VESSEL.DELETED_UNDO',
  };

  /** No filter names a vessel. */
  protected forget(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Deletes the vessel once Undo is gone. Without brews it asks the plain
   * question first; with brews only after `ask` and a backup of all data.
   * `hidden` is called once the vessel has left the lists, while Undo is
   * offered.
   */
  public delete(
    vessel: EquipmentRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(vessel, {
      brews: () => this.usage.byVessel().get(vessel.uuid)?.brews ?? 0,
      ask,
      run: () => this.deletes.deleteVessel(vessel.uuid),
      hidden,
    });
  }

  /**
   * Backs up all data, then points the brews of `sources` at `target` and
   * archives the sources. Resolves `backup` when the backup failed: then
   * nothing is written. A write that throws is logged and resolves `failed`.
   */
  public async merge(
    target: string,
    sources: readonly string[],
  ): Promise<VesselMergeResult> {
    if (!(await this.backup.backupBeforeChange())) {
      return 'backup';
    }
    try {
      return (await this.commands.merge(target, sources)) === 'merged'
        ? 'merged'
        : 'failed';
    } catch (error) {
      this.uiLog.error(`Merging vessels failed: ${errorSummary(error)}`);
      return 'failed';
    }
  }
}
