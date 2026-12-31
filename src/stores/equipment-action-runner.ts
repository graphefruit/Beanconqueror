import { inject, signal } from '@angular/core';

import { storedOrReported } from '../classes/storedOrReported';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIToast } from '../services/uiToast';
import { Deletion } from './delete-commands';
import {
  DeleteChoice,
  deleteWithUndo,
  DeleteWithUndoUi,
  UndoableDeletion,
} from './delete-flow';
import { ChangeBackup } from './settings/change-backup';
import { SettingsCommands } from './settings/settings-commands';

/** The message of the spinner over a backup and a deletion. */
export const SPINNER = 'PLEASE_WAIT_DO_NOT_CLOSE_APP';

/** An entry as its actions name it. */
export interface EquipmentRef {
  readonly uuid: string;
  readonly name: string;
}

/**
 * How merging ended. On `backup` nothing was changed; on `failed` no brew
 * was lost, but they may be with the kept entry already: merging again
 * finishes it.
 */
export type MergeResult = 'merged' | 'backup' | 'failed';

/** The toasts with Undo after archiving, restoring and deleting. */
export interface UndoTexts {
  readonly archived: string;
  readonly unarchived: string;
  readonly deleted: string;
}

/** How one deletion of an entry, with or without brews, runs. */
export interface EquipmentDeletion {
  /** The brews hanging on the entry now. */
  readonly brews: () => number;
  /** The sheet "Used in N brews", asked only with brews or `asksAlways`. */
  readonly ask: (brews: number) => Promise<DeleteChoice>;
  /** Asks through `ask` also when `brews` is 0. */
  readonly asksAlways?: boolean;
  readonly run: () => Promise<Deletion>;
  /** Called once the entry has left the lists, while Undo is offered. */
  readonly hidden: () => void;
  /** Backs up also before deleting an entry without brews. */
  readonly backupAlways?: boolean;
  /** Deletes an entry without brews without asking first. */
  readonly unasked?: boolean;
  /** Further parameters of the message with Undo, besides the name. */
  readonly undoParams?: Readonly<Record<string, string>>;
}

/** What archiving writes: the archive mark of the entry. */
export interface ArchiveCommands {
  archive(uuid: string): Promise<boolean>;
  unarchive(uuid: string): Promise<boolean>;
}

/** The events of the kind of entry, as tracked today. */
export interface EquipmentTracking {
  readonly TITLE: string;
  readonly ACTIONS: { readonly ARCHIVE: string; readonly DELETE: string };
}

/**
 * Archiving, restoring and deleting an entry of an equipment list (grinder,
 * water, method) from its card, menu or detail, each with Undo. Opens no screen: the
 * sheet before deleting an entry with brews is asked through `ask`, which
 * the page passes.
 */
export abstract class EquipmentActionRunner {
  protected readonly alert = inject(UIAlert);
  protected readonly toast = inject(UIToast);
  protected readonly backup = inject(ChangeBackup);
  protected readonly settings = inject(SettingsCommands);
  protected readonly analytics = inject(UIAnalytics);

  private readonly hiding = signal<ReadonlySet<string>>(new Set());
  /** Entries hidden while Undo of their deletion is offered. */
  public readonly hidden = this.hiding.asReadonly();

  protected readonly undoUi: DeleteWithUndoUi = {
    showConfirm: (...question) => this.alert.showConfirm(...question),
    showMessage: (...message) => this.alert.showMessage(...message),
    withLoadingSpinner: (...run) => this.alert.withLoadingSpinner(...run),
    announceUndone: () => this.toast.announceUndone(),
  };

  protected abstract readonly commands: ArchiveCommands;
  /** None for a kind that is not tracked. */
  protected abstract readonly tracking: EquipmentTracking | undefined;
  protected abstract readonly undoTexts: UndoTexts;
  /**
   * The filters may name the entry, which the lists no longer offer, once it
   * was archived or deleted.
   */
  protected abstract forget(uuid: string): Promise<boolean>;

  /**
   * Archives the entry; resolves whether it was stored. Undo is offered
   * afterwards, without waiting for it, so the page can move the focus.
   */
  public async archive(entry: EquipmentRef): Promise<boolean> {
    this.track('ARCHIVE');
    if (!(await this.stored(() => this.commands.archive(entry.uuid)))) {
      return false;
    }
    await this.forget(entry.uuid);
    void this.offerUndo(this.undoTexts.archived, entry, () =>
      this.commands.unarchive(entry.uuid),
    );
    return true;
  }

  /** Brings an archived entry back; Undo archives it again. */
  public async unarchive(entry: EquipmentRef): Promise<boolean> {
    if (!(await this.stored(() => this.commands.unarchive(entry.uuid)))) {
      return false;
    }
    void this.offerUndo(this.undoTexts.unarchived, entry, () =>
      this.commands.archive(entry.uuid),
    );
    return true;
  }

  /**
   * Deletes the entry once Undo is gone: without brews after the plain
   * question (and a backup with `backupAlways`), with brews only after `ask`
   * and a backup of all data (`deleteWithUndo`).
   */
  protected remove(
    entry: EquipmentRef,
    deletion: EquipmentDeletion,
  ): Promise<UndoableDeletion> {
    const brews = deletion.brews();
    return deleteWithUndo(this.undoUi, {
      dependents: brews,
      name: deletion.unasked ? undefined : entry.name,
      dependentsNow: deletion.brews,
      ask: () => deletion.ask(brews),
      asksAlways: deletion.asksAlways,
      archiveInstead: async () => {
        await this.archive(entry);
      },
      backup: () => this.backup.backupBeforeChange(),
      backupAlways: deletion.backupAlways,
      hide: (hide) => {
        this.hide(entry.uuid, hide);
        if (hide) {
          deletion.hidden();
        }
      },
      offerUndo: () =>
        this.toast.showUndoToast(this.undoTexts.deleted, {
          ...deletion.undoParams,
          name: entry.name,
        }),
      run: deletion.run,
      track: () => this.track('DELETE'),
      afterDeleted: async () => {
        await this.forget(entry.uuid);
      },
      spinner: SPINNER,
    });
  }

  /**
   * Backs up all data, then runs the merge, which resolves whether it is
   * complete. Resolves `backup` when the backup failed: then nothing runs.
   */
  protected async mergeAfterBackup(
    run: () => Promise<boolean>,
  ): Promise<MergeResult> {
    if (!(await this.backup.backupBeforeChange())) {
      return 'backup';
    }
    return (await run()) ? 'merged' : 'failed';
  }

  /** Offers Undo after a change; chosen, `undo` reverts it. */
  protected async offerUndo(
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

  private track(action: 'ARCHIVE' | 'DELETE'): void {
    if (!this.tracking) {
      return;
    }
    this.analytics.trackEvent(
      this.tracking.TITLE,
      this.tracking.ACTIONS[action],
    );
  }

  protected stored(write: () => Promise<boolean>): Promise<boolean> {
    return storedOrReported(this.alert, write);
  }

  /** Takes the entry out of the lists while Undo is offered, or back in. */
  protected hide(uuid: string, hidden: boolean): void {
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
