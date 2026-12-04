import { inject, Service, signal } from '@angular/core';

import { storedOrReported } from '../../classes/storedOrReported';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIToast } from '../../services/uiToast';
import { DeleteCommands } from '../delete-commands';
import { deleteWithUndo, UndoableDeletion } from '../delete-flow';
import { BackupCommands } from '../settings/backup-commands';
import { SettingsCommands } from '../settings/settings-commands';
import { MillCommands } from './mill-commands';

/** A grinder as the actions name it. */
export interface MillRef {
  readonly uuid: string;
  readonly name: string;
}

/** The answer of the sheet "Used in N brews"; undefined when closed. */
export type MillDeleteChoice = 'archive' | 'delete' | undefined;

/**
 * Archiving, restoring and deleting a grinder from its card, each with Undo
 * (A11, K10 §1). Opens no screen: the sheet before deleting a grinder with
 * brews is asked through `ask`, which the page passes.
 */
@Service()
export class MillActionRunner {
  private readonly commands = inject(MillCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly backup = inject(BackupCommands);
  private readonly settings = inject(SettingsCommands);
  private readonly toast = inject(UIToast);
  private readonly alert = inject(UIAlert);
  private readonly analytics = inject(UIAnalytics);

  private readonly hiding = signal<ReadonlySet<string>>(new Set());
  /** Grinders hidden while Undo of their deletion is offered. */
  public readonly hidden = this.hiding.asReadonly();

  /**
   * Archives the grinder; resolves whether it was stored. Undo is offered
   * afterwards, without waiting for it, so the page can move the focus.
   */
  public async archive(mill: MillRef): Promise<boolean> {
    this.analytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.ARCHIVE,
    );
    if (!(await this.stored(() => this.commands.archive(mill.uuid)))) {
      return false;
    }
    // The filters may name the grinder, which the lists no longer offer.
    await this.settings.resetFilters();
    void this.offerUndo('MILL_ARCHIVED_UNDO', mill, () =>
      this.commands.unarchive(mill.uuid),
    );
    return true;
  }

  /** Brings an archived grinder back; Undo archives it again. */
  public async unarchive(mill: MillRef): Promise<boolean> {
    if (!(await this.stored(() => this.commands.unarchive(mill.uuid)))) {
      return false;
    }
    void this.offerUndo('MILL_UNARCHIVED_UNDO', mill, () =>
      this.commands.archive(mill.uuid),
    );
    return true;
  }

  /**
   * Deletes the grinder once Undo is gone; with brews only after `ask` and a
   * backup of all data (`deleteWithUndo`). `hidden` is called once the
   * grinder has left the lists, while Undo is offered.
   */
  public delete(
    mill: MillRef,
    ask: (brews: number) => Promise<MillDeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    const brews = this.deletes.brewCount('mill', mill.uuid);
    return deleteWithUndo(
      {
        showMessage: (key, title, ok, translate) =>
          this.alert.showMessage(key, title, ok, translate),
        withLoadingSpinner: (action, message) =>
          this.alert.withLoadingSpinner(action, message),
        announceUndone: () => this.toast.announceUndone(),
      },
      {
        dependents: brews,
        ask: () => ask(brews),
        archiveInstead: async () => {
          await this.archive(mill);
        },
        backup: () => this.backup.backupBeforeDelete(),
        hide: (hide) => {
          this.hide(mill.uuid, hide);
          if (hide) {
            hidden();
          }
        },
        offerUndo: () =>
          this.toast.showUndoToast('MILL_DELETED_UNDO', { name: mill.name }),
        run: () => this.deletes.deleteMill(mill.uuid),
        track: () =>
          this.analytics.trackEvent(
            MILL_TRACKING.TITLE,
            MILL_TRACKING.ACTIONS.DELETE,
          ),
        afterDeleted: async () => {
          await this.settings.resetFilters();
        },
        spinner: 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
      },
    );
  }

  private async offerUndo(
    message: string,
    mill: MillRef,
    undo: () => Promise<boolean>,
  ): Promise<void> {
    if (
      (await this.toast.showUndoToast(message, { name: mill.name })) &&
      (await this.stored(undo))
    ) {
      this.toast.announceUndone();
    }
  }

  private stored(write: () => Promise<boolean>): Promise<boolean> {
    return storedOrReported(this.alert, write);
  }

  private hide(uuid: string, hidden: boolean): void {
    this.hiding.update((uuids) => {
      const next = new Set(uuids);
      if (hidden) {
        next.add(uuid);
      } else {
        next.delete(uuid);
      }
      return next;
    });
  }
}
