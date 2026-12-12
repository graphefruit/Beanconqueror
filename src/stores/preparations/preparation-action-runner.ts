import { inject, Service, signal } from '@angular/core';

import { storedOrReported } from '../../classes/storedOrReported';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIToast } from '../../services/uiToast';
import { DeepReadonly } from '../core/read-only';
import { DeleteCommands } from '../delete-commands';
import {
  DeleteChoice,
  deleteWithUndo,
  DeleteWithUndoUi,
  UndoableDeletion,
} from '../delete-flow';
import { BackupCommands } from '../settings/backup-commands';
import { SettingsCommands } from '../settings/settings-commands';
import { PreparationCommands } from './preparation-commands';

/** A method as its actions name it. */
export interface PreparationRef {
  readonly uuid: string;
  readonly name: string;
}

const SPINNER = 'PLEASE_WAIT_DO_NOT_CLOSE_APP';

type Tool = DeepReadonly<IPreparationTool>;

/**
 * Archiving, bringing back and deleting a method from its card, menu or
 * detail, and an accessory from its page, each with Undo. Every deletion is
 * backed up first, also of one without brews. Opens no screen: the sheet
 * before deleting one with brews is asked through `ask`, which the page
 * passes.
 */
@Service()
export class PreparationActionRunner {
  private readonly commands = inject(PreparationCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly backup = inject(BackupCommands);
  private readonly settings = inject(SettingsCommands);
  private readonly toast = inject(UIToast);
  private readonly alert = inject(UIAlert);
  private readonly analytics = inject(UIAnalytics);

  private readonly hiddenUuids = signal<ReadonlySet<string>>(new Set());
  /** Methods and accessories out of the lists while Undo of their deletion is offered. */
  public readonly hidden = this.hiddenUuids.asReadonly();

  private readonly undoUi: DeleteWithUndoUi = {
    showMessage: (...message) => this.alert.showMessage(...message),
    withLoadingSpinner: (...run) => this.alert.withLoadingSpinner(...run),
    announceUndone: () => this.toast.announceUndone(),
  };

  /**
   * Archives the method; resolves whether it was stored. Undo follows
   * without waiting for it, so the page can move the focus.
   */
  public async archive(preparation: PreparationRef): Promise<boolean> {
    this.track(PREPARATION_TRACKING.ACTIONS.ARCHIVE);
    if (!(await this.write(() => this.commands.archive(preparation.uuid)))) {
      return false;
    }
    // The brew filters may name the method, which the lists no longer offer.
    await this.settings.resetFilters();
    void this.undoable('PREPARATION_ARCHIVED_UNDO', preparation, () =>
      this.commands.unarchive(preparation.uuid),
    );
    return true;
  }

  /** Brings an archived method back; Undo archives it again. */
  public async unarchive(preparation: PreparationRef): Promise<boolean> {
    if (!(await this.write(() => this.commands.unarchive(preparation.uuid)))) {
      return false;
    }
    void this.undoable('PREPARATION_UNARCHIVED_UNDO', preparation, () =>
      this.commands.archive(preparation.uuid),
    );
    return true;
  }

  /**
   * Deletes the method once Undo is gone, after a backup of all data. With
   * brews it first asks `ask` (`deleteWithUndo`), which may archive instead.
   * `hidden` is called once the method has left the lists.
   */
  public async delete(
    preparation: PreparationRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    const { uuid, name } = preparation;
    const brews = this.deletes.brewCount('preparation', uuid);
    // `deleteWithUndo` backs up only before taking brews along.
    if (brews === 0 && !(await this.backedUp())) {
      return 'failed';
    }
    return deleteWithUndo(this.undoUi, {
      dependents: brews,
      dependentsNow: () => this.deletes.brewCount('preparation', uuid),
      ask: () => ask(brews),
      archiveInstead: async () => {
        await this.archive(preparation);
      },
      backup: () => this.backup.backupBeforeChange(),
      hide: (hide) => {
        this.setHidden(uuid, hide);
        if (hide) {
          hidden();
        }
      },
      offerUndo: () =>
        this.toast.showUndoToast('PREPARATION_DELETED_UNDO', { name }),
      run: () => this.deletes.deletePreparation(uuid),
      track: () => this.track(PREPARATION_TRACKING.ACTIONS.DELETE),
      afterDeleted: async () => {
        await this.settings.resetFilters();
      },
      spinner: SPINNER,
    });
  }

  /** Archives an accessory of the method or brings it back, with Undo. */
  public async archiveTool(
    preparation: string,
    tool: Tool,
    archived: boolean,
  ): Promise<boolean> {
    const save = (to: boolean) => () =>
      this.commands.saveTool(preparation, {
        ...(structuredClone(tool) as IPreparationTool),
        archived: to,
      });
    if (!(await this.write(save(archived)))) {
      return false;
    }
    void this.undoable(
      archived
        ? 'PREPARATION_TOOL_ARCHIVED_UNDO'
        : 'PREPARATION_TOOL_UNARCHIVED_UNDO',
      { uuid: tool.config.uuid, name: tool.name },
      save(!archived),
    );
    return true;
  }

  /**
   * Takes an accessory out of the method and its brews once Undo is gone,
   * after a backup of all data. With brews (`brews` counts them as they are
   * then) it first asks `ask`, which may archive it instead.
   */
  public async deleteTool(
    preparation: string,
    tool: Tool,
    brews: () => number,
    ask: (brews: number) => Promise<DeleteChoice>,
  ): Promise<UndoableDeletion> {
    const uuid = tool.config.uuid;
    const count = brews();
    if (count === 0 && !(await this.backedUp())) {
      return 'failed';
    }
    return deleteWithUndo(this.undoUi, {
      dependents: count,
      dependentsNow: brews,
      ask: () => ask(count),
      archiveInstead: async () => {
        await this.archiveTool(preparation, tool, true);
      },
      backup: () => this.backup.backupBeforeChange(),
      hide: (hide) => this.setHidden(uuid, hide),
      offerUndo: () =>
        this.toast.showUndoToast('PREPARATION_TOOL_DELETED_UNDO', {
          name: tool.name,
        }),
      // A failure has been told once here, so the flow adds none.
      run: async () =>
        (await this.write(() => this.commands.deleteTool(preparation, uuid)))
          ? 'deleted'
          : 'reported',
      track: () => this.track(PREPARATION_TRACKING.ACTIONS.TOOL_DELETED),
      // The brew filters may name the accessory.
      afterDeleted: async () => {
        await this.settings.resetFilters();
      },
      spinner: SPINNER,
    });
  }

  private async backedUp(): Promise<boolean> {
    const done = await this.alert.withLoadingSpinner(
      () => this.backup.backupBeforeChange(),
      SPINNER,
    );
    if (!done) {
      await this.alert.showMessage(
        'DELETE_BACKUP_FAILED',
        'CARE',
        undefined,
        true,
      );
    }
    return done;
  }

  private async undoable(
    message: string,
    preparation: PreparationRef,
    revert: () => Promise<boolean>,
  ): Promise<void> {
    const chosen = await this.toast.showUndoToast(message, {
      name: preparation.name,
    });
    if (chosen && (await this.write(revert))) {
      this.toast.announceUndone();
    }
  }

  private write(change: () => Promise<boolean>): Promise<boolean> {
    return storedOrReported(this.alert, change);
  }

  private track(action: string): void {
    this.analytics.trackEvent(PREPARATION_TRACKING.TITLE, action);
  }

  private setHidden(uuid: string, hidden: boolean): void {
    const next = new Set(this.hiddenUuids());
    if (hidden) {
      next.add(uuid);
    } else {
      next.delete(uuid);
    }
    this.hiddenUuids.set(next);
  }
}
