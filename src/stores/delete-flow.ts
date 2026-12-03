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
