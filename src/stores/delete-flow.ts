import type { ConfirmationDialogResult, UIAlert } from '../services/uiAlert';
import type { UIToast } from '../services/uiToast';
import type { Deletion } from './delete-commands';
import type { TranslatedText } from './delete-rules';

/** How an entry is deleted once the user agreed. */
export interface AgreedDeletion {
  /** A backup of all data first; when it fails nothing is deleted. */
  readonly backup?: () => Promise<boolean>;
  readonly track?: () => void;
  /** Called only once the user agreed: reads the entry as it is then. */
  readonly run: () => Promise<Deletion>;
  readonly toast: string;
  /** Under the spinner, and only when all of it is gone. */
  readonly afterDeleted?: () => Promise<void>;
  /** The message of the spinner while deleting; no spinner without one. */
  readonly spinner?: string;
}

/** How the card of an entry asks before deleting it. */
export interface DeleteFlow extends AgreedDeletion {
  /** A translation key, or texts with their parameters asked as one. */
  readonly question: string | readonly TranslatedText[];
}

/** What deleting after a question needs of the alerts and toasts. */
interface DeleteUi {
  alert: Pick<
    UIAlert,
    'showConfirm' | 'showConfirmOfTexts' | 'withLoadingSpinner' | 'showMessage'
  >;
  toast: Pick<UIToast, 'showInfoToast'>;
}

/** Asks before deleting, then deletes as `deleteAgreed` does. */
export async function confirmAndDelete(
  _ui: DeleteUi,
  _flow: DeleteFlow,
): Promise<void> {
  const question = _flow.question;
  const choice =
    typeof question === 'string'
      ? await _ui.alert.showConfirm(question, 'SURE_QUESTION', true)
      : question.length === 1
        ? await _ui.alert.showConfirm(
            question[0].key,
            'SURE_QUESTION',
            true,
            question[0].params,
          )
        : await _ui.alert.showConfirmOfTexts(question, 'SURE_QUESTION');
  if (choice !== 'YES') {
    return;
  }
  await deleteAgreed(_ui, _flow);
}

/**
 * Backs up first when the flow asks for it, deletes, then shows the toast;
 * `DELETE_BACKUP_FAILED` when the backup failed and nothing was deleted, or
 * `ERROR_OCCURED` unless a collection has told the user about the failure
 * already.
 */
export async function deleteAgreed(
  _ui: {
    alert: Pick<UIAlert, 'withLoadingSpinner' | 'showMessage'>;
    toast: DeleteUi['toast'];
  },
  _flow: AgreedDeletion,
): Promise<void> {
  const remove = async (): Promise<Deletion | 'backup'> => {
    if (_flow.backup && !(await _flow.backup())) {
      return 'backup';
    }
    _flow.track?.();
    const deletion = await _flow.run();
    if (deletion === 'deleted') {
      void _ui.toast.showInfoToast(_flow.toast);
      await _flow.afterDeleted?.();
    }
    return deletion;
  };
  const deletion =
    _flow.spinner === undefined
      ? await remove()
      : await _ui.alert.withLoadingSpinner(remove, _flow.spinner);
  if (deletion === 'backup') {
    await _ui.alert.showMessage(
      'DELETE_BACKUP_FAILED',
      'CARE',
      undefined,
      true,
    );
  } else if (deletion === 'failed') {
    await _ui.alert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
  }
}

/** What `deleteWithUndo` needs of the alerts and toasts. */
export interface DeleteWithUndoUi {
  showConfirm(
    key: string,
    title: string,
    translate: true,
    params: Record<string, unknown>,
  ): Promise<ConfirmationDialogResult>;
  showMessage(
    key: string,
    title: string,
    ok: undefined,
    translate: true,
  ): Promise<void>;
  withLoadingSpinner<T>(action: () => Promise<T>, message?: string): Promise<T>;
  announceUndone(): void;
}

/** The answer of the sheet "Used in N brews"; undefined when closed. */
export type DeleteChoice = 'archive' | 'delete' | undefined;

/**
 * How a card deletes an entry with Undo instead of a question. Only the
 * cards that opt in use it; the others keep `confirmAndDelete`.
 */
