import type { DestroyRef } from '@angular/core';

import type { UIToast } from '../../services/uiToast';

/**
 * Says that the search and filters of a list were reset and offers to undo
 * that, while the list is there. `restore` brings back what was set before;
 * where it resolves false, nothing was restored and nothing is said.
 */
export async function offerFilterUndo(
  toast: Pick<UIToast, 'showUndoToast' | 'announceUndone'>,
  until: DestroyRef,
  restore: () => void | Promise<boolean>,
): Promise<void> {
  const undone = await toast.showUndoToast(
    'LIST_FILTER_RESET_UNDO',
    undefined,
    { until },
  );
  if (undone && (await restore()) !== false) {
    toast.announceUndone();
  }
}
