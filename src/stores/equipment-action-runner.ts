import { inject, signal } from '@angular/core';

import { storedOrReported } from '../classes/storedOrReported';
import { UIAlert } from '../services/uiAlert';
import { UIToast } from '../services/uiToast';
import { Deletion } from './delete-commands';
import { DeleteChoice, deleteWithUndo, UndoableDeletion } from './delete-flow';
import { BackupCommands } from './settings/backup-commands';
import { SettingsCommands } from './settings/settings-commands';

/** An entry as its actions name it. */
export interface EquipmentRef {
  readonly uuid: string;
  readonly name: string;
}

/** The toasts with Undo after archiving, restoring and deleting. */
export interface UndoTexts {
  readonly archived: string;
  readonly unarchived: string;
  readonly deleted: string;
}

/** How one deletion of an entry with brews hanging on it runs. */
export interface EquipmentDeletion {
  /** The brews hanging on the entry now. */
  readonly brews: () => number;
  /** The sheet "Used in N brews", asked only with brews. */
  readonly ask: (brews: number) => Promise<DeleteChoice>;
  readonly run: () => Promise<Deletion>;
  readonly track: () => void;
  /** Called once the entry has left the lists, while Undo is offered. */
  readonly hidden: () => void;
}

/**
 * Archiving, restoring and deleting an entry of an equipment list (grinder,
 * water) from its card, menu or detail, each with Undo. Opens no screen: the
 * sheet before deleting an entry with brews is asked through `ask`, which
 * the page passes.
 */
export abstract class EquipmentActionRunner {
  protected readonly alert = inject(UIAlert);
  protected readonly toast = inject(UIToast);
  protected readonly backup = inject(BackupCommands);
  protected readonly settings = inject(SettingsCommands);

  private readonly hiding = signal<ReadonlySet<string>>(new Set());
  /** Entries hidden while Undo of their deletion is offered. */
  public readonly hidden = this.hiding.asReadonly();

  protected abstract readonly undoTexts: UndoTexts;
  protected abstract archiveEntry(uuid: string): Promise<boolean>;
  protected abstract unarchiveEntry(uuid: string): Promise<boolean>;
  protected abstract trackArchive(): void;

  /**
   * Archives the entry; resolves whether it was stored. Undo is offered
   * afterwards, without waiting for it, so the page can move the focus.
   */
  public async archive(entry: EquipmentRef): Promise<boolean> {
    this.trackArchive();
    if (!(await this.stored(() => this.archiveEntry(entry.uuid)))) {
      return false;
    }
    // The filters may name the entry, which the lists no longer offer.
    await this.settings.resetFilters();
    void this.offerUndo(this.undoTexts.archived, entry, () =>
      this.unarchiveEntry(entry.uuid),
    );
    return true;
  }

  /** Brings an archived entry back; Undo archives it again. */
  public async unarchive(entry: EquipmentRef): Promise<boolean> {
    if (!(await this.stored(() => this.unarchiveEntry(entry.uuid)))) {
      return false;
    }
    void this.offerUndo(this.undoTexts.unarchived, entry, () =>
      this.archiveEntry(entry.uuid),
    );
    return true;
  }

  /**
   * Deletes the entry once Undo is gone; with brews only after `ask` and a
   * backup of all data (`deleteWithUndo`).
   */
  protected remove(
    entry: EquipmentRef,
    deletion: EquipmentDeletion,
  ): Promise<UndoableDeletion> {
    const brews = deletion.brews();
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
        dependentsNow: deletion.brews,
        ask: () => deletion.ask(brews),
        archiveInstead: async () => {
          await this.archive(entry);
        },
        backup: () => this.backup.backupBeforeChange(),
        hide: (hide) => {
          this.hide(entry.uuid, hide);
          if (hide) {
            deletion.hidden();
          }
        },
        offerUndo: () =>
          this.toast.showUndoToast(this.undoTexts.deleted, {
            name: entry.name,
          }),
        run: deletion.run,
        track: deletion.track,
        afterDeleted: async () => {
          await this.settings.resetFilters();
        },
        spinner: 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
      },
    );
  }

  private async offerUndo(
    message: string,
    entry: EquipmentRef,
    undo: () => Promise<boolean>,
  ): Promise<void> {
    if (
      (await this.toast.showUndoToast(message, { name: entry.name })) &&
      (await this.stored(undo))
    ) {
      this.toast.announceUndone();
    }
  }

  protected stored(write: () => Promise<boolean>): Promise<boolean> {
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
