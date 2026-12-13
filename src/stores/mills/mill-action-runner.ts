import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { errorSummary } from '../../classes/log/logSummary';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { UILog } from '../../services/uiLog';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { MergePick, MillCommands } from './mill-commands';

/** A grinder as the actions name it. */
export type MillRef = EquipmentRef;

/**
 * How merging ended. On `backup` nothing was changed; on `failed` no brew
 * was lost, but they may be with the main grinder already: merging again
 * finishes it.
 */
export type MergeResult = 'merged' | 'backup' | 'failed';

/**
 * Archiving, restoring and deleting a grinder from its card, each with Undo
 * (`EquipmentActionRunner`), and merging grinders and splitting burrs off,
 * each after a backup.
 */
@Service()
export class MillActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(MillCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly translate = inject(TranslateService);
  private readonly uiLog = inject(UILog);

  protected readonly tracking = MILL_TRACKING;
  protected readonly undoTexts = {
    archived: 'MILL_ARCHIVED_UNDO',
    unarchived: 'MILL_UNARCHIVED_UNDO',
    deleted: 'MILL_DELETED_UNDO',
  };

  /** All brew and bean filters are emptied, as for a grinder always. */
  protected forget(): Promise<boolean> {
    return this.settings.resetFilters();
  }

  /**
   * Deletes the grinder once Undo is gone; with brews only after `ask` and a
   * backup of all data. `hidden` is called once the grinder has left the
   * lists, while Undo is offered.
   */
  public delete(
    mill: MillRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(mill, {
      brews: () => this.deletes.brewCount('mill', mill.uuid),
      ask,
      run: () => this.deletes.deleteMill(mill.uuid),
      hidden,
    });
  }

  /**
   * Backs up all data, then merges `picks` into `target` and lets the brew
   * filters name the target. Resolves `backup` when the backup failed: then
   * nothing is written. A write that throws is logged and resolves `failed`.
   */
  public async merge(
    target: string,
    picks: readonly MergePick[],
    baseName: string,
  ): Promise<MergeResult> {
    if (!(await this.backup.backupBeforeChange())) {
      return 'backup';
    }
    let merged: 'merged' | 'moved' | 'unchanged';
    try {
      merged = await this.commands.merge(target, picks, baseName);
    } catch (error) {
      this.uiLog.error(`Merging grinders failed: ${errorSummary(error)}`);
      return 'failed';
    }
    if (merged === 'unchanged') {
      return 'failed';
    }
    // The brews are with the target now, also when the picks stay current.
    // Stale filters only narrow a list, so they do not undo a done merge.
    try {
      await this.settings.mergeMillFilters(
        new Set(picks.map((pick) => pick.uuid)),
        target,
      );
    } catch (error) {
      this.uiLog.error(
        `Moving the grinder filters failed: ${errorSummary(error)}`,
      );
    }
    return merged === 'merged' ? 'merged' : 'failed';
  }

  /**
   * Backs up all data, then splits burrs `burrUuid` off grinder `target`.
   * Says where the brews went, or why nothing changed.
   */
  public async split(target: string, burrUuid: string): Promise<boolean> {
    const name = await this.alert.withLoadingSpinner(async () => {
      if (!(await this.backup.backupBeforeChange())) {
        return null;
      }
      return (await this.commands.split(target, burrUuid)) ?? '';
    }, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
    if (name === null) {
      await this.alert.showMessage(
        'MILL_SPLIT_BACKUP_FAILED',
        'CARE',
        undefined,
        true,
      );
      return false;
    }
    if (name === '') {
      await this.alert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
      return false;
    }
    void this.toast.showInfoToast(
      this.translate.instant('MILL_SPLIT_DONE', { name }) as string,
      false,
    );
    return true;
  }
}