export interface UndoableDeleteFlow {
  /** The brews the deletion takes along; without any only `name` is asked. */
  readonly dependents: number;
  /** Without dependents the user is asked "Delete “name”?" first; unasked without a name. */
  readonly name?: string;
  /**
   * The brews it would take along now. A brew saved while Undo is offered,
   * from a form that still offered the entry, is not deleted unasked: the
   * entry is then kept.
   */
  readonly dependentsNow?: () => number;
  /**
   * Asks through `ask` also without dependents, because the card counts brews
   * that the deletion does not change.
   */
  readonly asksAlways?: boolean;
  /** The sheet "Used in N brews", asked only with dependents or `asksAlways`. */
  readonly ask: () => Promise<DeleteChoice>;
  readonly archiveInstead: () => Promise<void>;
  /** A backup of all data, before anything with dependents is deleted. */
  readonly backup: () => Promise<boolean>;
  /** Backs up also before deleting an entry without dependents. */
  readonly backupAlways?: boolean;
  /** Hides the entry while Undo is offered, or shows it again. */
  readonly hide: (hidden: boolean) => void;
  /** Offers Undo; resolves whether it was chosen. */
  readonly offerUndo: () => Promise<boolean>;
  readonly run: () => Promise<Deletion>;
  readonly track?: () => void;
  readonly afterDeleted?: () => Promise<void>;
  /** The message of the spinner over the backup and a deletion with dependents. */
  readonly spinner?: string;
}

export type UndoableDeletion =
  'deleted' | 'undone' | 'archived' | 'cancelled' | 'failed';

/**
 * The question before deleting: with dependents (or `asksAlways`) the sheet,
 * which may archive instead, without them the plain one. Resolves how it ended when the user
 * did not agree.
 */
async function asked(
  _ui: DeleteWithUndoUi,
  _flow: UndoableDeleteFlow,
): Promise<UndoableDeletion | undefined> {
  if (_flow.dependents === 0 && _flow.asksAlways !== true) {
    const agreed =
      _flow.name === undefined ||
      (await _ui.showConfirm('DELETE_NAMED_QUESTION', 'SURE_QUESTION', true, {
        name: _flow.name,
      })) === 'YES';
    return agreed ? undefined : 'cancelled';
  }
  const choice = await _flow.ask();
  if (choice === 'archive') {
    await _flow.archiveInstead();
    return 'archived';
  }
  return choice === 'delete' ? undefined : 'cancelled';
}

/**
 * Deletes after a time in which Undo is offered. Until then the entry is only
 * hidden: nothing is written, so an end of the app in that time keeps it.
 * With dependents, the user chooses between archiving and deleting first, and
 * all data is backed up before the first write; a failed backup stops it.
 * Without them, the user is asked the plain question first.
 */
export async function deleteWithUndo(
  _ui: DeleteWithUndoUi,
  _flow: UndoableDeleteFlow,
): Promise<UndoableDeletion> {
  const backsUp = _flow.dependents > 0 || _flow.backupAlways === true;
  const spinner = <T>(action: () => Promise<T>): Promise<T> =>
    backsUp && _flow.spinner !== undefined
      ? _ui.withLoadingSpinner(action, _flow.spinner)
      : action();
  const declined = await asked(_ui, _flow);
  if (declined !== undefined) {
    return declined;
  }
  if (backsUp && !(await spinner(_flow.backup))) {
    await _ui.showMessage('DELETE_BACKUP_FAILED', 'CARE', undefined, true);
    return 'failed';
  }
  _flow.track?.();
  _flow.hide(true);
  try {
    if (await _flow.offerUndo()) {
      _flow.hide(false);
      _ui.announceUndone();
      return 'undone';
    }
    if ((_flow.dependentsNow?.() ?? 0) > _flow.dependents) {
      _flow.hide(false);
      await _ui.showMessage('DELETE_NEW_BREWS_KEPT', 'CARE', undefined, true);
      return 'cancelled';
    }
    const deletion = await spinner(_flow.run);
    if (deletion === 'deleted') {
      await _flow.afterDeleted?.();
    }
    _flow.hide(false);
    if (deletion === 'failed') {
      await _ui.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
    return deletion === 'deleted' ? 'deleted' : 'failed';
  } catch (error) {
    _flow.hide(false);
    throw error;
  }
}
