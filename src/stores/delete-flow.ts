import type { UIAlert } from '../services/uiAlert';
import type { UIToast } from '../services/uiToast';
import type { Deletion } from './delete-commands';
import type { TranslatedText } from './delete-rules';

/** How the card of an entry deletes it, once the user agreed. */
export interface DeleteFlow {
  /** A translation key, or texts with their parameters asked as one. */
  readonly question: string | readonly TranslatedText[];
  readonly track?: () => void;
  /** Called only once the user agreed: reads the entry as it is then. */
  readonly run: () => Promise<Deletion>;
  readonly toast: string;
  /** Under the spinner, and only when all of it is gone. */
  readonly afterDeleted?: () => Promise<void>;
  /** The message of the spinner while deleting; no spinner without one. */
  readonly spinner?: string;
}

/**
 * Asks before deleting, deletes, then shows the toast, or `ERROR_OCCURED`
 * unless a collection has told the user about the failure already.
 */
export async function confirmAndDelete(
  _ui: {
    alert: Pick<
      UIAlert,
      | 'showConfirm'
      | 'showConfirmOfTexts'
      | 'withLoadingSpinner'
      | 'showMessage'
    >;
    toast: Pick<UIToast, 'showInfoToast'>;
  },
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

  const remove = async (): Promise<Deletion> => {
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
  if (deletion === 'failed') {
    await _ui.alert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
  }
}

/** What `deleteWithUndo` needs of the alerts and toasts. */
export interface DeleteWithUndoUi {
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
  /** The brews the deletion takes along; without any there is no question. */
  readonly dependents: number;
  /**
   * The brews it would take along now. A brew saved while Undo is offered,
   * from a form that still offered the entry, is not deleted unasked: the
   * entry is then kept.
   */
  readonly dependentsNow?: () => number;
  /** The sheet "Used in N brews", asked only with dependents. */
  readonly ask: () => Promise<DeleteChoice>;
  readonly archiveInstead: () => Promise<void>;
  /** A backup of all data, before anything with dependents is deleted. */
  readonly backup: () => Promise<boolean>;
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
 * Deletes after a time in which Undo is offered. Until then the entry is only
 * hidden: nothing is written, so an end of the app in that time keeps it.
 * With dependents, the user chooses between archiving and deleting first, and
 * all data is backed up before the first write; a failed backup stops it.
 */
export async function deleteWithUndo(
  _ui: DeleteWithUndoUi,
  _flow: UndoableDeleteFlow,
): Promise<UndoableDeletion> {
  const spinner = <T>(action: () => Promise<T>): Promise<T> =>
    _flow.dependents > 0 && _flow.spinner !== undefined
      ? _ui.withLoadingSpinner(action, _flow.spinner)
      : action();
  if (_flow.dependents > 0) {
    const choice = await _flow.ask();
    if (choice === 'archive') {
      await _flow.archiveInstead();
      return 'archived';
    }
    if (choice !== 'delete') {
      return 'cancelled';
    }
    if (!(await spinner(_flow.backup))) {
      await _ui.showMessage('DELETE_BACKUP_FAILED', 'CARE', undefined, true);
      return 'failed';
    }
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
