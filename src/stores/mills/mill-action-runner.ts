import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import MILL_TRACKING from '../../data/tracking/millTracking';
import { UIAnalytics } from '../../services/uiAnalytics';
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
  private readonly commands = inject(MillCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly analytics = inject(UIAnalytics);
  private readonly translate = inject(TranslateService);

  protected readonly undoTexts = {
    archived: 'MILL_ARCHIVED_UNDO',
    unarchived: 'MILL_UNARCHIVED_UNDO',
    deleted: 'MILL_DELETED_UNDO',
  };

  protected archiveEntry(uuid: string): Promise<boolean> {
    return this.commands.archive(uuid);
  }

  protected unarchiveEntry(uuid: string): Promise<boolean> {
    return this.commands.unarchive(uuid);
  }

  protected trackArchive(): void {
    this.analytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.ARCHIVE,
    );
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
      track: () =>
        this.analytics.trackEvent(
          MILL_TRACKING.TITLE,
          MILL_TRACKING.ACTIONS.DELETE,
        ),
      hidden,
    });
  }

  /**
   * Backs up all data, then merges `picks` into `target` and lets the brew
   * filters name the target. Resolves `backup` when the backup failed: then
   * nothing is written.
   */
  public async merge(
    target: string,
    picks: readonly MergePick[],
    baseName: string,
  ): Promise<MergeResult> {
    if (!(await this.backup.backupBeforeChange())) {
      return 'backup';
    }
    const merged = await this.commands.merge(target, picks, baseName);
    if (merged === 'unchanged') {
      return 'failed';
    }
    // The brews are with the target now, also when the picks stay current.
    await this.settings.mergeMillFilters(
      new Set(picks.map((pick) => pick.uuid)),
      target,
    );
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
